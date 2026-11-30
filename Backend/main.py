import asyncio
import inspect
import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
import websockets
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from agents import MultiAgentOrchestrator, build_fallback_session_title
from agents.llm_client import call_agent_llm

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
SECTIONS_DIR = BASE_DIR / "sections"
AUDIO_DIR = BASE_DIR / "audio"
SECTIONS_DIR.mkdir(exist_ok=True)
AUDIO_DIR.mkdir(exist_ok=True)

DEEPGRAM_API_KEY = os.getenv("DEEPGRAM_API_KEY")
WANDBOX_URL = os.getenv("WANDBOX_URL", "https://wandbox.org/api").rstrip("/")
WANDBOX_COMPILER_CACHE: dict[str, tuple[float, list[dict[str, Any]]]] = {}

orchestrator = MultiAgentOrchestrator()

app = FastAPI(title="InterTrain Multi-Agent Live Interview API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class StartInterviewRequest(BaseModel):
    section_id: str = Field(min_length=1)
    subject: str = Field(min_length=1, max_length=200)
    difficulty: str = "Adaptive"


class AnswerRequest(BaseModel):
    section_id: str = Field(min_length=1)
    answer: str = Field(min_length=1, max_length=20000)


class CompleteInterviewRequest(BaseModel):
    section_id: str = Field(min_length=1)
    vision_analytics: dict[str, Any] | None = None
    speech_analytics: dict[str, Any] | None = None


class SummaryRequest(BaseModel):
    subject: str = Field(default="Technical interview", max_length=200)
    questions: list[dict[str, Any]] = Field(default_factory=list)
    code: str = Field(default="", max_length=50000)
    language: str = ""
    code_problem: dict[str, Any] | None = None
    code_review: dict[str, Any] | None = None


class CodeSubmitRequest(BaseModel):
    section_id: str = Field(min_length=1)
    code: str = Field(min_length=1, max_length=50000)
    language: str = "python"


class RunCodeRequest(BaseModel):
    code: str = Field(min_length=1, max_length=50000)
    language: str = "python"
    test_input: str = ""


class RenameSessionRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def section_path(section_id: str) -> Path:
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", section_id)
    return SECTIONS_DIR / f"section_{safe_id}.json"


def load_section(section_id: str) -> dict[str, Any]:
    path = section_path(section_id)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Interview section was not found")
    return json.loads(path.read_text(encoding="utf-8"))


def save_section(section: dict[str, Any]) -> None:
    section_path(section["section_id"]).write_text(
        json.dumps(section, indent=2, ensure_ascii=False), encoding="utf-8"
    )


async def ask_ai(prompt: str, temperature: float = 0.4) -> str:
    return await call_agent_llm(prompt, temperature=temperature)


def compute_section_duration_seconds(section: dict[str, Any]) -> int | None:
    started_raw = section.get("started_at")
    if not started_raw:
        return None
    try:
        start_dt = datetime.fromisoformat(str(started_raw).replace("Z", "+00:00"))
    except ValueError:
        return None

    end_candidates = [section.get("completed_at")]
    for rnd in reversed(section.get("rounds") or []):
        end_candidates.extend([
            rnd.get("explanation_received_at"),
            rnd.get("answer_received_at"),
            rnd.get("question_generated_at"),
        ])

    for end_raw in end_candidates:
        if not end_raw:
            continue
        try:
            end_dt = datetime.fromisoformat(str(end_raw).replace("Z", "+00:00"))
            secs = int(round((end_dt - start_dt).total_seconds()))
            if secs >= 0:
                return secs
        except ValueError:
            continue
    return None


async def make_tts(text: str, section_id: str, round_number: int) -> str:
    if not DEEPGRAM_API_KEY:
        raise HTTPException(status_code=500, detail="DEEPGRAM_API_KEY is not configured")

    url = "https://api.deepgram.com/v1/speak?model=aura-2-thalia-en&encoding=linear16&container=wav"
    headers = {"Authorization": f"Token {DEEPGRAM_API_KEY}", "Content-Type": "application/json"}

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(url, headers=headers, json={"text": text})
            response.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Deepgram TTS error: {exc}") from exc

    filename = f"{section_id}_{round_number}.wav"
    (AUDIO_DIR / filename).write_bytes(response.content)
    return f"/api/live-interview/audio/{filename}"


# Wandbox compiler selection & sandbox execution.
WANDBOX_LANGUAGES = {
    "python": "Python",
    "py": "Python",
    "javascript": "JavaScript",
    "js": "JavaScript",
    "typescript": "TypeScript",
    "ts": "TypeScript",
    "java": "Java",
    "cpp": "C++",
    "c++": "C++",
    "c": "C",
}


async def get_wandbox_compilers() -> list[dict[str, Any]]:
    cached = WANDBOX_COMPILER_CACHE.get("list")
    if cached and time.time() - cached[0] < 600:
        return cached[1]

    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.get(f"{WANDBOX_URL}/list.json")

    if response.is_error:
        raise HTTPException(status_code=502, detail=f"Wandbox compiler list error: {response.text[:500]}")

    compilers = response.json()
    WANDBOX_COMPILER_CACHE["list"] = (time.time(), compilers)
    return compilers


def compiler_score(compiler: dict[str, Any], language: str) -> int:
    name = compiler.get("name", "").lower()
    version = compiler.get("version", "").lower()
    score = 0

    if "head" not in name and "head" not in version:
        score += 20
    if "stable" in name or "stable" in version:
        score += 10

    preferred = {
        "Python": ["cpython-3.13", "cpython-3.12", "cpython-3", "cpython"],
        "JavaScript": ["nodejs-", "nodejs"],
        "TypeScript": ["typescript-", "typescript"],
        "Java": ["openjdk", "jdk"],
        "C++": ["gcc-", "clang++", "gcc"],
        "C": ["gcc-", "clang", "gcc"],
    }
    for index, word in enumerate(preferred.get(language, [])):
        if word in name:
            score += 50 - index * 5

    return score


async def get_wandbox_compiler(language: str) -> str:
    wandbox_language = WANDBOX_LANGUAGES.get(language.lower())
    if not wandbox_language:
        raise HTTPException(status_code=400, detail=f"Wandbox does not support language '{language}'")

    compilers = await get_wandbox_compilers()
    matches = [item for item in compilers if item.get("language") == wandbox_language]
    if not matches:
        raise HTTPException(status_code=400, detail=f"Wandbox has no compiler for '{language}'")

    matches.sort(key=lambda item: compiler_score(item, wandbox_language), reverse=True)
    return matches[0]["name"]


def prepare_wandbox_code(code: str, language: str) -> str:
    """Normalizes single-file snippets for Wandbox (`prog.<ext>`), e.g., Java public class Main."""
    if language.lower() == "java":
        return re.sub(
            r"\bpublic\s+((?:(?:abstract|final)\s+)?class\s+\w+)",
            r"\1",
            code,
            count=1,
        )
    return code


def normalize_stdin(test_input: str) -> str:
    if not test_input:
        return ""
    return test_input if test_input.endswith("\n") else f"{test_input}\n"


async def run_wandbox(code: str, language: str, test_input: str) -> dict[str, Any]:
    compiler = await get_wandbox_compiler(language)
    payload = {
        "compiler": compiler,
        "code": prepare_wandbox_code(code, language),
        "stdin": normalize_stdin(test_input),
    }

    started = time.perf_counter()
    response: httpx.Response | None = None
    last_exc: Exception | None = None

    for attempt in range(2):
        try:
            async with httpx.AsyncClient(timeout=45) as client:
                response = await client.post(
                    f"{WANDBOX_URL}/compile.json",
                    json=payload,
                    headers={"Content-Type": "application/json"},
                )
            if response.status_code in (502, 503, 504) and attempt == 0:
                await asyncio.sleep(0.4)
                continue
            break
        except httpx.TimeoutException:
            return {
                "status": "Time Limit Exceeded",
                "stdout": "",
                "stderr": "Execution timed out while waiting for the compiler sandbox.",
                "compile_output": "",
                "time": round(time.perf_counter() - started, 3),
                "memory": None,
                "exit_code": 1,
                "compiler": compiler,
                "signal": "TIMEOUT",
            }
        except httpx.RequestError as exc:
            last_exc = exc
            if attempt == 0:
                await asyncio.sleep(0.35)
                continue
            raise HTTPException(status_code=502, detail=f"Could not contact Wandbox: {exc}")

    if response is None:
        raise HTTPException(status_code=502, detail=f"Could not contact Wandbox: {last_exc}")

    if response.is_error:
        raise HTTPException(status_code=502, detail=f"Wandbox execution error: {response.text[:500]}")

    result = response.json()
    runtime_ms = int((time.perf_counter() - started) * 1000)
    status = str(result.get("status", ""))
    try:
        exit_code = int(status)
    except (TypeError, ValueError):
        exit_code = None

    compiler_output = result.get("compiler_error") or ""
    program_output = result.get("program_output") or result.get("program_message") or ""
    program_error = result.get("program_error") or ""
    compiler_warning = result.get("compiler_message") or ""
    if compiler_warning and not compiler_output:
        program_error = (program_error + "\n" + compiler_warning).strip()
    signal = result.get("signal") or ""

    if compiler_output:
        final_status = "Compilation Error"
    elif signal:
        final_status = f"Runtime Error ({signal})"
    elif exit_code == 0:
        final_status = "Accepted"
    else:
        final_status = "Runtime Error"

    return {
        "status": final_status,
        "stdout": program_output,
        "stderr": program_error or compiler_output,
        "compile_output": compiler_output,
        "time": runtime_ms / 1000,
        "memory": None,
        "exit_code": exit_code,
        "compiler": compiler,
        "signal": signal,
    }


@app.get("/health")
async def health():
    return {"status": "ok", "multi_agent": True}


@app.get("/api/agents/status")
async def agents_status():
    """Returns active Multi-Agent system architecture & capabilities."""
    return orchestrator.get_architecture_overview()


@app.post("/api/live-interview/start")
async def start_interview(request: StartInterviewRequest):
    if section_path(request.section_id).exists():
        raise HTTPException(status_code=409, detail="This section ID already exists")

    section = {
        "section_id": request.section_id,
        "subject": request.subject,
        "difficulty": request.difficulty,
        "session_title": f"{request.subject}: Background & Foundational Concepts",
        "title_is_custom": False,
        "status": "in_progress",
        "total_rounds": 5,
        "current_round": 1,
        "started_at": now(),
        "completed_at": None,
        "final_result": None,
        "coding_problem": None,
        "code_submission": None,
        "code_execution": None,
        "code_review": None,
        "code_explanation": "",
        "rounds": [],
    }

    response_payload = await orchestrator.start_session(section, make_tts)
    save_section(section)
    return response_payload


@app.post("/api/live-interview/answer")
async def submit_answer(request: AnswerRequest):
    section = load_section(request.section_id)
    try:
        response_payload = await orchestrator.process_answer(section, request.answer, make_tts)
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    save_section(section)
    return response_payload


@app.post("/api/live-interview/submit-code")
async def submit_code(request: CodeSubmitRequest):
    section = load_section(request.section_id)
    problem = section.get("coding_problem")

    if not problem:
        single_result = await run_wandbox(request.code, request.language, "")
        payload = await orchestrator.process_code_review(
            section=section,
            code=request.code,
            language=request.language,
            results=[single_result],
            is_scratch=True,
        )
        save_section(section)
        return payload

    tests = problem.get("test_cases", [])
    raw_results = await asyncio.gather(
        *[run_wandbox(request.code, request.language, test.get("input", "")) for test in tests]
    )

    results = []
    for test, result in zip(tests, raw_results):
        expected = str(test.get("expected_output", "")).replace("\r\n", "\n").strip()
        actual = str(result.get("stdout", "")).replace("\r\n", "\n").strip()
        enriched = dict(result)
        enriched["input"] = test.get("input", "")
        enriched["expected_output"] = expected
        enriched["passed"] = result.get("status") == "Accepted" and actual == expected
        results.append(enriched)

    payload = await orchestrator.process_code_review(
        section=section,
        code=request.code,
        language=request.language,
        results=results,
        is_scratch=False,
    )
    save_section(section)
    return payload


@app.post("/api/live-interview/complete")
async def complete_interview(request: CompleteInterviewRequest):
    section = load_section(request.section_id)
    if request.vision_analytics is not None:
        section["vision_analytics"] = request.vision_analytics
    if request.speech_analytics is not None:
        section["speech_analytics"] = request.speech_analytics

    temp_duration = compute_section_duration_seconds({**section, "completed_at": now()})
    try:
        result = await orchestrator.complete_session(
            section=section,
            duration_seconds=temp_duration,
        )
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=f"AI returned an invalid final evaluation: {exc}") from exc

    save_section(section)
    return {
        **result,
        "session_title": section.get("session_title"),
        "started_at": section.get("started_at"),
        "completed_at": section.get("completed_at"),
        "duration_seconds": section.get("duration_seconds"),
        "coding_problem": section.get("coding_problem"),
        "code_submission": section.get("code_submission"),
        "code_execution": section.get("code_execution"),
        "code_review": section.get("code_review"),
        "vision_analytics": section.get("vision_analytics"),
        "speech_analytics": section.get("speech_analytics"),
        "agent_memory": section.get("agent_memory"),
    }


@app.post("/api/summarize-history")
async def summarize_history(request: SummaryRequest):
    """Generate a helpful summary for older saved attempts that have no summary."""
    conversation = []
    for index, item in enumerate(request.questions, start=1):
        question = str(item.get("question", "")).strip()
        answer = str(item.get("response", item.get("answer", ""))).strip()
        if question or answer:
            conversation.append(f"Round {index}\nQuestion: {question}\nCandidate answer: {answer}")

    summary = await orchestrator.moderator.summarize_history(
        subject=request.subject,
        conversation=conversation,
        coding_problem=request.code_problem,
        code=request.code,
        language=request.language,
        code_review=request.code_review,
    )
    return {"summary": summary}


@app.get("/api/live-interview/sessions")
async def list_sections():
    """List all real saved live interview sessions from disk."""
    sessions = []
    if SECTIONS_DIR.exists():
        for path in sorted(SECTIONS_DIR.glob("section_*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                sessions.append({
                    "section_id": data.get("section_id"),
                    "subject": data.get("subject", "Technical Interview"),
                    "session_title": data.get("session_title") or build_fallback_session_title(data),
                    "difficulty": data.get("difficulty", "Adaptive"),
                    "status": data.get("status", "in_progress"),
                    "current_round": data.get("current_round", 1),
                    "started_at": data.get("started_at"),
                    "completed_at": data.get("completed_at"),
                    "duration_seconds": data.get("duration_seconds") if isinstance(data.get("duration_seconds"), (int, float)) else compute_section_duration_seconds(data),
                    "overall_score": (data.get("final_result") or {}).get("overall_score"),
                })
            except Exception:
                continue
    return sessions


@app.get("/api/live-interview/{section_id}/agents")
async def get_section_agents(section_id: str):
    """Returns per-round Observer notes and Multi-Agent handoff trace for an interview section."""
    section = load_section(section_id)
    return {
        "section_id": section.get("section_id", section_id),
        "agent_memory": orchestrator.ensure_agent_memory(section),
    }


@app.patch("/api/live-interview/{section_id}/title")
@app.post("/api/live-interview/{section_id}/title")
async def rename_section_title(section_id: str, request: RenameSessionRequest):
    trimmed = request.title.strip()
    if not trimmed:
        raise HTTPException(status_code=400, detail="Session title cannot be empty")
    section = load_section(section_id)
    section["session_title"] = trimmed
    section["title_is_custom"] = True
    save_section(section)
    return {
        "section_id": section.get("section_id", section_id),
        "session_title": trimmed,
    }


@app.get("/api/live-interview/{section_id}")
async def get_section(section_id: str):
    section = load_section(section_id)
    if not section.get("session_title"):
        section["session_title"] = build_fallback_session_title(section)
    if section.get("duration_seconds") is None:
        computed_duration = compute_section_duration_seconds(section)
        if computed_duration is not None:
            section["duration_seconds"] = computed_duration
    return section


@app.get("/api/live-interview/audio/{filename}")
async def get_audio(filename: str):
    safe_name = Path(filename).name
    path = AUDIO_DIR / safe_name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Audio file was not found")

    from fastapi.responses import FileResponse
    return FileResponse(path, media_type="audio/wav", filename=safe_name)


@app.post("/api/run-code")
async def run_code(request: RunCodeRequest):
    result = await run_wandbox(request.code, request.language, request.test_input)
    is_timeout = result.get("signal") == "TIMEOUT" or result.get("status") == "Time Limit Exceeded"
    return {
        "stdout": result.get("stdout", ""),
        "stderr": result.get("stderr", "") or result.get("compile_output", ""),
        "exit_code": result.get("exit_code"),
        "runtime_ms": int(float(result.get("time") or 0) * 1000),
        "error": "timeout" if is_timeout else (None if result.get("status") == "Accepted" else result.get("status")),
    }


@app.websocket("/ws/live-interview/{section_id}")
async def speech_to_text(websocket: WebSocket, section_id: str):
    await websocket.accept()

    if not DEEPGRAM_API_KEY:
        await websocket.send_json({"type": "error", "message": "DEEPGRAM_API_KEY is not configured"})
        await websocket.close()
        return

    deepgram_url = (
        "wss://api.deepgram.com/v1/listen"
        "?model=nova-3"
        "&language=en-US"
        "&smart_format=true"
        "&punctuate=true"
        "&filler_words=true"
        "&interim_results=true"
        "&vad_events=true"
        "&endpointing=1500"
        "&utterance_end_ms=3000"
        "&container=webm"
    )

    try:
        connect_params = inspect.signature(websockets.connect).parameters
        header_kwarg = "additional_headers" if "additional_headers" in connect_params else "extra_headers"
        connect_kwargs: dict[str, Any] = {
            header_kwarg: {"Authorization": f"Token {DEEPGRAM_API_KEY}"},
            "ping_interval": 20,
            "ping_timeout": 20,
        }
        async with websockets.connect(
            deepgram_url,
            **connect_kwargs,
        ) as deepgram:

            async def send_audio():
                try:
                    while True:
                        message = await websocket.receive()
                        if message.get("type") == "websocket.disconnect":
                            break
                        if message.get("bytes"):
                            await deepgram.send(message["bytes"])
                        elif message.get("text"):
                            data = json.loads(message["text"])
                            if data.get("type") == "stop":
                                await deepgram.send(json.dumps({"type": "CloseStream"}))
                                break
                except WebSocketDisconnect:
                    pass

            async def send_transcripts():
                try:
                    async for raw in deepgram:
                        if isinstance(raw, bytes):
                            continue
                        data = json.loads(raw)
                        event_type = data.get("type")
                        if event_type == "UtteranceEnd":
                            await websocket.send_json({"type": "utterance_end"})
                            continue
                        if event_type != "Results":
                            continue

                        alternatives = data.get("channel", {}).get("alternatives", [])
                        text = alternatives[0].get("transcript", "").strip() if alternatives else ""
                        is_final = bool(data.get("is_final"))
                        raw_words = alternatives[0].get("words", []) if (is_final and alternatives) else []
                        word_timings = [
                            {
                                "word": str(w.get("word", "")),
                                "start": float(w.get("start", 0.0)),
                                "end": float(w.get("end", 0.0)),
                            }
                            for w in raw_words
                        ]
                        payload: dict[str, Any] = {
                            "type": "transcript",
                            "transcript": text,
                            "is_final": is_final,
                            "speech_final": bool(data.get("speech_final")),
                        }
                        if word_timings:
                            payload["words"] = word_timings
                        await websocket.send_json(payload)
                except Exception:
                    pass

            await asyncio.gather(send_audio(), send_transcripts())
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        try:
            await websocket.send_json({"type": "error", "message": str(exc)})
        except Exception:
            pass

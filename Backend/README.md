# InterTrain Backend

FastAPI multi-agent backend (`Backend/agents/`) for the InterTrain live technical interview simulator.

## Multi-Agent Architecture (`Backend/agents/`)

- **`ModeratorAgent` (`agents/moderator_agent.py`):** Hosts Round 1 onboarding, coordinates stage transitions (`Q&A -> Coding Challenge -> Wrap-Up`), generates session titles, and compiles holistic final evaluations.
- **`TechnicalInterviewerAgent` (`agents/interviewer_agent.py`):** Conducts adaptive Rounds 2–4 probing guided by Observer difficulty cues, authors Round 5 practical coding tasks, and evaluates code submissions (both Round 5 test suites and pre-Round-5 scratch checks).
- **`ObserverAgent` (`agents/observer_agent.py`):** Analyzes per-turn response depth and technical markers, then synthesizes speech fluency and MediaPipe visual engagement telemetry.
- **`MultiAgentOrchestrator` (`agents/orchestrator.py`):** Coordinates handoffs and persists `agent_memory` / `agent_trace` inside `sections/section_{id}.json` (leaving relational/cloud database integration clean for separate persistence layers).

## External Services

- **OpenRouter:** Powers agent prompts (`agents/llm_client.py`) with system/user role separation.
- **Deepgram:** Real-time WebSocket Speech-to-Text (`nova-3` with `filler_words=true` and word timings) plus Aura-2 Text-to-Speech WAV synthesis.
- **Wandbox:** Concurrent multi-language sandbox code execution for **Run Code** and **Submit** (`python`, `javascript`, `typescript`, `java`, `cpp`, `c`), including Java top-level class normalization.

## Environment Setup

Copy `.env.example` to `.env`:

```env
OPENROUTER_API_KEY=your_openrouter_key
OPENROUTER_MODEL=openai/gpt-oss-120b
DEEPGRAM_API_KEY=your_deepgram_key
WANDBOX_URL=https://wandbox.org/api
```

## Run Server

```bash
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Check health: `GET http://127.0.0.1:8000/health` (`{"status": "ok", "multi_agent": true}`)

## API Endpoints & Session Storage

- `GET /api/agents/status` — Returns active Multi-Agent architecture & role capabilities.
- `GET /api/live-interview/{section_id}/agents` — Returns per-round `observer_notes` and Multi-Agent `agent_trace`.
- `POST /api/live-interview/start` — Creates `sections/section_{id}.json` via `ModeratorAgent` and synthesizes Round 1 TTS audio under `audio/`.
- `POST /api/live-interview/answer` — Runs `ObserverAgent` -> `ModeratorAgent` -> `TechnicalInterviewerAgent` pipeline across Rounds 1–5.
- `POST /api/live-interview/submit-code` — Executes test cases concurrently on Wandbox and runs `TechnicalInterviewerAgent` code review (also supports pre-Round-5 scratch checks).
- `POST /api/live-interview/complete` — Runs `ObserverAgent` + `ModeratorAgent` to synthesize final evaluation, `duration_seconds`, and `session_title`.
- `GET /api/live-interview/sessions` — Lists saved sessions from `sections/` with timestamps, durations, titles, and scores.
- `GET /api/live-interview/{section_id}` — Returns full section JSON.
- `PATCH` / `POST /api/live-interview/{section_id}/title` — Renames a saved session (`session_title` & `title_is_custom: true`).
- `GET /api/live-interview/audio/{filename}` — Streams synthesized WAV audio.
- `POST /api/run-code` — Runs arbitrary code + custom stdin in Wandbox.
- `POST /api/summarize-history` — Generates coaching summaries for saved interviews missing one.
- `WS /ws/live-interview/{section_id}` — Relays browser audio chunks to Deepgram Nova-3 STT and streams back transcripts + word timings.

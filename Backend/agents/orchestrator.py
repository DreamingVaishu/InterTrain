"""Multi-Agent Orchestrator coordinating Moderator, Technical Interviewer & Observer."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Awaitable, Callable

from .interviewer_agent import TechnicalInterviewerAgent
from .moderator_agent import ModeratorAgent, build_fallback_session_title
from .observer_agent import ObserverAgent

AudioSynthFn = Callable[[str, str, int], Awaitable[str]]


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class MultiAgentOrchestrator:
    """Coordinates agent handoffs, shared section agent memory, and event tracing."""

    def __init__(self) -> None:
        self.moderator = ModeratorAgent()
        self.interviewer = TechnicalInterviewerAgent()
        self.observer = ObserverAgent()

    @staticmethod
    def ensure_agent_memory(section: dict[str, Any]) -> dict[str, Any]:
        memory = section.setdefault(
            "agent_memory",
            {
                "active_agent": "moderator",
                "current_stage": "Foundational Introduction",
                "observer_notes": [],
                "agent_trace": [],
            },
        )
        memory.setdefault("observer_notes", [])
        memory.setdefault("agent_trace", [])
        return memory

    def _record_trace(
        self,
        section: dict[str, Any],
        *,
        agent: str,
        action: str,
        round_number: int,
        summary: str,
    ) -> None:
        memory = self.ensure_agent_memory(section)
        memory["agent_trace"].append(
            {
                "timestamp": _utc_now(),
                "agent": agent,
                "action": action,
                "round": round_number,
                "summary": summary,
            }
        )

    def get_architecture_overview(self) -> dict[str, Any]:
        return {
            "orchestration": "multi-agent",
            "storage_mode": "local_json",
            "agents": [
                {
                    "id": self.moderator.role_id,
                    "name": self.moderator.display_name,
                    "responsibilities": [
                        "Round 1 opening & onboarding prompt",
                        "Stage transition coordination (Q&A -> Coding Challenge -> Wrap-Up)",
                        "Descriptive session titling & holistic rubric compilation",
                    ],
                },
                {
                    "id": self.interviewer.role_id,
                    "name": self.interviewer.display_name,
                    "responsibilities": [
                        "Adaptive depth probing in Rounds 2–4 guided by Observer difficulty cues",
                        "Round 5 practical coding problem authoring with deterministic stdin/stdout",
                        "Wandbox code review, complexity estimation & scratch code feedback",
                    ],
                },
                {
                    "id": self.observer.role_id,
                    "name": self.observer.display_name,
                    "responsibilities": [
                        "Per-turn response specificity & depth evaluation",
                        "Speech pattern & fluency telemetry synthesis (WPM, fillers, pauses)",
                        "MediaPipe observable visual engagement aggregation",
                    ],
                },
            ],
        }

    async def start_session(
        self,
        section: dict[str, Any],
        synthesize_audio: AudioSynthFn,
    ) -> dict[str, Any]:
        memory = self.ensure_agent_memory(section)
        memory["active_agent"] = "moderator"
        memory["current_stage"] = "Foundational Introduction"

        question = await self.moderator.craft_opening_question(section)
        audio_url = await synthesize_audio(question, section["section_id"], 1)

        section["rounds"].append(
            {
                "round": 1,
                "agent": "moderator",
                "question": question,
                "answer": "",
                "question_generated_at": _utc_now(),
                "answer_received_at": None,
                "type": "interview",
            }
        )
        if not section.get("title_is_custom"):
            section["session_title"] = build_fallback_session_title(section)

        self._record_trace(
            section,
            agent="moderator",
            action="open_session",
            round_number=1,
            summary=f"Opened '{section['subject']}' with Round 1 introductory prompt.",
        )

        return {
            "section_id": section["section_id"],
            "round": 1,
            "total_rounds": section.get("total_rounds", 5),
            "question": question,
            "audio_url": audio_url,
            "session_title": section["session_title"],
            "round_type": "interview",
            "active_agent": "moderator",
            "completed": False,
        }

    async def process_answer(
        self,
        section: dict[str, Any],
        raw_answer: str,
        synthesize_audio: AudioSynthFn,
    ) -> dict[str, Any]:
        cleaned_answer = raw_answer.strip()
        is_skipped = cleaned_answer.lower() in {"[skipped by candidate]", "[skipped]"}
        current = section["rounds"][-1]
        from_round = int(section["current_round"])

        if from_round < 5 or not section.get("code_submission"):
            current["answer"] = cleaned_answer
            current["answer_received_at"] = _utc_now()

        # Step 1: Observer evaluates candidate's answer signals
        observer_signal = self.observer.analyze_turn(
            round_number=from_round,
            question=current.get("question", ""),
            answer=cleaned_answer,
            skipped=is_skipped,
        )
        memory = self.ensure_agent_memory(section)
        memory["observer_notes"].append(observer_signal)
        self._record_trace(
            section,
            agent="observer",
            action="analyze_turn",
            round_number=from_round,
            summary=observer_signal["observation"],
        )

        # Round 5 spoken/typed explanation after (or before) coding submission
        if from_round >= 5:
            section["code_explanation"] = cleaned_answer
            current["explanation"] = cleaned_answer
            current["explanation_received_at"] = _utc_now()
            memory["active_agent"] = "moderator"
            self._record_trace(
                section,
                agent="moderator",
                action="record_code_explanation",
                round_number=5,
                summary="Recorded candidate explanation for Round 5 coding solution.",
            )
            return {
                "section_id": section["section_id"],
                "round": 5,
                "total_rounds": section.get("total_rounds", 5),
                "round_type": "coding",
                "explanation_saved": True,
                "active_agent": "moderator",
                "completed": False,
            }

        # Step 2: Moderator coordinates stage transition
        next_round = from_round + 1
        section["current_round"] = next_round
        transition = self.moderator.coordinate_transition(
            from_round=from_round,
            to_round=next_round,
            observer_signal=observer_signal,
            skipped=is_skipped,
        )
        memory["current_stage"] = transition["stage_name"]
        memory["active_agent"] = transition["next_speaker"]
        self._record_trace(
            section,
            agent="moderator",
            action="coordinate_transition",
            round_number=next_round,
            summary=transition["moderator_directive"],
        )

        # Step 3: Technical Interviewer authors Round 5 Coding Task or Round 2-4 follow-up
        if next_round == 5:
            problem = await self.interviewer.design_coding_problem(
                section=section,
                observer_notes=memory["observer_notes"],
            )
            section["coding_problem"] = problem
            audio_url = await synthesize_audio(problem["question"], section["section_id"], 5)
            section["rounds"].append(
                {
                    "round": 5,
                    "agent": "moderator",
                    "question": problem["question"],
                    "answer": "",
                    "question_generated_at": _utc_now(),
                    "answer_received_at": None,
                    "type": "coding",
                }
            )
            if not section.get("title_is_custom"):
                section["session_title"] = build_fallback_session_title(section)

            self._record_trace(
                section,
                agent="interviewer",
                action="design_coding_problem",
                round_number=5,
                summary=f"Generated Round 5 practical coding problem ({len(problem.get('test_cases', []))} test cases).",
            )
            return {
                "section_id": section["section_id"],
                "round": 5,
                "total_rounds": section.get("total_rounds", 5),
                "question": problem["question"],
                "audio_url": audio_url,
                "session_title": section.get("session_title"),
                "round_type": "coding",
                "coding_problem": problem,
                "active_agent": "moderator",
                "completed": False,
            }

        question = await self.interviewer.generate_technical_question(
            section=section,
            round_number=next_round,
            observer_signal=observer_signal,
            moderator_directive=transition["moderator_directive"],
        )
        audio_url = await synthesize_audio(question, section["section_id"], next_round)
        section["rounds"].append(
            {
                "round": next_round,
                "agent": "interviewer",
                "question": question,
                "answer": "",
                "question_generated_at": _utc_now(),
                "answer_received_at": None,
                "type": "interview",
            }
        )
        if not section.get("title_is_custom"):
            section["session_title"] = build_fallback_session_title(section)

        self._record_trace(
            section,
            agent="interviewer",
            action="ask_technical_question",
            round_number=next_round,
            summary=f"Issued adaptive Round {next_round} prompt ({transition['stage_name']}).",
        )
        return {
            "section_id": section["section_id"],
            "round": next_round,
            "total_rounds": section.get("total_rounds", 5),
            "question": question,
            "audio_url": audio_url,
            "session_title": section.get("session_title"),
            "round_type": "interview",
            "active_agent": "interviewer",
            "completed": False,
        }

    async def process_code_review(
        self,
        *,
        section: dict[str, Any],
        code: str,
        language: str,
        results: list[dict[str, Any]],
        is_scratch: bool = False,
    ) -> dict[str, Any]:
        if is_scratch:
            payload = await self.interviewer.review_scratch_submission(
                subject=section.get("subject", "Technical Interview"),
                code=code,
                language=language,
                run_result=results[0],
            )
            self._record_trace(
                section,
                agent="interviewer",
                action="review_scratch_code",
                round_number=int(section.get("current_round", 1)),
                summary=f"Reviewed ad-hoc {language} sandbox submission ({payload['review'].get('verdict')}).",
            )
            return payload

        problem = section.get("coding_problem") or {}
        review = await self.interviewer.review_code_submission(
            section=section,
            code=code,
            language=language,
            results=results,
        )
        section["code_submission"] = {"language": language, "code": code}
        section["code_execution"] = results
        section["code_review"] = review
        if section.get("rounds"):
            section["rounds"][-1]["answer"] = code
            section["rounds"][-1]["answer_received_at"] = _utc_now()

        self._record_trace(
            section,
            agent="interviewer",
            action="review_code_submission",
            round_number=5,
            summary=(
                f"Evaluated Round 5 {language} solution: "
                f"{review.get('tests_passed', 0)}/{review.get('tests_total', 0)} tests passed, "
                f"verdict={review.get('verdict')}."
            ),
        )
        return {
            "problem": problem,
            "results": results,
            "review": review,
            "is_scratch": False,
        }

    async def complete_session(
        self,
        *,
        section: dict[str, Any],
        duration_seconds: int | None,
    ) -> dict[str, Any]:
        memory = self.ensure_agent_memory(section)
        observer_summary = self.observer.synthesize_behavioral_summary(
            observer_notes=memory.get("observer_notes", []),
            vision_analytics=section.get("vision_analytics"),
            speech_analytics=section.get("speech_analytics"),
        )
        self._record_trace(
            section,
            agent="observer",
            action="synthesize_behavioral_report",
            round_number=int(section.get("current_round", 1)),
            summary="Compiled behavioral, fluency, and vision engagement metrics.",
        )

        result = await self.moderator.compile_final_evaluation(
            section=section,
            observer_summary=observer_summary,
        )
        if not section.get("title_is_custom"):
            section["session_title"] = await self.moderator.generate_session_title(section)

        section["status"] = "completed"
        section["completed_at"] = _utc_now()
        if duration_seconds is not None:
            section["duration_seconds"] = duration_seconds
        section["final_result"] = result
        memory["active_agent"] = "moderator"
        memory["current_stage"] = "Completed"
        memory["observer_summary"] = observer_summary
        self._record_trace(
            section,
            agent="moderator",
            action="complete_session",
            round_number=int(section.get("current_round", 1)),
            summary=f"Completed final review (overall_score={result.get('overall_score')}).",
        )
        return result

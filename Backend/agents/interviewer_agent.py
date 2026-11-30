"""Technical Interviewer Agent: adaptive technical probing, coding problem design & review."""

from __future__ import annotations

import random
from typing import Any

from .llm_client import call_agent_llm, parse_json_payload


def interview_history_text(section: dict[str, Any]) -> str:
    return "\n\n".join(
        f"Round {item['round']}\nQuestion: {item['question']}\nCandidate answer: {item.get('answer', '')}"
        for item in section.get("rounds", [])
        if item.get("answer")
    )


class TechnicalInterviewerAgent:
    """Conducts progressive technical follow-ups, generates Round 5 tasks, and reviews code."""

    role_id = "interviewer"
    display_name = "Technical Interviewer Agent"

    SYSTEM_PROMPT = (
        "You are the Technical Interviewer agent in InterTrain, a structured multi-agent mock interview system. "
        "You collaborate with the Moderator (stage orchestration) and Observer (response depth & fluency signals). "
        "Keep questions sharp, fair, practical, progressively deeper across rounds, and grounded in the candidate's real answers."
    )

    _ROUND_GUIDANCE = {
        2: "Round 2 of 5 (Core Concepts & Practical Application): Step up from the intro into core technical principles and real implementation experience.",
        3: "Round 3 of 5 (Deeper Internals & Edge Cases): Increase difficulty noticeably — probe underlying mechanisms, debugging, failure modes, or edge-case behavior.",
        4: "Round 4 of 5 (System Architecture & Optimization Trade-Offs): Ask a high-depth question covering scalability, performance bottlenecks, or design trade-offs.",
    }

    _CODING_CONCEPTS = [
        "count the vowels in a string",
        "find the largest number in a list",
        "reverse a string",
        "count the even numbers in a list",
        "sum the digits of a positive integer",
        "check whether a word is a palindrome",
        "remove duplicate numbers while preserving their order",
        "count how many times a target word appears in a sentence",
        "calculate the sum of numbers in a list",
        "find the shortest word in a sentence",
    ]

    async def generate_technical_question(
        self,
        *,
        section: dict[str, Any],
        round_number: int,
        observer_signal: dict[str, Any],
        moderator_directive: str,
    ) -> str:
        latest = section["rounds"][-1] if section.get("rounds") else None
        stage_guidance = self._ROUND_GUIDANCE.get(
            round_number,
            f"Round {round_number} of 5: Deepen technical inquiry based on previous answers.",
        )
        shift = observer_signal.get("recommended_difficulty_shift", "maintain")
        adaptation_hint = {
            "ease": "Observer noted a brief/skipped answer: keep the follow-up concrete, well-scoped, and approachable while still advancing the topic.",
            "escalate": "Observer noted strong technical depth: push harder on edge cases, internals, or production trade-offs.",
            "maintain": "Observer noted steady clarity: progress naturally to the next technical layer.",
        }.get(shift, "")

        user_prompt = f"""
Subject: {section['subject']}
Progression Stage: {stage_guidance}
Moderator Directive: {moderator_directive}
Observer Signal: {observer_signal.get('observation', '')}
Adaptation Strategy: {adaptation_hint}

Previous question:
{latest['question'] if latest else ''}

Previous answer:
{latest.get('answer', '') if latest else ''}

Earlier interview history:
{interview_history_text(section)}

Rules:
- Ask exactly one crisp question.
- Build directly from the candidate's previous answer (or bridge smoothly if skipped).
- Stay strictly within {section['subject']}.
- Do not repeat an earlier question.
- Do not create a coding problem until Round 5.
- Return only the plain question text.
"""
        return await call_agent_llm(user_prompt, system_prompt=self.SYSTEM_PROMPT, temperature=0.45)

    async def design_coding_problem(
        self,
        *,
        section: dict[str, Any],
        observer_notes: list[dict[str, Any]],
    ) -> dict[str, Any]:
        previous_coding = section.get("coding_problem") or {}
        previous_question = previous_coding.get("question", "")
        available = [c for c in self._CODING_CONCEPTS if c.lower() not in previous_question.lower()]
        selected_concept = random.choice(available or self._CODING_CONCEPTS)

        strong_turns = sum(1 for n in observer_notes if n.get("depth_level") == "strong")
        calibration_note = (
            "Candidate performed strongly in earlier rounds — include subtle edge-case constraints."
            if strong_turns >= 2
            else "Keep requirements crisp and practical, solvable in 5–8 minutes."
        )

        user_prompt = f"""
Create the Round 5 practical coding challenge for this interview.

Subject: {section['subject']}
Observer Calibration: {calibration_note}

Interview history:
{interview_history_text(section)}

Core task inspiration: {selected_concept} (avoid two-sum or obscure math puzzles).

Because the candidate starts from a blank editor ("starter_code": ""), your "question" text MUST specify:
1. Exact problem goal
2. Exact stdin format
3. Exact stdout format
4. One concrete sample stdin + expected stdout example

Return ONLY valid JSON:
{{
  "question": "clear problem statement including stdin/stdout format and sample example",
  "language": "python",
  "starter_code": "",
  "test_cases": [
    {{"input": "...", "expected_output": "..."}},
    {{"input": "...", "expected_output": "..."}},
    {{"input": "...", "expected_output": "..."}}
  ]
}}

Always set "starter_code" to "" and ensure test cases have deterministic stdout after trimming trailing whitespace.
"""
        raw = await call_agent_llm(user_prompt, system_prompt=self.SYSTEM_PROMPT, temperature=0.8)
        try:
            problem = parse_json_payload(raw)
        except Exception as exc:
            raise ValueError(f"AI returned an invalid coding problem JSON: {exc}") from exc

        required = ("question", "language", "test_cases")
        if not all(k in problem for k in required) or not problem.get("test_cases"):
            raise ValueError("AI returned an incomplete coding problem")
        problem["starter_code"] = ""
        problem["test_cases"] = [
            {
                "input": str(tc.get("input", "")),
                "expected_output": str(tc.get("expected_output", "")),
            }
            for tc in problem["test_cases"]
            if isinstance(tc, dict)
        ]
        if not problem["test_cases"]:
            raise ValueError("AI returned an incomplete coding problem")
        return problem

    def build_fallback_code_review(
        self,
        code: str,
        language: str,
        results: list[dict[str, Any]],
    ) -> dict[str, Any]:
        total = len(results)
        passed = sum(1 for r in results if r.get("passed"))
        has_compile_error = any(r.get("compile_output") for r in results)
        has_runtime_error = any((r.get("exit_code") not in (0, None)) for r in results)

        if has_compile_error:
            verdict = "Compilation Error"
            score = 20
        elif total > 0 and passed == total:
            verdict = "Accepted"
            score = 88
        elif passed > 0:
            verdict = "Needs Improvement"
            score = max(45, int((passed / total) * 80))
        elif has_runtime_error:
            verdict = "Runtime Error"
            score = 30
        else:
            verdict = "Needs Improvement"
            score = 40

        strengths = (
            [f"Passed {passed}/{total} deterministic test cases in {language}."]
            if passed > 0
            else [f"Submitted compilable {language} structure for evaluation." if not has_compile_error else f"Attempted implementation in {language}."]
        )
        improvements = (
            ["Verify edge cases and stdin/stdout formatting carefully."]
            if passed < total
            else ["Review time and space complexity trade-offs during your verbal walkthrough."]
        )
        return {
            "verdict": verdict,
            "score": score,
            "summary": f"Automated execution passed {passed} of {total} test cases in {language}.",
            "strengths": strengths,
            "improvements": improvements,
            "time_complexity": "Not estimated",
            "space_complexity": "Not estimated",
            "tests_passed": passed,
            "tests_total": total,
        }

    async def review_code_submission(
        self,
        *,
        section: dict[str, Any],
        code: str,
        language: str,
        results: list[dict[str, Any]],
    ) -> dict[str, Any]:
        problem = section.get("coding_problem") or {}
        tests_passed = sum(1 for r in results if r.get("passed"))
        tests_total = len(results)

        user_prompt = f"""
Subject: {section['subject']}
Problem:
{problem.get('question', '')}

Candidate language: {language}
Candidate code:
```text
{code}
```

Sandbox execution results ({tests_passed}/{tests_total} passed):
{results}

Review BOTH the real execution results above and the code structure.
Return ONLY valid JSON:
{{
  "verdict": "Accepted",
  "score": 0,
  "summary": "short review",
  "strengths": ["..."],
  "improvements": ["..."],
  "time_complexity": "O(?)",
  "space_complexity": "O(?)",
  "tests_passed": {tests_passed},
  "tests_total": {tests_total}
}}

Never claim tests passed unless "passed": true in results. Set verdict to "Accepted" when all tests pass and logic is sound, otherwise "Needs Improvement" or "Rejected". Score from 0 to 100.
"""
        try:
            raw = await call_agent_llm(user_prompt, system_prompt=self.SYSTEM_PROMPT, temperature=0.35)
            review = parse_json_payload(raw)
            review["tests_passed"] = tests_passed
            review["tests_total"] = tests_total
            review["score"] = max(0, min(100, int(round(float(review.get("score", 50))))))
            review.setdefault("verdict", "Accepted" if tests_total > 0 and tests_passed == tests_total else "Needs Improvement")
            review.setdefault("summary", f"Passed {tests_passed}/{tests_total} test cases.")
            review.setdefault("strengths", [])
            review.setdefault("improvements", [])
            review.setdefault("time_complexity", "Not estimated")
            review.setdefault("space_complexity", "Not estimated")
            return review
        except Exception:
            return self.build_fallback_code_review(code, language, results)

    async def review_scratch_submission(
        self,
        *,
        subject: str,
        code: str,
        language: str,
        run_result: dict[str, Any],
    ) -> dict[str, Any]:
        """Reviews ad-hoc sandbox code when candidate uses Submit before Round 5 challenge."""
        ok = run_result.get("status") == "Accepted"
        synthetic_results = [
            {
                "input": "",
                "expected_output": run_result.get("stdout", "").strip(),
                "stdout": run_result.get("stdout", ""),
                "stderr": run_result.get("stderr", "") or run_result.get("compile_output", ""),
                "compile_output": run_result.get("compile_output", ""),
                "exit_code": run_result.get("exit_code"),
                "passed": ok,
                "status": run_result.get("status", "Completed"),
                "time": run_result.get("time"),
                "memory": run_result.get("memory"),
            }
        ]
        user_prompt = f"""
Candidate submitted ad-hoc practice code in the IDE workspace during an ongoing {subject} interview (before Round 5).
Language: {language}
Code:
```text
{code}
```
Sandbox run result: {synthetic_results[0]}

Return ONLY valid JSON:
{{
  "verdict": "Accepted" or "Needs Improvement",
  "score": 0,
  "summary": "concise feedback on syntax, output, and style",
  "strengths": ["..."],
  "improvements": ["..."],
  "time_complexity": "O(?)",
  "space_complexity": "O(?)",
  "tests_passed": {1 if ok else 0},
  "tests_total": 1
}}
"""
        try:
            raw = await call_agent_llm(user_prompt, system_prompt=self.SYSTEM_PROMPT, temperature=0.35)
            review = parse_json_payload(raw)
            review["tests_passed"] = 1 if ok else 0
            review["tests_total"] = 1
            review["score"] = max(0, min(100, int(round(float(review.get("score", 75 if ok else 40))))))
            return {
                "problem": {
                    "question": "Scratch Sandbox Check (Round 5 coding task has not been assigned yet)",
                    "language": language,
                    "starter_code": "",
                    "test_cases": [],
                },
                "results": synthetic_results,
                "review": review,
                "is_scratch": True,
            }
        except Exception:
            fallback = self.build_fallback_code_review(code, language, synthetic_results)
            return {
                "problem": {
                    "question": "Scratch Sandbox Check (Round 5 coding task has not been assigned yet)",
                    "language": language,
                    "starter_code": "",
                    "test_cases": [],
                },
                "results": synthetic_results,
                "review": fallback,
                "is_scratch": True,
            }

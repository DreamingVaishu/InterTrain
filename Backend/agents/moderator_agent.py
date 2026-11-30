"""Moderator Agent: manages session intro, round transitions, titles & holistic final review."""

from __future__ import annotations

import json
import re
from typing import Any

from .interviewer_agent import interview_history_text
from .llm_client import call_agent_llm, parse_json_payload


def build_fallback_session_title(section: dict[str, Any]) -> str:
    subject = str(section.get("subject") or "Technical Interview").strip()
    clean_subject = re.sub(r"\s+with\s+gemini\s+and\s+claude", "", subject, flags=re.IGNORECASE).strip()

    topic_rules = [
        (r"\bci/?cd\b|pipeline|canary|argocd", "CI/CD Pipelines"),
        (r"\bkubernetes\b|\bk8s\b|rollingupdate|pods|readiness", "Kubernetes Rollouts"),
        (r"\bdocker\b|container|multi-stage", "Docker Containers"),
        (r"\bterraform\b|\biac\b|infrastructure as code", "Terraform IaC"),
        (r"\bhigh availability\b|failover|distributed system", "High Availability"),
        (r"\bmonitoring\b|logging|prometheus|grafana|observability", "Observability & SRE"),
        (r"\bcache\b|redis|stampede", "Distributed Caching"),
        (r"\brest\b|restful|api|idempoten|gateway", "API Design & Architecture"),
        (r"\bsql\b|database|shard|partition|schema", "Database Engineering"),
        (r"\betl\b|airflow|lineage|snowflake|dbt|pipeline", "Data Pipelines & Lineage"),
        (r"\bwcag\b|accessibility|contrast|keyboard", "WCAG Accessibility"),
        (r"\bdesign token|atomic design|component|figma", "Design Systems & Tokens"),
        (r"\btransformer|attention|lora|rag|llm", "LLM & Transformer Systems"),
        (r"\bkafka|queue|async|concurrency|event", "Async & Event Streaming"),
    ]

    questions_text = " ".join(
        f"{item.get('question', '')} {item.get('answer', '')}"
        for item in section.get("rounds", [])
    )
    coding_problem = section.get("coding_problem") or {}
    combined = f"{questions_text} {coding_problem.get('question', '')}"

    topics: list[str] = []
    for pattern, label in topic_rules:
        if re.search(pattern, combined, re.IGNORECASE) and label not in topics:
            topics.append(label)
            if len(topics) >= 2:
                break

    lang = str((section.get("code_submission") or {}).get("language") or coding_problem.get("language") or "").strip()
    has_coding = bool(coding_problem.get("question"))
    coding_suffix = f"{lang.capitalize() + ' ' if lang else ''}Live Coding" if has_coding else ""

    if len(topics) >= 2:
        return (
            f"{clean_subject}: {topics[0]}, {topics[1]} & {coding_suffix}"
            if coding_suffix
            else f"{clean_subject}: {topics[0]} & {topics[1]}"
        )
    if len(topics) == 1:
        return (
            f"{clean_subject}: {topics[0]} & {coding_suffix}"
            if coding_suffix
            else f"{clean_subject}: {topics[0]} Deep Dive"
        )
    if coding_suffix:
        return f"{clean_subject}: Technical Concepts & {coding_suffix}"

    rounds = section.get("rounds", [])
    if len(rounds) <= 1:
        return f"{clean_subject}: Candidate Background & Core Foundations"
    return f"{clean_subject}: Multi-Round Technical Assessment ({len(rounds)} Rounds)"


class ModeratorAgent:
    """Hosts the interview, coordinates stage handoffs, names sessions, and synthesizes final scores."""

    role_id = "moderator"
    display_name = "Moderator Agent"

    SYSTEM_PROMPT = (
        "You are the Session Moderator agent for InterTrain, a multi-agent technical mock interview platform. "
        "You coordinate candidate onboarding, stage pacing, session summaries, and final rubric calibration "
        "combining Technical Interviewer evaluations with Observer communication and visual telemetry."
    )

    _STAGE_NAMES = {
        1: "Foundational Introduction",
        2: "Core Technical Concepts",
        3: "Internals & Edge Cases",
        4: "Architecture & Trade-Offs",
        5: "Practical Coding Challenge",
    }

    async def craft_opening_question(self, section: dict[str, Any]) -> str:
        prompt = f"""
Subject: {section['subject']}
Round: 1 of 5 (Foundational Warm-Up hosted by Moderator)

Start the mock interview with one welcoming, concise introduction prompt asking the candidate
to introduce themselves and share their hands-on experience, projects, or foundational background related to {section['subject']}.

Return only the question text.
"""
        return await call_agent_llm(prompt, system_prompt=self.SYSTEM_PROMPT, temperature=0.4)

    def coordinate_transition(
        self,
        *,
        from_round: int,
        to_round: int,
        observer_signal: dict[str, Any],
        skipped: bool = False,
    ) -> dict[str, Any]:
        stage_name = self._STAGE_NAMES.get(to_round, f"Stage {to_round}")
        next_speaker = "moderator" if to_round in (1, 5) else "interviewer"

        if to_round == 5:
            directive = (
                f"Transitioning from Round {from_round} Q&A into Round 5 Practical Coding Challenge. "
                "Moderator introduces the practical coding task while Technical Interviewer prepares the sandbox rubric."
            )
        elif skipped:
            directive = (
                f"Candidate skipped Round {from_round}. Advance cleanly to {stage_name} without referencing the skip negatively."
            )
        else:
            shift = observer_signal.get("recommended_difficulty_shift", "maintain")
            directive = f"Advance to {stage_name} with Observer difficulty recommendation='{shift}'."

        return {
            "from_round": from_round,
            "to_round": to_round,
            "stage_name": stage_name,
            "next_speaker": next_speaker,
            "moderator_directive": directive,
        }

    async def generate_session_title(self, section: dict[str, Any]) -> str:
        fallback = build_fallback_session_title(section)
        rounds_summary = "\n".join(
            f"Round {r.get('round')}: {str(r.get('question', ''))[:160]}"
            for r in section.get("rounds", [])[:5]
        )
        coding_q = str((section.get("coding_problem") or {}).get("question", ""))[:220]
        prompt = f"""
Create a concise, descriptive, human-readable title (5 to 9 words) for this completed technical interview session.

Subject: {section.get('subject', 'Technical Interview')}
Questions & Topics Covered:
{rounds_summary or 'Initial introductory round'}
Coding Challenge: {coding_q or 'None'}

Rules:
- Return ONLY the plain title text (no quotes, no markdown, no trailing period).
- Include the specific technical topics covered (e.g., "Backend: Cache Stampede Mitigation & Python Arrays").
- Do NOT return generic names like just "Backend" or "Attempt 1".
"""
        try:
            candidate = (await call_agent_llm(prompt, system_prompt=self.SYSTEM_PROMPT, temperature=0.3)).strip()
            candidate = candidate.strip('"\'`').rstrip(".,:")
            candidate = re.sub(r"\s+", " ", candidate)
            if (
                12 <= len(candidate) <= 100
                and candidate.lower() != str(section.get("subject", "")).strip().lower()
            ):
                return candidate
        except Exception:
            pass
        return fallback

    async def compile_final_evaluation(
        self,
        *,
        section: dict[str, Any],
        observer_summary: dict[str, Any],
    ) -> dict[str, Any]:
        history = interview_history_text(section)
        if section.get("code_explanation"):
            history += "\n\nCandidate explanation of submitted code:\n" + section["code_explanation"]
        if not history:
            history = "The candidate skipped all questions and did not provide an answer."

        highlights = "\n".join(f"- {h}" for h in observer_summary.get("observable_highlights", []))
        prompt = f"""
Subject: {section['subject']}
Format: Progressive Multi-Agent Adaptive Interview (Moderator + Technical Interviewer + Observer)

Evaluate the full interview below using evidence from spoken/typed answers, Observer telemetry, and Technical Interviewer coding results.

Conversation & Explanations:
{history}

Coding Problem:
{json.dumps(section.get('coding_problem'), indent=2)}

Technical Interviewer Code Review:
{json.dumps(section.get('code_review'), indent=2)}

Observer Behavioral & Delivery Report:
{highlights or 'No behavioral or speech telemetry captured.'}
Round Notes: {json.dumps(observer_summary.get('observer_notes', []), indent=2)}

Return ONLY valid JSON:
{{
  "overall_score": 0,
  "technical_accuracy": 0,
  "communication": 0,
  "conciseness": 0,
  "summary": "short balanced interview summary synthesizing technical + communication findings",
  "strengths": ["..."],
  "improvements": ["..."]
}}

Scores MUST be integers 0-100. Base all claims strictly on real observed answers, execution outputs, and telemetry — never diagnose psychological states.
"""
        raw = await call_agent_llm(prompt, system_prompt=self.SYSTEM_PROMPT, temperature=0.5)
        result = parse_json_payload(raw)
        for key in ("overall_score", "technical_accuracy", "communication", "conciseness"):
            try:
                result[key] = max(0, min(100, int(round(float(result.get(key, 0))))))
            except (TypeError, ValueError):
                result[key] = 0
        result.setdefault("summary", "Interview evaluation completed.")
        result.setdefault("strengths", [])
        result.setdefault("improvements", [])
        return result

    async def summarize_history(
        self,
        *,
        subject: str,
        conversation: list[str],
        coding_problem: Any,
        code: str,
        language: str,
        code_review: Any,
    ) -> str:
        prompt = f"""
Write a helpful, honest retrospective interview summary (120–180 words) grounded strictly in the transcript and code evaluation below. Do not return JSON.

Subject: {subject}
Conversation:
{chr(10).join(conversation) or 'No interview answers were saved.'}

Coding problem:
{json.dumps(coding_problem, ensure_ascii=False)}

Candidate code ({language}):
{code[:12000] or 'No code submission was saved.'}

Code review and execution results:
{json.dumps(code_review, ensure_ascii=False)}

Discuss spoken responses and coding execution separately when coding data exists, and recommend the next concrete focus area.
"""
        return (await call_agent_llm(prompt, system_prompt=self.SYSTEM_PROMPT, temperature=0.3)).strip()

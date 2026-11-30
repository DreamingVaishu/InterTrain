"""Observer Agent: monitors answer signals, speech fluency, and visual engagement."""

from __future__ import annotations

import re
from typing import Any


class ObserverAgent:
    """Evaluates observable communication patterns, response depth, and behavioral metrics."""

    role_id = "observer"
    display_name = "Observer Agent"

    _CONCRETE_SIGNAL_RE = re.compile(
        r"\b(because|example|for instance|latency|throughput|index|cache|queue|async|"
        r"complexity|scale|failover|trade-?off|metrics|monitor|schema|token|state|api|"
        r"thread|lock|pipeline|container|docker|kubernetes|sql|react|typescript|python)\b",
        re.IGNORECASE,
    )

    def analyze_turn(
        self,
        *,
        round_number: int,
        question: str,
        answer: str,
        skipped: bool = False,
    ) -> dict[str, Any]:
        """Compute fast, deterministic observable signals for a single round answer."""
        cleaned = (answer or "").strip()
        is_skipped = skipped or cleaned.lower() in {"[skipped by candidate]", "[skipped]"}

        if is_skipped:
            return {
                "round": round_number,
                "word_count": 0,
                "depth_level": "skipped",
                "clarity": "skipped",
                "recommended_difficulty_shift": "ease",
                "technical_markers": [],
                "observation": f"Round {round_number} question was skipped by candidate; ease entry into next concept.",
            }

        words = re.findall(r"\b[\w'-]+\b", cleaned)
        word_count = len(words)
        markers = list(dict.fromkeys(m.group(0).lower() for m in self._CONCRETE_SIGNAL_RE.finditer(cleaned)))[:8]

        if word_count < 18 or (word_count < 30 and not markers):
            depth_level = "brief"
            clarity = "concise_or_vague"
            shift = "ease"
            obs = f"Short answer ({word_count} words); probe for concrete examples or fundamentals."
        elif word_count >= 50 and len(markers) >= 2:
            depth_level = "strong"
            clarity = "structured"
            shift = "escalate"
            obs = (
                f"Detailed technical answer ({word_count} words) referencing {', '.join(markers[:4])}; "
                "ready for deeper trade-offs."
            )
        else:
            depth_level = "adequate"
            clarity = "clear"
            shift = "maintain"
            obs = (
                f"Balanced response ({word_count} words)"
                + (f" covering {', '.join(markers[:3])}." if markers else ".")
            )

        return {
            "round": round_number,
            "question_excerpt": question[:140],
            "word_count": word_count,
            "depth_level": depth_level,
            "clarity": clarity,
            "recommended_difficulty_shift": shift,
            "technical_markers": markers,
            "observation": obs,
        }

    def synthesize_behavioral_summary(
        self,
        *,
        observer_notes: list[dict[str, Any]],
        vision_analytics: dict[str, Any] | None,
        speech_analytics: dict[str, Any] | None,
    ) -> dict[str, Any]:
        """Aggregate multi-round behavioral, speech fluency, and vision telemetry."""
        spoken_turns = [n for n in observer_notes if n.get("depth_level") != "skipped"]
        skipped_count = sum(1 for n in observer_notes if n.get("depth_level") == "skipped")
        avg_words = (
            round(sum(int(n.get("word_count", 0)) for n in spoken_turns) / len(spoken_turns), 1)
            if spoken_turns
            else 0.0
        )

        highlights: list[str] = []
        if skipped_count:
            highlights.append(f"Candidate skipped {skipped_count} question(s).")
        if spoken_turns:
            highlights.append(f"Average spoken response length across answered rounds: {avg_words} words.")

        if speech_analytics:
            fluency = speech_analytics.get("fluencyScore")
            wpm = speech_analytics.get("averageWpm")
            fillers = speech_analytics.get("fillerCount")
            pauses = speech_analytics.get("pauseCount")
            highlights.append(
                f"Speech fluency telemetry: score={fluency}, avg_wpm={wpm}, fillers={fillers}, pauses={pauses}."
            )

        if vision_analytics:
            highlights.append(
                "Visual engagement telemetry: "
                f"confidence={vision_analytics.get('avgConfidence')}%, "
                f"eye_contact={vision_analytics.get('avgEyeContact')}%, "
                f"focus={vision_analytics.get('avgFocus')}%, "
                f"posture={vision_analytics.get('avgPosture')}%, "
                f"frames={vision_analytics.get('framesAnalyzed', 0)}."
            )

        return {
            "agent": self.role_id,
            "answered_rounds_observed": len(spoken_turns),
            "skipped_rounds": skipped_count,
            "average_answer_words": avg_words,
            "observer_notes": observer_notes,
            "vision_analytics": vision_analytics,
            "speech_analytics": speech_analytics,
            "observable_highlights": highlights,
        }

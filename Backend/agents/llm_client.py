"""Shared OpenRouter LLM client and resilient JSON helpers for agents."""

from __future__ import annotations

import json
import os
import re
from typing import Any

import httpx
from dotenv import load_dotenv
from fastapi import HTTPException

load_dotenv()


def get_llm_config() -> tuple[str | None, str]:
    return os.getenv("OPENROUTER_API_KEY"), os.getenv("OPENROUTER_MODEL", "openai/gpt-oss-120b")


def clean_json_text(text: str) -> str:
    """Strip markdown fences and extract a top-level JSON object when wrapped in prose."""
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    cleaned = cleaned.strip()
    if cleaned.startswith("{") and cleaned.endswith("}"):
        return cleaned
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        return cleaned[start : end + 1]
    return cleaned


def parse_json_payload(raw_text: str) -> dict[str, Any]:
    cleaned = clean_json_text(raw_text)
    data = json.loads(cleaned)
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object response from agent LLM")
    return data


async def call_agent_llm(
    user_prompt: str,
    *,
    system_prompt: str = "",
    temperature: float = 0.4,
    timeout: float = 60.0,
) -> str:
    api_key, model = get_llm_config()
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY is not configured")

    messages: list[dict[str, str]] = []
    if system_prompt.strip():
        messages.append({"role": "system", "content": system_prompt.strip()})
    messages.append({"role": "user", "content": user_prompt.strip()})

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    body = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
    }

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers=headers,
                json=body,
            )
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"OpenRouter connection error: {exc}")

    if response.is_error:
        raise HTTPException(status_code=502, detail=f"OpenRouter error: {response.text[:500]}")

    data = response.json()
    text = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
    if not text:
        raise HTTPException(status_code=502, detail="OpenRouter returned an empty response")
    return text

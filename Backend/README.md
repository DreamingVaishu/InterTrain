# InterTrain Backend

FastAPI backend for the InterTrain live technical interview simulator.

## External Services

- **OpenRouter:** Generates progressive interview questions (Rounds 1–4), practical Round 5 coding problems, code complexity/quality reviews, automatic session titles, missing history summaries, and final interview evaluations.
- **Deepgram:** Real-time WebSocket Speech-to-Text (`nova-3` with `filler_words=true` and word timings) plus Aura-2 Text-to-Speech WAV synthesis.
- **Wandbox:** Multi-language sandbox code execution for **Run Code** and Round 5 test-case validation.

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

Check health: `GET http://127.0.0.1:8000/health`

## API Endpoints & Session Storage

- `POST /api/live-interview/start` — Creates `sections/section_{id}.json` and synthesizes Round 1 TTS audio under `audio/`.
- `POST /api/live-interview/answer` — Records spoken/typed round answer (or Round 5 `code_explanation`) and advances round progression.
- `POST /api/live-interview/submit-code` — Executes submitted code across test cases on Wandbox and runs AI code review.
- `POST /api/live-interview/complete` — Persists `vision_analytics` & `speech_analytics`, computes `duration_seconds`, generates `session_title`, and saves final evaluation.
- `GET /api/live-interview/sessions` — Lists saved sessions from `sections/` with timestamps, durations, titles, and scores.
- `GET /api/live-interview/{section_id}` — Returns full section JSON.
- `PATCH` / `POST /api/live-interview/{section_id}/title` — Renames a saved session (`session_title` & `title_is_custom: true`).
- `GET /api/live-interview/audio/{filename}` — Streams synthesized WAV audio.
- `POST /api/run-code` — Runs arbitrary code + custom stdin in Wandbox.
- `POST /api/summarize-history` — Generates coaching summaries for saved interviews missing one.
- `WS /ws/live-interview/{section_id}` — Relays browser audio chunks to Deepgram Nova-3 STT and streams back transcripts + word timings.

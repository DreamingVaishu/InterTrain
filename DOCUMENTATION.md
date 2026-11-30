# InterTrain Technical Documentation

This document provides the current technical breakdown of the **InterTrain** platform, covering system architecture, multi-modal streaming workflows, MediaPipe vision and speech telemetry, API specifications, and frontend structure.

---

## 1. System Architecture

InterTrain follows a decoupled React + FastAPI client-server architecture combining streaming speech recognition, text-to-speech playback, browser-side MediaPipe landmark telemetry, remote code execution, and structured JSON session storage:

```
+------------------------------------------------------------------------+
|                          REACT 19 FRONTEND                             |
|                                                                        |
|  [Auth & Dev Mode] -> [Dashboard & Tracks] -> [Device & Vision Setup]  |
|                                                                        |
|                 +------------------------------------+                 |
|                 |       LIVE INTERVIEW WORKSPACE     |                 |
|                 |  Conference Spotlight <-> Code IDE |                 |
|                 |  MediaPipe Mesh + Speech Fluency |                 |
|                 +------------------------------------+                 |
|                        |                        ^                      |
+------------------------|------------------------|----------------------+
                         | Audio / REST / Vision  | Transcripts / WAV
                         v                        |
+------------------------------------------------------------------------+
|                     FASTAPI MULTI-AGENT BACKEND                        |
|                                                                        |
|  * ModeratorAgent + TechnicalInterviewerAgent + ObserverAgent          |
|  * Orchestrator Handoffs, Tracing & Agent Status (/api/agents/*)       |
|  * WebSocket Audio Relay (/ws/live-interview/{section_id})             |
|  * Interview & Code REST API (/api/live-interview/*, /api/run-code)    |
|  * Flat JSON Session Store (Backend/sections/section_{id}.json)        |
|  * Cached TTS Audio Files (Backend/audio/{section_id}_{round}.wav)     |
+--------+------------------------------+-------------------------+------+
         |                              |                         |
         v                              v                         v
+-------------------+        +--------------------+     +----------------+
|  DEEPGRAM CLOUD   |        |  OPENROUTER CLOUD  |     |  WANDBOX API   |
|                   |        |                    |     |                |
| * Nova-3 STT (WS) |        | * Adaptive Rounds  |     | * Multi-lang   |
|   + Word Timings  |        | * Round 5 Coding   |     |   Code Runner  |
|   + Filler Words  |        | * Code & Final Eval|     | * Test Cases   |
| * Aura-2 TTS WAV  |        | * Auto Title Gen   |     |                |
+-------------------+        +--------------------+     +----------------+
```

*(Note: Multi-Agent orchestration runs via `Backend/agents/` (`ModeratorAgent`, `TechnicalInterviewerAgent`, `ObserverAgent`, and `MultiAgentOrchestrator`); sessions persist locally to `Backend/sections/` + `localStorage` while database persistence is integrated separately by teammates.)*

---

## 2. Core Workflows & Functional Concepts

### 2.1 Authentication & Candidate Profile
- Email/password sign-in/sign-up, one-click **Developer Mode (Instant Access)**, and OAuth-style bypass options persist active user info in `localStorage` (`intertrain_user`).
- [ProfileView.tsx](Frontend/src/views/ProfileView.tsx) persists personal details, bio, target role, domains, skills, education, experience, projects, resume filename metadata, and synced interview preferences (`intertrain_preferences`).

### 2.2 Practice Tracks & Progressive Adaptive Rounds
- Candidates browse curated practice sets in [PracticesView.tsx](Frontend/src/views/PracticesView.tsx) or launch tracks directly from [HomeView.tsx](Frontend/src/views/HomeView.tsx).
- Static difficulty selectors were replaced with **automatic progressive difficulty**:
  - **Round 1:** Foundational introduction and background check.
  - **Rounds 2–4:** Adaptive probing stepping into core implementation details, edge cases, failure modes, and architecture trade-offs based on previous answers.
  - **Round 5:** Live practical coding problem written from scratch in an empty Monaco editor (`starter_code: ""`), validated against deterministic test cases via Wandbox, followed by a spoken or typed complexity explanation.

### 2.3 Pre-Interview Device & Vision Check (`InterviewSetupView`)
- **Live Camera Preview & MediaPipe Readiness:** Initializes `FaceLandmarker` + `PoseLandmarker` from local `/mediapipe/wasm` assets, renders the 478-point wireframe mesh (`FaceTrackingOverlay`), and verifies real face framing and face-region luminance (`Quick Checklist`).
- **Microphone Level Meter & Mute Toggle:** Live Web Audio `AnalyserNode` bar meter using synced mute state.
- **Speaker Selection & Test Chime:** Enumerates audio outputs and plays a harmonic Web Audio chime on the selected speaker (`setSinkId` when supported), forwarding chosen device IDs into `LivePracticeView`.
- **19-Digit Section Routing:** Generates a persistent session ID synchronized to `/projects/:sessionId`.

### 2.4 Live Multimodal Interview Room (`LivePracticeView`)
- **Automatic Speaker Spotlight:** Defaults to a balanced 2×2 panel grid (**Moderator**, **Technical Interviewer**, **Candidate**, **Observer**) and automatically spotlights whoever is currently speaking without hiding the remaining panelists.
- **Animated AI Agent Video Panels ([agentVideos.ts](Frontend/src/components/avatar/agentVideos.ts), [AgentAvatarVideo.tsx](Frontend/src/components/avatar/AgentAvatarVideo.tsx), [useAgentVideoManager.ts](Frontend/src/hooks/useAgentVideoManager.ts)):**
  - All AI panels stream hardware-decoded muted MP4 animations directly from `Frontend/public/avatars/{Interviewer,Moderator,Observer}/` with flicker-free layered crossfades, paused inactive clip buffers, one-shot `speaking` deduplication synced to audio playback, `processing` loops during answer/code evaluation and stage transitions, and continuous `observing` until session completion (`completed`).
  - **Lifecycle Mapping:** Startup (`starting`) -> Moderator `processing`; Round 1 intro & Round 5 coding intro -> Moderator `speaking`; Candidate answering/coding -> Interviewer/Moderator `idle`, Observer `observing`; Answer evaluation (Rounds 1–3) & code execution/review -> Interviewer `processing`; Round 4 -> Round 5 transition & session wrap-up -> Moderator + Interviewer `processing`; Session ended -> Observer paused.
- **Integrated Monaco Workspace:** Switches seamlessly into full IDE mode for Round 5 (or manually via the dock), keeping countdown timer, mute/unmute mic, camera toggle, language selector (`python`, `javascript`, `typescript`, `java`, `cpp`), custom stdin, **Run Code**, **Submit**, and **End Session** accessible. Uses locally bundled `monaco-editor` with Vite web workers (`editor.worker`, `ts.worker`) and a resilient `<textarea>` fallback ([MonacoEditor.tsx](Frontend/src/components/MonacoEditor.tsx)) alongside cached MediaPipe WASM initialization ([useVisionSystem.ts](Frontend/src/hooks/useVisionSystem.ts)), avoiding CDN dependencies and global AMD `define()` conflicts. When switching back to Video stage after Round 5 submission, a compact **Code Evaluation** card + **View Code & Tests** shortcut stays visible in the right sidebar.
- **Voice + Typed Fallback:** Deepgram Nova-3 transcribes spoken answers with filler-word and word-timing telemetry; a typed answer input bar right under **Live Transcription** lets candidates submit answers cleanly even if voice hardware is unavailable or muted.
- **Preferences Integration:** Honors `enableVoiceSynth` (skipping autoplay when muted while keeping manual Replay with `forceRestart` + Continue with Microphone) and `autoStartTimer` from [SettingsModal.tsx](Frontend/src/components/SettingsModal.tsx) (`intertrain_preferences`).

#### Verified Avatar MP4 Assets & Playback Reference

| Role | State | Public Path | Resolution / FPS | Duration | Mode | Keyframe Cues |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Interviewer** | `idle` | `/avatars/Interviewer/Interviwer_idle.mp4` | `1280×720` · `23.935` | `10.027s` | Loop | `00:00` neutral clasped hands; `00:01–00:03` gentle left tilt + blink; `00:07–00:09` nod & return |
| **Interviewer** | `speaking` | `/avatars/Interviewer/Interviewer_Speaking.mp4` | `1280×720` · `23.935` | `10.027s` | One-shot | `00:01` left arm lifts; `00:04` peak chest-level explain gesture; `00:07–00:09` lowers back to desk |
| **Interviewer** | `processing` | `/avatars/Interviewer/Interviwer_Processing.mp4` | `1280×720` · `23.935` | `10.027s` | Loop | `00:02–00:04` peak hand-on-chin thinking pose; `00:05–00:07` types on holographic display; `00:08–00:09` returns centered |
| **Moderator** | `idle` | `/avatars/Moderator/Moderator_Idle.mp4` | `848×478` · `23.936` | `10.027s` | Loop | `00:01–00:03` left tilt + warm arc eyes; `00:04–00:06` gentle right tilt; `00:07–00:09` re-centers |
| **Moderator** | `speaking` | `/avatars/Moderator/Moderator_Speaking.mp4` | `848×478` · `23.936` | `10.027s` | One-shot | `00:01–00:03` welcoming host tilt (`^ ^` eyes); `00:04–00:07` conversational shift; `00:08–00:09` settles centered |
| **Moderator** | `processing` | `/avatars/Moderator/Moderator_Processing.mp4` | `848×478` · `23.936` | `10.027s` | Loop | `00:00–00:03` opening nod; `00:04–00:06` circular scanning irises + active laptop typing; `00:07–00:09` returns smiling |
| **Observer** | `observing` | `/avatars/Observer/Observer_Observing.mp4` | `1280×720` · `23.935` | `10.027s` | Loop (stops on end) | `00:01–00:03` writes stylus notes on tablet; `00:04–00:06` peak direct check toward candidate; `00:07–00:09` returns to tablet |

### 2.5 Observable Vision & Speech Fluency Telemetry
All vision and speech metrics are strictly framed as **observable delivery indicators**, never psychological or emotional diagnoses:
- **Vision Telemetry (`useVisionSystem` & `ConfidenceAnalysisBar`):** Eye-contact alignment, head focus stability, posture steadiness, facial composure, lighting luminance, and composite observed Confidence Index accumulated into `SessionVisionSummary`.
- **Speech Telemetry (`speechAnalytics.ts`):** Live and session-wide **WPM**, **filler-word count/rate/breakdown**, **pause count/max/total (`>= 1.2s`)**, and **fluency score (`0–100`)**.

### 2.6 Reports, Synced Editable History & Analytics
- **`AttemptReviewView`:** Displays overall donut gauge, technical precision, communication/confidence, conciseness, coding verdict/execution complexity review, persisted **Observable Speech & Behavioural Indicators**, expandable Q&A accordion, per-question length/category telemetry, and session-tailored recommendations.
- **Auto-Generated Editable History Titles (`historyTitle.ts` & Backend):** Automatically creates descriptive topic-based titles via LLM / keyword fallback, syncs manual renames across Sidebar, HistoryView, AttemptReviewView, `localStorage`, and `Backend/sections/section_*.json`.
- **Accurate Dates, Times & Durations (`historyTime.ts`):** Displays exact local timestamps (`Today, HH:MM AM/PM`, `Yesterday, ...`, or `DD Mon YYYY, HH:MM AM/PM`), real elapsed wall-clock durations (`duration_seconds`), and chronological sorting across Sidebar, History, Analytics, Home, and Review.

---

## 3. Voice, Vision & Code Pipeline Details

### 3.1 Deepgram Speech-to-Text (`WS /ws/live-interview/{section_id}`)
Connects to `wss://api.deepgram.com/v1/listen` with:
- `model=nova-3`, `language=en-US`
- `smart_format=true`, `punctuate=true`, `filler_words=true`
- `interim_results=true`, `vad_events=true`
- `endpointing=1500`, `utterance_end_ms=3000`, `container=webm`
- Emits `transcript` frames forwarding `is_final`, `speech_final`, and final `words` (`{ word, start, end }`) plus `utterance_end` events.

### 3.2 Deepgram Text-to-Speech
- Requests `https://api.deepgram.com/v1/speak?model=aura-2-thalia-en&encoding=linear16&container=wav`.
- Caches synthesized WAV files under `Backend/audio/{section_id}_{round}.wav` and serves them from `GET /api/live-interview/audio/{filename}`.

### 3.3 OpenRouter LLM Gateway
- Calls OpenRouter `https://openrouter.ai/api/v1/chat/completions` (`OPENROUTER_MODEL`, default `openai/gpt-oss-120b`) asynchronously via `httpx`.

### 3.4 Wandbox Code Execution
- Compiles/executes candidate code for `POST /api/run-code` and runs Round 5 test cases concurrently (`asyncio.gather`) in `POST /api/live-interview/submit-code` (plus pre-Round-5 scratch submissions with `is_scratch: true`).
- Normalizes top-level Java `public class` names for Wandbox single-file execution (`prog.java`), ensures trailing stdin newlines and `\r\n` comparison normalization, retries once on transient HTTP 502/503/504 errors, and maps timeouts cleanly to `"error": "timeout"`.

---

## 4. API Specification (`http://localhost:8000`)

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/health` | `GET` | Health check returning `{"status": "ok", "multi_agent": true}`. |
| `/api/agents/status` | `GET` | Returns Multi-Agent architecture metadata and role capabilities (`moderator`, `interviewer`, `observer`). |
| `/api/live-interview/start` | `POST` | Runs `ModeratorAgent`, creates `section_{id}.json`, generates Round 1 prompt + TTS WAV, initializes `session_title`. |
| `/api/live-interview/answer` | `POST` | Runs `ObserverAgent` -> `ModeratorAgent` -> `TechnicalInterviewerAgent` (or preserves submitted Round 5 code while saving `code_explanation`). |
| `/api/live-interview/submit-code` | `POST` | Runs test cases concurrently on Wandbox + `TechnicalInterviewerAgent` code review (also supports pre-Round-5 scratch reviews). |
| `/api/live-interview/complete` | `POST` | Runs `ObserverAgent` behavioral aggregation + `ModeratorAgent` evaluation, saves telemetry, duration, `session_title`, and `agent_memory`. |
| `/api/live-interview/sessions` | `GET` | Lists disk sessions with `section_id`, `subject`, `session_title`, `status`, `started_at`, `completed_at`, `duration_seconds`, `overall_score`. |
| `/api/live-interview/{section_id}` | `GET` | Returns full saved session JSON including rounds, code submission, reviews, telemetry, and `agent_memory`. |
| `/api/live-interview/{section_id}/agents` | `GET` | Returns per-round `observer_notes` and Multi-Agent `agent_trace` for a section. |
| `/api/live-interview/{section_id}/title` | `PATCH` / `POST` | Persists a custom renamed `session_title` (`title_is_custom: true`) to disk JSON. |
| `/api/live-interview/audio/{filename}` | `GET` | Streams cached WAV speech audio. |
| `/api/run-code` | `POST` | Ad-hoc sandbox execution from the editor **Run Code** button. |
| `/api/summarize-history` | `POST` | Generates retrospective coach summaries for saved sessions missing a final summary. |
| `/ws/live-interview/{section_id}` | `WS` | Bidirectional WebSocket audio relay to Deepgram Nova-3 STT. |

---

## 5. Project File Structure

```
Backend/
├── agents/
│   ├── __init__.py                # Exports MultiAgentOrchestrator & agent roles
│   ├── llm_client.py              # Shared OpenRouter async client & resilient JSON parser
│   ├── moderator_agent.py         # Round 1 host, transitions, titles & holistic evaluation
│   ├── interviewer_agent.py       # Adaptive probing, Round 5 tasks & code critique
│   ├── observer_agent.py          # Response depth cues, speech fluency & vision summary
│   └── orchestrator.py            # Multi-agent pipeline coordinator & trace recorder
├── main.py                        # FastAPI REST + WebSocket backend & Wandbox executor
├── requirements.txt               # Python runtime dependencies
├── sections/                      # Local disk session JSON records (pre-database store)
└── audio/                         # Cached Deepgram Aura-2 WAV speech responses

Frontend/
├── public/
│   ├── avatars/                   # Role-specific MP4 videos (Interviewer/, Moderator/, Observer/)
│   └── mediapipe/wasm/            # Self-hosted MediaPipe WASM files
└── src/
    ├── assets/                    # Brand logos & backgrounds (logo.jpg, login.jpg)
    ├── components/
    │   ├── avatar/
    │   │   ├── agentVideos.ts     # Exact MP4 paths, state types & animation cue specs
    │   │   └── AgentAvatarVideo.tsx # Strictly muted flicker-free layered video player
    │   ├── Sidebar.tsx            # Resizable navigation rail, searchable Recents, inline rename
    │   ├── RobotAssistant.tsx     # Animated SVG mascot (waving Home greeting, coding laptop & thumbs-up)
    │   ├── MonacoEditor.tsx       # Locally bundled Monaco editor (Vite workers + textarea fallback)
    │   ├── SettingsModal.tsx      # Synced intertrain_preferences modal (voice, timer, rigor)
    │   └── vision/
    │       ├── FaceTrackingOverlay.tsx # 478-point MediaPipe wireframe + iris rings canvas overlay
    │       └── ConfidenceAnalysisBar.tsx # Real-time observable confidence/focus/posture telemetry bar
    ├── hooks/
    │   ├── useAgentVideoManager.ts # Centralized AI agent video state & speech lifecycle hook
    │   └── useVisionSystem.ts     # Real-time MediaPipe FaceLandmarker & PoseLandmarker hook
    ├── services/
    │   ├── liveInterview.ts       # Live interview lifecycle, session fetch & rename API client
    │   └── codeExecution.ts       # Wandbox Run Code & AI code submission API client
    ├── utils/
    │   ├── session.ts             # 19-digit session ID generator & URL sync helpers
    │   ├── speechAnalytics.ts     # WPM, filler words, pauses & fluency computation
    │   ├── historyTitle.ts        # Auto-title generator & custom rename resolver
    │   └── historyTime.ts         # Accurate date, time & duration formatting + sorting
    ├── views/
    │   ├── HomeView.tsx           # Dashboard, Quick-Launch mock card, Recent Activity
    │   ├── PracticesView.tsx      # Topic cards & category filtering
    │   ├── InterviewSetupView.tsx # Camera/Mic/Speaker checks + Quick Checklist + Setup Help modal
    │   ├── LivePracticeView.tsx   # 2x2 Spotlight Conference with animated MP4 agents, IDE & telemetry
    │   ├── AttemptReviewView.tsx  # Scorecards, coding evaluation, speech & vision breakdown, inline rename
    │   ├── HistoryView.tsx        # Merged local + backend session catalog with search, dates, durations & rename
    │   ├── AnalyticsView.tsx      # Chronological progression chart, skill breakdown & domain readiness
    │   ├── BestPracticesView.tsx  # Searchable Help Center, workflow walkthrough & interactive FAQs
    │   ├── ProfileView.tsx        # Persisted candidate profile, resume metadata & synced calibration settings
    │   └── auth/LoginPage.tsx     # Sign-in, Sign-up, OAuth-style entry, recovery hint & Instant Developer Mode
    ├── data/mockData.ts           # Seed tracks and descriptive initial attempts
    ├── types.ts                   # Shared domain models
    └── App.tsx                    # Root routing, URL state, localStorage migration & rename sync
```

---

## 6. Security & Storage Boundaries
- **API Keys:** Kept strictly server-side inside `Backend/.env` (`OPENROUTER_API_KEY`, `DEEPGRAM_API_KEY`).
- **CORS:** `CORSMiddleware` allows `localhost:3000`, `127.0.0.1:3000`, `localhost:5173`, and `127.0.0.1:5173`.
- **Storage Model:** Interviews are saved locally on disk under `Backend/sections/` and `Backend/audio/`, while candidate preferences, profile data, and history overrides live in `localStorage` until the database integration layer is added.

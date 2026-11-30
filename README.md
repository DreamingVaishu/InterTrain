<div align="center">

# InterTrain
### *AI-Powered Live Technical Interview & Multi-Modal Simulation Platform*

**Practice. Perform. Grow.**

[![React](https://img.shields.io/badge/Frontend-React%2019%20%7C%20TypeScript%20%7C%20Vite-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20%7C%20Python%203.10+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Deepgram](https://img.shields.io/badge/Audio-Deepgram%20Nova--3%20STT%20%26%20Aura%20TTS-13EF93?logo=deepgram&logoColor=black)](https://deepgram.com/)
[![OpenRouter](https://img.shields.io/badge/AI-OpenRouter%20LLMs-6366F1)](https://openrouter.ai/)
[![MediaPipe](https://img.shields.io/badge/Vision-MediaPipe%20Face%20%26%20Pose-0F9D58)](https://developers.google.com/mediapipe)
[![TailwindCSS](https://img.shields.io/badge/Styling-Tailwind%20CSS-38B2AC?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

</div>

---

## Overview

**InterTrain** is a web-based technical interview and viva simulator designed to mirror live screening evaluations instead of static flashcards or self-paced problem lists. Candidates speak through adaptive technical questions, solve practical coding challenges from scratch inside an integrated IDE, get real-time feedback on voice fluency and camera presence, and review structured diagnostic scorecards.

---

## Implemented Features

| Feature | Current Capability |
| :--- | :--- |
| **5-Round Progressive Flow** | Rounds 1–4 adapt in depth from warm-up to architecture trade-offs based on previous answers; Round 5 presents a practical coding task. |
| **Animated Multi-Agent Video Stage** | State-driven muted MP4 animations (`idle`, one-shot `speaking`, `processing`, `observing`) across Moderator, Technical Interviewer, and Observer panels synced to round events and TTS speech in Conference & Coding modes. |
| **Real-Time Voice Pipeline + Fallback** | Deepgram Nova-3 WebSocket STT (with filler words and word timings), Deepgram Aura-2 WAV TTS playback, plus an inline typed-answer bar when muted or without a mic. |
| **MediaPipe Vision & Confidence Telemetry** | Real-time 478-point `FaceLandmarker` wireframe mesh + `PoseLandmarker` posture checks computing observable eye-contact, focus, posture, lighting luminance, and composite Confidence % gauges. |
| **Speech Pattern & Fluency Analytics** | Live and persisted WPM, filler-word counts/breakdown, pause count/duration (`>= 1.2s`), and fluency scores (`0–100`). |
| **Scratch Code Editor & Sandbox** | Locally bundled `monaco-editor` (`starter_code: ""`, Vite web workers, fallback editor) supporting `python`, `javascript`, `typescript`, `java` (including `Main.java`), and `cpp`, with Wandbox **Run Code**, concurrent Round 5 test-case **Submit**, pre-Round-5 scratch checks, and complexity review. |
| **Auto-Named, Editable History & Reports** | Automatically generated topic-specific session titles, synced inline renaming across Sidebar/History/Review/Backend JSON, exact local timestamps, wall-clock duration tracking, and comprehensive reports. |
| **Hardware Setup & Help Center** | Live camera/lighting/mic/speaker verification (`Quick Checklist`), synced `SettingsModal` & `ProfileView` preferences, and a searchable Help Center & Guides page (`BestPracticesView`). |

---

## Architecture & Tech Stack

```mermaid
graph TD
    Client["React 19 Frontend<br/>(Vite :3000, TypeScript, Tailwind, MediaPipe Vision)"]
    API["FastAPI Multi-Agent Backend<br/>(Moderator + Interviewer + Observer Orchestrator :8000)"]
    Deepgram["Deepgram Cloud<br/>(Nova-3 STT + Aura-2 TTS)"]
    OpenRouter["OpenRouter API Gateway<br/>(Adaptive Questions, Coding Review, Summary, Title Gen)"]
    Wandbox["Wandbox Sandbox<br/>(Multi-Language Code Execution)"]
    Storage["Disk JSON & Browser Storage<br/>(Backend/sections + audio + localStorage)"]

    Client <==>|"WebSocket (Audio Stream / Word Timings)"| API
    Client -->|"REST API (Interview, Code, Sessions)"| API
    API <==>|"WebSocket (Nova-3 STT)"| Deepgram
    API -->|"HTTP POST (Aura-2 TTS WAV)"| Deepgram
    API -->|"HTTP POST (LLM Prompts)"| OpenRouter
    API -->|"HTTP POST (Compile & Test)"| Wandbox
    API -->|"Persist Sections & Audio"| Storage
```

### Current Scope Notes
- The Multi-Agent backend (`ModeratorAgent`, `TechnicalInterviewerAgent`, `ObserverAgent`, and `MultiAgentOrchestrator` under `Backend/agents/`) is now active; Database persistence remains handled separately by your teammate, with sessions stored cleanly in flat JSON files (`Backend/sections/section_*.json`) and browser `localStorage`.

---

## Quick Start

For full setup instructions and troubleshooting, see [INSTRUCTIONS.md](INSTRUCTIONS.md).

```bash
# 1. Clone the repository
git clone https://github.com/DreamingVaishu/InterTrain.git
cd InterTrain

# 2. Setup and run Backend
cd Backend
python -m venv venv
# Windows:
.\venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # Fill in OPENROUTER_API_KEY and DEEPGRAM_API_KEY
uvicorn main:app --host 127.0.0.1 --port 8000 --reload

# 3. Setup and run Frontend (in another terminal)
cd ../Frontend
npm install
npm run dev
```

Open **`http://localhost:3000`** in your browser.

---

## Documentation Directory

| Document | Content |
| :--- | :--- |
| [DOCUMENTATION.md](DOCUMENTATION.md) | Technical architecture, MediaPipe/speech telemetry pipeline, API reference, and frontend file structure. |
| [INSTRUCTIONS.md](INSTRUCTIONS.md) | Step-by-step setup guide, API keys, usage walkthrough, and troubleshooting. |
| [Backend/README.md](Backend/README.md) | FastAPI endpoints, environment configuration, and execution flow. |
| [Frontend/README.md](Frontend/README.md) | Vite/React app setup, module map, and feature overview. |

---

## Team Members
- Vaishnav Kadav 
- Aman Kanojiya 
- Chetna Bayas  
- Ashish Senger 
- Tanvi Khandare 

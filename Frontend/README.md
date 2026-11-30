# InterTrain - Frontend Web Application

React 19 + TypeScript + Vite client application for **InterTrain**, providing real-time camera/microphone diagnostics, MediaPipe face & posture telemetry, state-driven animated MP4 AI agent panels, bidirectional Deepgram speech interaction, an integrated Monaco coding workspace, synced history management, and analytics scorecards.

---

## Technology Stack

- **Framework:** React 19 + TypeScript (`~5.8`)
- **Bundler:** Vite 6 (runs dev server on `http://localhost:3000`)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`) + Lucide React icons
- **Animated Agent Panels:** Synchronized, muted MP4 playback (`AgentAvatarVideo` + `useAgentVideoManager`) across Conference & Coding layouts
- **Computer Vision:** `@mediapipe/tasks-vision` (`FaceLandmarker` + `PoseLandmarker`, cached WASM loader under `public/mediapipe/wasm/`)
- **Code Workspace:** Locally bundled `monaco-editor` (lazy Vite-chunked ESM + web workers for Python, JavaScript, TypeScript, Java, and C++) with resilient plain-editor fallback
- **Audio & Streaming:** MediaDevices API, Web Audio API (`AnalyserNode`, speaker test chime, `setSinkId` output routing), HTML5 Audio, WebSocket STT client

---

## Directory Structure

```
Frontend/
├── public/
│   ├── avatars/
│   │   ├── Interviewer/             # Interviwer_idle.mp4, Interviewer_Speaking.mp4, Interviwer_Processing.mp4
│   │   ├── Moderator/               # Moderator_Idle.mp4, Moderator_Speaking.mp4, Moderator_Processing.mp4
│   │   └── Observer/                # Observer_Observing.mp4
│   └── mediapipe/wasm/              # Self-hosted MediaPipe Face/Pose WASM runtime files
└── src/
    ├── assets/                          # Brand images & login artwork (logo.jpg, login.jpg)
    ├── components/
    │   ├── avatar/
    │   │   ├── agentVideos.ts           # Exact MP4 asset map, role state types & cue timestamps
    │   │   └── AgentAvatarVideo.tsx     # Flicker-free strictly muted layered avatar video player
    │   ├── Sidebar.tsx                  # Resizable nav rail, searchable Recents, inline rename, profile menu
    │   ├── RobotAssistant.tsx           # Animated SVG mascot (waving greeting, coding laptop & thumbs-up)
    │   ├── MonacoEditor.tsx             # Locally bundled code editor (Vite workers + textarea fallback)
    │   ├── SettingsModal.tsx            # Synced intertrain_preferences modal (voice, timer, rigor)
    │   └── vision/
    │       ├── FaceTrackingOverlay.tsx  # Real-time 478-point wireframe & iris canvas overlay
    │       └── ConfidenceAnalysisBar.tsx# Real-time observable vision metrics bar
    ├── hooks/
    │   ├── useAgentVideoManager.ts      # Centralized agent video state machine & speech deduplication
    │   └── useVisionSystem.ts           # MediaPipe inference loop, luminance & observable summary hook
    ├── services/
    │   ├── liveInterview.ts             # Backend REST API client (/api/live-interview/*)
    │   └── codeExecution.ts             # Sandbox Run & Submit API client
    ├── utils/
    │   ├── session.ts                   # 19-digit session ID generation & /projects/:id routing
    │   ├── speechAnalytics.ts           # Live & session WPM, filler words, pauses & fluency calculations
    │   ├── historyTitle.ts              # Auto topic-title generator & custom rename cache resolver
    │   └── historyTime.ts               # Accurate local date/time formatting & elapsed durations
    ├── views/
    │   ├── HomeView.tsx                 # Dashboard, Quick-Launch mock session, Recent Activity
    │   ├── PracticesView.tsx            # Category-filtered practice sets & track launcher
    │   ├── InterviewSetupView.tsx       # Camera/Mic/Speaker checks, Quick Checklist & Setup Help modal
    │   ├── LivePracticeView.tsx         # 2x2 Spotlight room with animated MP4 agents, IDE workspace & telemetry
    │   ├── AttemptReviewView.tsx        # Evaluation donut, coding review, vision/speech breakdown & inline rename
    │   ├── HistoryView.tsx              # Local + backend session browser with search, timestamps & inline edit
    │   ├── AnalyticsView.tsx            # Score trend chart, skill bars & domain readiness
    │   ├── BestPracticesView.tsx        # Theme-matched searchable Help Center, guides & FAQ accordion
    │   ├── ProfileView.tsx              # Persisted candidate profile, resume metadata & calibration controls
    │   └── auth/LoginPage.tsx           # Sign-in, Sign-up, recovery guidance & Instant Developer Mode
    ├── data/mockData.ts                 # Seed tracks & initial sample attempts
    ├── types.ts                         # Shared interfaces (SpeechAnalytics, VisionAnalytics, InterviewConfig, etc.)
    └── App.tsx                          # Root state, URL routing & cross-view rename/preference sync
```

---

## Commands

```bash
cd Frontend
npm install          # Install packages
npm run dev          # Start Vite dev server at http://localhost:3000
npm run lint         # Run TypeScript check (tsc --noEmit)
npm run build        # Build production bundle into dist/
npm run preview      # Preview production build
```

---

## Backend Connectivity

Defaults to `http://localhost:8000` (configurable via `VITE_API_URL` in `Frontend/.env`):
- **REST Endpoints:** `http://localhost:8000/api/agents/status`, `/api/live-interview/*`, `/api/run-code`, `/api/summarize-history`
- **WebSocket Streaming:** `ws://localhost:8000/ws/live-interview/{section_id}`

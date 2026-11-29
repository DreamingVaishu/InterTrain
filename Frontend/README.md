# InterTrain - Frontend Web Application

React 19 + TypeScript + Vite client application for **InterTrain**, providing real-time camera/microphone diagnostics, MediaPipe face & posture telemetry, bidirectional Deepgram speech interaction, an integrated Monaco coding workspace, synced history management, and analytics scorecards.

---

## Technology Stack

- **Framework:** React 19 + TypeScript (`~5.8`)
- **Bundler:** Vite 6 (runs dev server on `http://localhost:3000`)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`) + Lucide React icons
- **Computer Vision:** `@mediapipe/tasks-vision` (`FaceLandmarker` + `PoseLandmarker`, WASM hosted under `public/mediapipe/wasm/`)
- **Code Workspace:** Integrated `MonacoEditor` supporting Python, JavaScript, TypeScript, Java, and C++
- **Audio & Streaming:** MediaDevices API, Web Audio API (`AnalyserNode`, speaker test chime, `setSinkId` output routing), HTML5 Audio, WebSocket STT client

---

## Directory Structure

```
Frontend/src/
├── assets/                          # Brand images & login artwork
├── components/
│   ├── Sidebar.tsx                  # Resizable nav rail, searchable Recents, inline rename, profile menu
│   ├── RobotAssistant.tsx           # Interactive mascot component
│   ├── MonacoEditor.tsx             # Scratch code editor
│   ├── SettingsModal.tsx            # Synced intertrain_preferences modal (voice, timer, rigor)
│   └── vision/
│       ├── FaceTrackingOverlay.tsx  # Real-time 478-point wireframe & iris canvas overlay
│       └── ConfidenceAnalysisBar.tsx# Real-time observable vision metrics bar
├── hooks/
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
│   ├── LivePracticeView.tsx         # 2x2 Spotlight room, IDE coding mode, typed fallback & telemetry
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
- **REST Endpoints:** `http://localhost:8000/api/live-interview/*`, `/api/run-code`, `/api/summarize-history`
- **WebSocket Streaming:** `ws://localhost:8000/ws/live-interview/{section_id}`

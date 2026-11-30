# InterTrain Setup & Execution Instructions

Step-by-step guide to install, configure, run, and use **InterTrain** locally on Windows, macOS, or Linux.

---

## 1. Prerequisites

| Tool | Recommended Version | Notes |
| :--- | :--- | :--- |
| **Node.js & npm** | `v18.x` or `v20.x`+ (LTS) | Required for Frontend dev server & Vite build |
| **Python** | `3.10` or higher | Required for FastAPI Backend |
| **Git** | `2.x`+ | Repository management |
| **Modern Browser** | Chrome / Edge (recommended) | Needed for MediaPipe WASM, Webcam, Microphone & `setSinkId` audio routing |

---

## 2. API Keys Setup

InterTrain uses OpenRouter for AI prompts and Deepgram for voice STT/TTS (Wandbox public execution works out of the box):

### 2.1 OpenRouter API Key
1. Visit [openrouter.ai](https://openrouter.ai/) and sign in.
2. Open **Keys** -> **Create Key** (`sk-or-v1-...`).

### 2.2 Deepgram API Key
1. Visit [console.deepgram.com](https://console.deepgram.com/) and create/open a project.
2. Create an API key for streaming Speech-to-Text (`nova-3`) and Text-to-Speech (`aura-2`).

---

## 3. Installation & Startup

### Step 1: Clone the Repository
```bash
git clone https://github.com/DreamingVaishu/InterTrain.git
cd InterTrain
```

### Step 2: Backend (`Backend/`)
1. Open a terminal in `Backend`:
   ```bash
   cd Backend
   ```
2. Create and activate a virtual environment:
   - **Windows (PowerShell):**
     ```powershell
     python -m venv venv
     .\venv\Scripts\activate
     ```
     *(If execution policy blocks activation: `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`)*
   - **macOS / Linux:**
     ```bash
     python3 -m venv venv
     source venv/bin/activate
     ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Configure `.env` (copy from `.env.example`):
   ```env
   OPENROUTER_API_KEY=sk-or-v1-your-actual-key-here
   OPENROUTER_MODEL=openai/gpt-oss-120b
   DEEPGRAM_API_KEY=your-actual-deepgram-key-here
   WANDBOX_URL=https://wandbox.org/api
   ```
5. Start FastAPI:
   ```bash
   uvicorn main:app --host 127.0.0.1 --port 8000 --reload
   ```
   Verify at `http://127.0.0.1:8000/health` -> `{"status": "ok", "multi_agent": true}`.

### Step 3: Frontend (`Frontend/`)
1. Open a second terminal in `Frontend`:
   ```bash
   cd Frontend
   npm install
   npm run dev
   ```
   Vite starts on **`http://localhost:3000`**.

---

## 4. Platform Walkthrough

### 1. Sign In or Instant Developer Access
- Open **`http://localhost:3000`**.
- Sign in / sign up with email & password, use Google/GitHub mock buttons, or click **Instant Access** under **Developer Mode**.

### 2. Select an Interview Track
- On **Home**, click **Join Interview** in the Quick-Launch card or pick a domain card.
- In **Practice**, filter by category (`DevOps`, `Data Manager`, `Backend`, `UI/UX`, `DSA`, `System Design`) and launch any set.

### 3. Hardware & MediaPipe Vision Check (`InterviewSetupView`)
- Grant browser permissions for **Camera** and **Microphone**.
- Verify:
  - Green 478-point MediaPipe wireframe overlay and live confidence metrics bar.
  - Real-time **Quick Checklist** (face visible, balanced lighting, devices active).
  - Live microphone volume bars and speaker test tone (**Test Speaker Audio**).
- Click **Join Interview Room**.

### 4. Live Multimodal Interview (`LivePracticeView`)
- **Animated AI Agent Video Stage:** Moderator, Technical Interviewer, and Observer panels play state-synced muted MP4 animations (`idle`, one-shot `speaking`, `processing`, and continuous `observing` until completion) across both the 2×2 Conference view and the Coding Workspace sidebar.
- **Rounds 1–4 (Adaptive Q&A):** Listen to spoken prompts, speak your answers aloud (or type in the text bar under **Live Transcription**), and watch **WPM**, **fillers**, **pauses**, and **Fluency %** update live.
- **Speaker Spotlight:** Active speakers expand onto the main stage automatically while keeping the remaining panel tiles visible.
- **Round 5 (Scratch Code Editor):** Writes into an empty locally bundled Monaco workspace:
  - Review stdin/stdout expectations under **Sample Input / Output**.
  - Test custom inputs anytime with **Run Code** (`python`, `javascript`, `typescript`, `java`, `cpp`), run formal Round 5 test suites (or pre-Round-5 scratch checks) with **Submit**, then explain your solution aloud or via text to generate the final review.
  - Timer, Mic toggle, Camera toggle, Language picker, and **End** remain accessible right in the editor bar.

### 5. Review, Rename & Analytics
- **Attempt Review (`AttemptReviewView`):** Shows Overall Score, Technical Precision, Confidence, Answer Structure, Coding Evaluation verdict/complexity, **Observable Speech & Behavioural Indicators**, per-question responses, and session-tailored recommendations.
- **History & Sidebar:** All completed & backend disk sessions get descriptive auto-generated topic names, local timestamps (`Today, HH:MM AM/PM`, exact dates), elapsed duration, and inline renaming (`Pencil` button or double-click).
- **Help Center (`Help & Guides`):** Click your profile pill at bottom-left -> **Help & Guides** for searchable walkthroughs and FAQs.

---

## 5. Troubleshooting

- **Camera/Mic Denied:** Click site settings in the browser address bar and allow Camera + Microphone for `localhost:3000`, then reload.
- **No AI Voice Audio / Autoplay Blocked:** Click **Replay AI question** or **Continue with Microphone (Skip Audio)** to keep going with voice/typed answers.
- **WebSocket / API Connection Error:** Confirm FastAPI is running on port `8000` (`http://127.0.0.1:8000/health`).
- **MediaPipe Mesh Not Loading Offline:** Local WASM files ship inside `Frontend/public/mediapipe/wasm/`, while `.task` landmark models require initial network download from Google MediaPipe storage.
- **Port Already in Use (3000 or 8000):**
  - Windows: `Get-NetTCPConnection -State Listen | Where-Object {$_.LocalPort -in 3000, 8000}`
  - Linux/macOS: `lsof -i :3000` or `lsof -i :8000`

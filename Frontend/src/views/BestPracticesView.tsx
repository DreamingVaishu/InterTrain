import { useState, useMemo } from 'react';
import {
  HelpCircle,
  Search,
  CheckCircle2,
  Mic,
  Video,
  Code2,
  Activity,
  Compass,
  BookOpen,
  ArrowRight,
  ChevronDown,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { RobotAssistant } from '../components/RobotAssistant';

type GuideCategory = 'all' | 'platform' | 'camera-voice' | 'coding' | 'strategy';

interface GuideCard {
  id: string;
  category: Exclude<GuideCategory, 'all'>;
  badge: string;
  title: string;
  summary: string;
  points: string[];
  icon: typeof BookOpen;
}

interface FaqItem {
  id: string;
  category: Exclude<GuideCategory, 'all'>;
  question: string;
  answer: string;
}

const GUIDE_CARDS: GuideCard[] = [
  {
    id: 'platform-walkthrough',
    category: 'platform',
    badge: 'Platform Guide',
    title: 'How the 5-Round Adaptive Flow Works',
    summary: 'Every live mock interview scales depth naturally from warm-up to hands-on coding.',
    icon: Compass,
    points: [
      'Round 1 opens with a foundational intro tailored to your selected domain.',
      'Rounds 2 to 4 adaptively probe architecture, edge cases, and trade-offs from your previous answer.',
      'Round 5 switches cleanly into the live Monaco code editor with execution test cases.',
      'After submitting code, explain your logic aloud or in text to complete the full diagnostic report.',
    ],
  },
  {
    id: 'vision-checklist',
    category: 'camera-voice',
    badge: 'Camera & Vision',
    title: 'MediaPipe Vision & Confidence Telemetry',
    summary: 'Real-time landmark tracking evaluates observable engagement indicators—never diagnoses emotion.',
    icon: Video,
    points: [
      'Pre-interview Device Check scans webcam face framing and lighting luminance before you join.',
      'In the live room, the green 478-point wireframe measures eye-lens contact, head focus, and posture stability.',
      'Good front-facing lighting keeps MediaPipe confidence and focus metrics consistent.',
      'Averages and analyzed frame counts are saved in your post-session diagnostic scorecard.',
    ],
  },
  {
    id: 'voice-fluency',
    category: 'camera-voice',
    badge: 'Voice & Speech',
    title: 'Speech Recognition, Pace & Typed Fallback',
    summary: 'Streaming Nova-3 Speech-to-Text captures answers and tracks pace, filler words, and pauses live.',
    icon: Mic,
    points: [
      'Use headphones or a headset mic so Deepgram Aura AI voice output does not bleed into your microphone.',
      'Live telemetry displays your current WPM, filler-word count, pauses (>=1.2s), and fluency score.',
      'Pause cleanly for ~1.5 seconds after finishing a thought to submit your spoken answer automatically.',
      'If mic permission is unavailable or disabled, use the typed-answer bar right below Live Transcription.',
    ],
  },
  {
    id: 'coding-sandbox',
    category: 'coding',
    badge: 'Coding & Review',
    title: 'Mastering the Scratch Code Editor',
    summary: 'Write production solutions yourself with no pre-filled code spoilers and test against real stdin/stdout.',
    icon: Code2,
    points: [
      'Read stdin and expected stdout formatting in the Sample Input / Output panel before coding.',
      'Test custom inputs using Run Code, then submit your final implementation via Submit.',
      'Test results, runtime metrics, and complexity feedback appear directly inside the Test Cases tab.',
      'Keep your mic or typed explanation concise—focus on time/space complexity and edge-case handling.',
    ],
  },
  {
    id: 'star-strategy',
    category: 'strategy',
    badge: 'Interview Strategy',
    title: 'The STAR Framework for Structured Answers',
    summary: 'Deliver crisp behavioral and technical explanations without drifting or rambling.',
    icon: Sparkles,
    points: [
      'Situation: Set context in 1–2 sentences (scale, stack, constraints).',
      'Task: Define your direct responsibility clearly.',
      'Action: Dedicate ~70% of your answer to concrete design decisions and trade-offs.',
      'Result: Close with verifiable outcomes such as latency reduction, uptime, or throughput gains.',
    ],
  },
  {
    id: 'system-design-blueprint',
    category: 'strategy',
    badge: 'Architecture Strategy',
    title: 'System Design & Scalability Checklist',
    summary: 'Cover capacity, APIs, consistency, and failure modes systematically in Round 4 probes.',
    icon: Activity,
    points: [
      'Clarify read/write ratios, expected QPS, and availability goals before proposing components.',
      'Sketch data contracts and storage schemas prior to adding caches or async queues.',
      'Address bottlenecks proactively: connection pooling, idempotency keys, and circuit breakers.',
      'Explain failure recovery and monitoring signals instead of stopping at the happy path.',
    ],
  },
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-camera',
    category: 'camera-voice',
    question: 'Why does Quick Checklist say face not detected or lighting too dark?',
    answer:
      'Ensure your face is centered in the camera frame with balanced front lighting (avoid strong bright windows behind you). MediaPipe FaceLandmarker computes real face luminance and bounding-box landmarks directly on your webcam frames.',
  },
  {
    id: 'faq-mic',
    category: 'camera-voice',
    question: 'Can I still complete an interview if my microphone is blocked or muted?',
    answer:
      'Yes. Below the Live Transcription box in the right panel, there is a direct text-input bar where you can type and send any answer or Round 5 explanation at any time.',
  },
  {
    id: 'faq-code',
    category: 'coding',
    question: 'Why is the code editor completely blank when Round 5 opens?',
    answer:
      'InterTrain intentionally leaves the editor blank so you practice writing solutions from scratch like real screening interviews. Check Sample Input / Output in the right panel to confirm exact stdin and stdout expectations.',
  },
  {
    id: 'faq-history',
    category: 'platform',
    question: 'Can I rename past sessions in Interview History or the Sidebar?',
    answer:
      'Yes. New interviews auto-generate descriptive topic names when they conclude. You can rename any item by clicking the pencil icon or double-clicking the title in the Sidebar, History view, or Review header.',
  },
  {
    id: 'faq-indicators',
    category: 'platform',
    question: 'How should I interpret Speech Fluency and Observed Confidence metrics?',
    answer:
      'All speech metrics (WPM, filler frequency, pauses) and vision scores (eye contact, focus, posture stability) are strictly observable telemetry indicators meant to guide delivery practice—not psychological or emotional diagnoses.',
  },
];

export function BestPracticesView({ onStartPractice }: { onStartPractice: () => void }) {
  const [selectedCategory, setSelectedCategory] = useState<GuideCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string>('faq-camera');

  const categories: Array<{ id: GuideCategory; label: string }> = [
    { id: 'all', label: 'All Guides' },
    { id: 'platform', label: 'Platform Flow' },
    { id: 'camera-voice', label: 'Camera & Voice' },
    { id: 'coding', label: 'Coding Sandbox' },
    { id: 'strategy', label: 'Interview Strategy' },
  ];

  const filteredGuides = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GUIDE_CARDS.filter((card) => {
      if (selectedCategory !== 'all' && card.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        card.title.toLowerCase().includes(q) ||
        card.summary.toLowerCase().includes(q) ||
        card.badge.toLowerCase().includes(q) ||
        card.points.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [selectedCategory, searchQuery]);

  const filteredFaqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter((faq) => {
      if (selectedCategory !== 'all' && faq.category !== selectedCategory) return false;
      if (!q) return true;
      return faq.question.toLowerCase().includes(q) || faq.answer.toLowerCase().includes(q);
    });
  }, [selectedCategory, searchQuery]);

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 pb-16">
      {/* Top Search Bar matching HistoryView / Dashboard */}
      <header className="sticky top-0 z-20 bg-[#F4F6F9]/90 backdrop-blur-md px-6 lg:px-10 py-4 flex items-center justify-between gap-4 border-b border-slate-200/80">
        <div className="relative flex-1 max-w-2xl">
          <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search InterTrain help topics, setup tips, STAR strategy, or coding FAQs..."
            className="w-full bg-white text-slate-800 placeholder-slate-400 text-sm pl-11 pr-4 py-2.5 rounded-2xl border border-slate-200/90 shadow-xs focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 transition-all"
          />
        </div>

        <button
          type="button"
          onClick={onStartPractice}
          className="px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-blue-500/20 transition-all cursor-pointer shrink-0"
        >
          <span>Start Practice</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </header>

      <main className="px-6 lg:px-10 py-8 lg:py-10 space-y-8 max-w-7xl mx-auto">
        {/* 1. Hero Banner matching InterTrain Theme */}
        <div className="relative bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden p-6 md:p-8 lg:p-10">
          <div className="absolute inset-0 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:24px_24px] opacity-40 pointer-events-none" />

          <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-8">
            <div className="max-w-2xl text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100 text-xs font-bold mb-3">
                <HelpCircle className="w-3.5 h-3.5" />
                <span>InterTrain Help &amp; Best Practices</span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
                Help Center &amp; Interview Guides
              </h1>
              <p className="text-slate-600 text-sm sm:text-base mt-3 leading-relaxed">
                Everything you need to run smooth mock interviews: camera and microphone readiness checks, live speech fluency telemetry, scratch coding workflows, and proven answer frameworks.
              </p>

              {/* Category Filter Pills */}
              <div className="flex flex-wrap items-center gap-2 mt-6">
                {categories.map((cat) => {
                  const isActive = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25'
                          : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700 border border-slate-200/60'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="shrink-0 flex flex-col items-center">
              <RobotAssistant size={185} withLaptop={true} />
            </div>
          </div>
        </div>

        {/* 2. Quick 4-Step Workflow Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              step: '01',
              title: 'Hardware Check',
              desc: 'Allow webcam & mic access, verify lighting & green MediaPipe mesh.',
            },
            {
              step: '02',
              title: 'Rounds 1–4 Voice',
              desc: 'Answer adaptive prompts aloud or via typed fallback while AI spotlights speaker.',
            },
            {
              step: '03',
              title: 'Round 5 Live Code',
              desc: 'Write code from scratch, test custom stdin, and click Submit for Wandbox verification.',
            },
            {
              step: '04',
              title: 'Diagnostic Report',
              desc: 'Review scores, complexity review, speech fluency, vision telemetry, and history.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-2"
            >
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-100 text-[11px] font-black">
                STEP {item.step}
              </span>
              <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
              <p className="text-xs text-slate-500 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>

        {/* 3. Main Guides Grid */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-600" />
              <span>Guides &amp; Strategies</span>
            </h2>
            <span className="text-xs text-slate-500 font-semibold">
              {filteredGuides.length} guide{filteredGuides.length === 1 ? '' : 's'} shown
            </span>
          </div>

          {filteredGuides.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredGuides.map((guide) => {
                const GuideIcon = guide.icon;
                return (
                  <div
                    key={guide.id}
                    className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs hover:border-blue-300 transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-100 uppercase tracking-wider">
                          {guide.badge}
                        </span>
                        <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center border border-slate-200/70">
                          <GuideIcon className="w-4 h-4" />
                        </div>
                      </div>

                      <h3 className="text-lg font-bold text-slate-900 mt-4 leading-snug">
                        {guide.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                        {guide.summary}
                      </p>

                      <div className="space-y-2.5 mt-5 pt-4 border-t border-slate-100">
                        {guide.points.map((pt, pIdx) => (
                          <div key={pIdx} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{pt}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={onStartPractice}
                        className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-blue-600 text-slate-800 hover:text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <span>Practice with this workflow</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center space-y-2">
              <p className="text-sm font-bold text-slate-800">No matching guides found</p>
              <p className="text-xs text-slate-500">
                Try clearing the search query or switching back to All Guides.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold mt-2 cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>

        {/* 4. FAQ Accordion + Quick Troubleshooting Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Interactive FAQ */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 sm:p-7 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                <HelpCircle className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Frequently Asked Questions</h2>
                <p className="text-xs text-slate-500">Quick answers to common setup and evaluation questions</p>
              </div>
            </div>

            <div className="space-y-2.5">
              {filteredFaqs.map((faq) => {
                const isOpen = openFaqId === faq.id;
                return (
                  <div
                    key={faq.id}
                    className="rounded-2xl border border-slate-200/90 overflow-hidden bg-slate-50/50"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? '' : faq.id)}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white transition-colors"
                    >
                      <span className="text-xs sm:text-sm font-bold text-slate-900">
                        {faq.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180 text-blue-600' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4 pt-1 text-xs text-slate-600 leading-relaxed bg-white border-t border-slate-100">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Dark Navy Quick Reference & Privacy Card matching HomeView Quote Card */}
          <div className="lg:col-span-5 bg-gradient-to-br from-slate-900 to-[#0F172A] text-white rounded-3xl border border-slate-800 p-6 sm:p-7 space-y-5 shadow-xs relative overflow-hidden">
            <div className="absolute top-0 right-0 w-36 h-36 bg-blue-500/15 rounded-full blur-2xl pointer-events-none" />

            <div className="relative z-10 flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center border border-blue-500/30">
                <Wrench className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Troubleshooting &amp; Controls</h3>
                <p className="text-xs text-slate-400">Handy checks before every mock interview</p>
              </div>
            </div>

            <ul className="relative z-10 space-y-3 text-xs text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">No audio autoplay?</strong> Click{' '}
                  <em>Replay AI question</em> once or select <em>Continue with Microphone</em>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Speech or vision blocked?</strong> Check browser site permissions for localhost and use the typed-answer bar as backup.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Backend offline error?</strong> Confirm FastAPI is running on port <code className="text-blue-300">8000</code> and Frontend on port <code className="text-blue-300">3000</code>.
                </span>
              </li>
            </ul>

            <div className="relative z-10 pt-4 border-t border-slate-800/90 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400">Ready when you are</span>
              <button
                type="button"
                onClick={onStartPractice}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>Choose Track</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

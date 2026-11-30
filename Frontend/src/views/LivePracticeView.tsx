import { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  ArrowLeft,
  Clock,
  Code2,
  CheckCircle2,
  Play,
  Terminal,
  Volume2,
  Maximize2,
  ChevronDown,
  Send,
} from 'lucide-react';
import { PracticeTrack, QuestionResponse, SpeechAnalytics, VisionAnalytics } from '../types';
import { startLiveInterview, submitLiveAnswer, skipLiveQuestion, completeLiveInterview, type InterviewEvaluation } from '../services/liveInterview';
import { runCode as apiRunCode, submitCode as apiSubmitCode, type CodeTestResult, type CodingProblem, type EvaluateCodeResult } from '../services/codeExecution';
import { MonacoEditor } from '../components/MonacoEditor';
import { useVisionSystem } from '../hooks/useVisionSystem';
import { FaceTrackingOverlay } from '../components/vision/FaceTrackingOverlay';
import { ConfidenceAnalysisBar } from '../components/vision/ConfidenceAnalysisBar';
import { loadPreferences } from '../components/SettingsModal';
import {
  WordTiming,
  SpeechSegmentTelemetry,
  computeSegmentSpeechStats,
  aggregateSessionSpeechAnalytics,
} from '../utils/speechAnalytics';
import { formatElapsedDuration } from '../utils/historyTime';
import { AgentAvatarVideo } from '../components/avatar/AgentAvatarVideo';
import { useAgentVideoManager, getSpeechAgentForRound } from '../hooks/useAgentVideoManager';

interface LivePracticeViewProps {
  track: PracticeTrack;
  sessionId?: string;
  initialCameraOn?: boolean;
  initialMicMuted?: boolean;
  initialVideoDeviceId?: string;
  initialAudioInputId?: string;
  initialAudioOutputId?: string;
  userName?: string;
  onEndSession: (completedSession: {
    track: PracticeTrack;
    duration: string;
    questions: QuestionResponse[];
    code: string;
    language: string;
    sessionId?: string;
    evaluation?: InterviewEvaluation;
    codeProblem?: InterviewEvaluation['coding_problem'];
    codeReview?: InterviewEvaluation['code_review'];
    visionSummary?: VisionAnalytics;
    speechSummary?: SpeechAnalytics;
  }) => void;
  onExit: () => void;
}

export function LivePracticeView({
  track,
  sessionId,
  initialCameraOn = true,
  initialMicMuted = false,
  initialVideoDeviceId = '',
  initialAudioInputId = '',
  initialAudioOutputId = '',
  userName = 'Candidate',
  onEndSession,
  onExit,
}: LivePracticeViewProps) {
  // Layout mode: 'video' (automatic speaker conference) or 'code' (VS Code IDE workspace)
  const [layoutMode, setLayoutMode] = useState<'video' | 'code'>('video');

  // Media States
  const [isMuted, setIsMuted] = useState(initialMicMuted);
  const [isVideoStopped, setIsVideoStopped] = useState(!initialCameraOn);

  // Custom Input and Console Tabs for Code Editor
  const [customInputEnabled, setCustomInputEnabled] = useState(false);
  const [customInputText, setCustomInputText] = useState('');
  const [consoleTab, setConsoleTab] = useState<'console' | 'testcases'>('console');
  // Track code evaluation & test results
  const [lastEvaluation, setLastEvaluation] = useState<(EvaluateCodeResult & { results?: CodeTestResult[] }) | null>(null);
  const [activeCodingProblem, setActiveCodingProblem] = useState<CodingProblem | null>(null);

  // Webcam stream state
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const [cameraAvailable, setCameraAvailable] = useState(false);
  const videoConferenceRef = useRef<HTMLVideoElement>(null);
  const videoConsoleRef = useRef<HTMLVideoElement>(null);
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);

  // Zoom & Discord Voice Activity Detection & Speaking States
  const [isCandidateSpeaking, setIsCandidateSpeaking] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micAnimFrameRef = useRef<number | null>(null);
  const speakingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [candidateSpotlightHold, setCandidateSpotlightHold] = useState(false);
  const candidateSpotlightTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Countdown Timer: 24:37 (1477 seconds)
  const [secondsRemaining, setSecondsRemaining] = useState(1477);
  const [isTimerRunning] = useState(() => loadPreferences().autoStartTimer);
  const timeUpTriggeredRef = useRef(false);

  // Automatic active speaker spotlight
  const [activeSpeaker, setActiveSpeaker] = useState<'moderator' | 'interviewer' | 'candidate' | 'observer'>('moderator');

  // Dialogue subtitles
  const [moderatorSubtitle, setModeratorSubtitle] = useState(
    "Welcome! Let's begin with your introduction."
  );
  const [interviewerSubtitle, setInterviewerSubtitle] = useState(
    'Ready for technical follow-up questions.'
  );

  // Live AI interview state
  const [liveQuestion, setLiveQuestion] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [codeSubmitted, setCodeSubmitted] = useState(false);
  const [isSkipping, setIsSkipping] = useState(false);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalTranscriptRef = useRef('');
  const interimTranscriptRef = useRef('');
  const manualMuteRef = useRef(initialMicMuted);
  const [interviewRound, setInterviewRound] = useState(0);
  const [interviewStatus, setInterviewStatus] = useState<'starting' | 'speaking' | 'listening' | 'processing' | 'completed' | 'error'>('starting');
  const [interviewError, setInterviewError] = useState('');
  const [aiAudioUrl, setAiAudioUrl] = useState('');
  const [completedQuestions, setCompletedQuestions] = useState<QuestionResponse[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sttSocketRef = useRef<WebSocket | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const sttStreamRef = useRef<MediaStream | null>(null);
  const answerBufferRef = useRef('');
  const interviewStartedRef = useRef(false);
  const sessionStartMsRef = useRef<number>(Date.now());
  const processingAnswerRef = useRef(false);
  const endingRef = useRef(false);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [ttsFallbackHint, setTtsFallbackHint] = useState(false);
  const roundWordsRef = useRef<WordTiming[]>([]);
  const speechStartTsRef = useRef<number>(0);
  const speechSegmentsRef = useRef<SpeechSegmentTelemetry[]>([]);
  const [liveSpeechStats, setLiveSpeechStats] = useState(() =>
    computeSegmentSpeechStats('', [], 0)
  );

  // Code editor state — starts completely empty so candidate writes the solution themselves
  const [selectedLanguage, setSelectedLanguage] = useState('python');
  const [codeContent, setCodeContent] = useState('');
  const [codeOutput, setCodeOutput] = useState<string>('');
  const [isExecuting, setIsExecuting] = useState(false);
  const [isCompletingSession, setIsCompletingSession] = useState(false);
  const reloadingAudioRef = useRef(false);

  const {
    interviewerState,
    moderatorState,
    observerState,
    isObserverActive,
    interviewerSpeechEventId,
    moderatorSpeechEventId,
    notifySpeechStart,
    notifySpeechEnd,
    handleSpeakingClipEnded,
  } = useAgentVideoManager({
    interviewStatus,
    interviewRound,
    isAiSpeaking,
    activeSpeaker,
    isExecuting,
    isSkipping,
    isCompletingSession,
    codeSubmitted,
    speechKey: `${interviewRound}:${aiAudioUrl}`,
  });

  // Real-time MediaPipe Face Mesh & Confidence Vision System
  const isLiveCameraActive = cameraAvailable && !isVideoStopped && Boolean(mediaStream);
  const vision = useVisionSystem({
    videoRef: activeVideoRef,
    enabled: isLiveCameraActive,
  });

  // Video & audio devices state (seeded from InterviewSetupView choices)
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(initialVideoDeviceId);
  const [audioInputDevices, setAudioInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputDevices, setAudioOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioInputId, setSelectedAudioInputId] = useState(initialAudioInputId);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState(initialAudioOutputId);
  const [deviceMenuOpen, setDeviceMenuOpen] = useState(false);

  useEffect(() => {
    const audio = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (audio && selectedAudioOutputId && typeof audio.setSinkId === 'function') {
      void audio.setSinkId(selectedAudioOutputId).catch(() => {});
    }
  }, [selectedAudioOutputId, aiAudioUrl]);

  // Enumerate video devices
  const loadVideoDevices = async () => {
    try {
      if (navigator.mediaDevices?.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const vInputs = devices.filter((d) => d.kind === 'videoinput');
        const aInputs = devices.filter((d) => d.kind === 'audioinput');
        const aOutputs = devices.filter((d) => d.kind === 'audiooutput');
        setVideoDevices(vInputs);
        setAudioInputDevices(aInputs);
        setAudioOutputDevices(aOutputs);
        if (aInputs.length && !selectedAudioInputId) setSelectedAudioInputId(aInputs[0].deviceId);
        if (aOutputs.length && !selectedAudioOutputId) setSelectedAudioOutputId(aOutputs[0].deviceId);
        if (vInputs.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(vInputs[0].deviceId);
        }
      }
    } catch (e) {
      console.warn('Unable to enumerate devices:', e);
    }
  };

  // Request / Activate Webcam Stream
  const activateCamera = async (targetDeviceId?: string) => {
    try {
      if (mediaStreamRef.current || mediaStream) {
        (mediaStreamRef.current || mediaStream)?.getVideoTracks().forEach((track) => track.stop());
      }

      const deviceId = targetDeviceId || selectedDeviceId;
      const constraints: MediaStreamConstraints = {
        video: deviceId ? { deviceId: { exact: deviceId } } : true,
        audio: false,
      };

      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        mediaStreamRef.current = stream;
        setMediaStream(stream);
        setCameraAvailable(true);
        setIsVideoStopped(false);
        await loadVideoDevices();
      }
    } catch (err) {
      console.warn('Camera access unavailable or denied:', err);
      setCameraAvailable(false);
      setIsVideoStopped(true);
    }
  };

  const deactivateCamera = () => {
    if (mediaStreamRef.current || mediaStream) {
      (mediaStreamRef.current || mediaStream)?.getVideoTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
      setMediaStream(null);
    }
    setIsVideoStopped(true);
    setCameraAvailable(false);
  };

  // Mount-time camera activation & device check
  useEffect(() => {
    void loadVideoDevices();
    if (initialCameraOn) {
      void activateCamera();
    }
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Attach stream to video elements and keep activeVideoRef pointing at the visible <video>
  useEffect(() => {
    if (layoutMode === 'video' && videoConferenceRef.current && mediaStream && !isVideoStopped) {
      if (videoConferenceRef.current.srcObject !== mediaStream) {
        videoConferenceRef.current.srcObject = mediaStream;
      }
      activeVideoRef.current = videoConferenceRef.current;
    } else if (layoutMode === 'code' && videoConsoleRef.current && mediaStream && !isVideoStopped) {
      if (videoConsoleRef.current.srcObject !== mediaStream) {
        videoConsoleRef.current.srcObject = mediaStream;
      }
      activeVideoRef.current = videoConsoleRef.current;
    } else {
      activeVideoRef.current = null;
    }
  }, [mediaStream, isVideoStopped, layoutMode, activeSpeaker, cameraAvailable]);

  // Real-time Candidate Microphone Activity Detection (Web Audio API)
  useEffect(() => {
    if (isMuted) {
      setIsCandidateSpeaking(false);
      setCandidateSpotlightHold(false);
      if (candidateSpotlightTimerRef.current) clearTimeout(candidateSpotlightTimerRef.current);
      return;
    }

    let localAudioStream: MediaStream | null = null;
    let cancelled = false;

    const setupMicMonitor = async () => {
      try {
        const stream =
          sttStreamRef.current || (await navigator.mediaDevices.getUserMedia({ audio: true }));
        if (!sttStreamRef.current) {
          localAudioStream = stream;
        }
        if (cancelled) {
          if (localAudioStream) localAudioStream.getTracks().forEach((t) => t.stop());
          return;
        }

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.3;
        micAnalyserRef.current = analyser;

        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const checkVolume = () => {
          if (cancelled || !micAnalyserRef.current) return;
          micAnalyserRef.current.getByteFrequencyData(dataArray);

          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length;

          // Threshold for speech detection
          if (avg > 13) {
            setIsCandidateSpeaking(true);
            setActiveSpeaker('candidate');
            setCandidateSpotlightHold(true);
            if (speakingTimerRef.current) clearTimeout(speakingTimerRef.current);
            speakingTimerRef.current = setTimeout(() => {
              setIsCandidateSpeaking(false);
            }, 750);
            if (candidateSpotlightTimerRef.current) clearTimeout(candidateSpotlightTimerRef.current);
            candidateSpotlightTimerRef.current = setTimeout(() => {
              setCandidateSpotlightHold(false);
            }, 2500);
          }

          micAnimFrameRef.current = requestAnimationFrame(checkVolume);
        };

        checkVolume();
      } catch (e) {
        console.warn('Microphone volume monitor error:', e);
      }
    };

    void setupMicMonitor();

    return () => {
      cancelled = true;
      if (micAnimFrameRef.current) cancelAnimationFrame(micAnimFrameRef.current);
      if (speakingTimerRef.current) clearTimeout(speakingTimerRef.current);
      if (candidateSpotlightTimerRef.current) clearTimeout(candidateSpotlightTimerRef.current);
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        void audioContextRef.current.close().catch(() => {});
      }
      if (localAudioStream) {
        localAudioStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [isMuted, interviewStatus]);

  // Countdown Interval
  useEffect(() => {
    if (!isTimerRunning || interviewStatus === 'completed') return;
    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isTimerRunning, interviewStatus]);

  useEffect(() => {
    if (
      secondsRemaining === 0 &&
      !timeUpTriggeredRef.current &&
      interviewStatus !== 'completed'
    ) {
      timeUpTriggeredRef.current = true;
      void handleEndSession();
    }
  }, [secondsRemaining, interviewStatus]);

  // Format MM:SS
  const formatTime = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  // Toggle Mute
  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    manualMuteRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (nextMuted) {
      stopSTT();
    } else if (interviewStatus === 'listening') {
      void startListening();
    }
  };

  // Toggle Video
  const handleToggleVideo = () => {
    if (isVideoStopped || !cameraAvailable) {
      activateCamera();
    } else {
      deactivateCamera();
    }
  };

  const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

  const stopSTT = () => {
    if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    recorderRef.current = null;
    if (sttStreamRef.current) {
      sttStreamRef.current.getTracks().forEach((track) => track.stop());
      sttStreamRef.current = null;
    }
    if (sttSocketRef.current) {
      try { sttSocketRef.current.send(JSON.stringify({ type: 'stop' })); } catch {}
      sttSocketRef.current.close();
      sttSocketRef.current = null;
    }
  };

  const startListening = async () => {
    if (!sessionId || manualMuteRef.current || interviewStatus === 'completed' || processingAnswerRef.current) return;
    try {
      stopSTT();
      setIsMuted(false);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedAudioInputId ? { deviceId: { exact: selectedAudioInputId } } : true,
      });
      sttStreamRef.current = stream;
      const wsProtocol = API_BASE.startsWith('https') ? 'wss' : 'ws';
      const wsHost = API_BASE.replace(/^https?:\/\//, '');
      const socket = new WebSocket(`${wsProtocol}://${wsHost}/ws/live-interview/${sessionId}`);
      sttSocketRef.current = socket;
      answerBufferRef.current = '';
      finalTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      roundWordsRef.current = [];
      speechStartTsRef.current = 0;
      setLiveSpeechStats(computeSegmentSpeechStats('', [], 0));
      setLiveTranscript('');

      socket.onopen = () => {
        setInterviewStatus('listening');
        const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
        const mimeType = mimeCandidates.find((type) => MediaRecorder.isTypeSupported(type));
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        recorderRef.current = recorder;
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0 && socket.readyState === WebSocket.OPEN) {
            event.data.arrayBuffer().then((buffer) => socket.send(buffer));
          }
        };
        recorder.start(250);
      };

      socket.onmessage = (event) => {
        let data: any;
        try { data = JSON.parse(event.data); } catch { return; }
        if (data.type === 'transcript' || data.type === 'transcript_partial' || data.type === 'transcript_final' || data.type === 'utterance_end' || data.type === 'UtteranceEnd') {
          const text = String(data.transcript || '').trim();
          if (text) {
            if (!speechStartTsRef.current) {
              speechStartTsRef.current = Date.now();
            }
            if (data.is_final || data.type === 'transcript_final') {
              // Deepgram final results are discrete segments. Add each segment once;
              // interim results are displayed separately and never appended twice.
              const current = finalTranscriptRef.current;
              if (!current.endsWith(text)) finalTranscriptRef.current = `${current} ${text}`.trim();
              if (Array.isArray(data.words)) {
                const parsedWords: WordTiming[] = data.words
                  .filter((w: any) => w && typeof w.word === 'string')
                  .map((w: any) => ({
                    word: w.word,
                    start: Number(w.start) || 0,
                    end: Number(w.end) || 0,
                  }));
                roundWordsRef.current = [...roundWordsRef.current, ...parsedWords];
              }
              interimTranscriptRef.current = '';
            } else {
              interimTranscriptRef.current = text;
            }
            answerBufferRef.current = [finalTranscriptRef.current, interimTranscriptRef.current].filter(Boolean).join(' ').trim();
            setLiveTranscript(answerBufferRef.current);
            const elapsedSec = speechStartTsRef.current
              ? Math.max(0.5, (Date.now() - speechStartTsRef.current) / 1000)
              : 0;
            setLiveSpeechStats(
              computeSegmentSpeechStats(answerBufferRef.current, roundWordsRef.current, elapsedSec)
            );
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            // Deepgram speech_final is the best endpoint signal; endpointing also
            // catches pauses when speech_final is delayed or omitted.
            silenceTimerRef.current = setTimeout(() => {
              const answer = (finalTranscriptRef.current || answerBufferRef.current).trim();
              if (answer && !processingAnswerRef.current) void finalizeSpokenAnswer(answer);
            }, data.speech_final ? 1200 : 3200);
          } else if ((data.speech_final || data.type === 'utterance_end' || data.type === 'UtteranceEnd') && answerBufferRef.current.trim()) {
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = setTimeout(() => {
              const answer = (finalTranscriptRef.current || answerBufferRef.current).trim();
              if (answer && !processingAnswerRef.current) void finalizeSpokenAnswer(answer);
            }, 800);
          }
        } else if (data.type === 'error') {
          setInterviewError(data.message || 'Deepgram STT error.');
          setInterviewStatus('error');
          setIsMuted(true);
          stopSTT();
        }
      };
      socket.onerror = () => {
        setInterviewError('Unable to connect to Deepgram STT.');
        setInterviewStatus('error');
        stopSTT();
      };
    } catch (error) {
      console.error(error);
      setInterviewError('Microphone permission is required for the interview.');
      setInterviewStatus('error');
    }
  };

  const recordCurrentSpeechSegment = (transcriptText: string) => {
    const cleaned = transcriptText.trim();
    if (!cleaned) return;
    const elapsedSec = speechStartTsRef.current
      ? Math.max(1, (Date.now() - speechStartTsRef.current) / 1000)
      : undefined;
    speechSegmentsRef.current.push({
      transcript: cleaned,
      words: [...roundWordsRef.current],
      durationSec: elapsedSec,
    });
    roundWordsRef.current = [];
    speechStartTsRef.current = 0;
    setLiveSpeechStats(computeSegmentSpeechStats('', [], 0));
  };

  const finalizeSpokenAnswer = async (text: string) => {
    if (!sessionId || processingAnswerRef.current || endingRef.current || !text.trim()) return;
    processingAnswerRef.current = true;
    if (audioRef.current) audioRef.current.pause();
    setIsAiSpeaking(false);
    notifySpeechEnd();
    setTtsFallbackHint(false);
    recordCurrentSpeechSegment(text);
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    setInterviewStatus('processing');
    setActiveSpeaker('observer');
    setIsMuted(true);
    stopSTT();
    try {
      const result = await submitLiveAnswer(sessionId, text.trim());
      if (interviewRound === 5 && codeSubmitted) {
        if (endingRef.current) return;
        endingRef.current = true;
        setIsCompletingSession(true);
        const visionSummary = vision.getSummary();
        const speechSummary = aggregateSessionSpeechAnalytics(speechSegmentsRef.current);
        const evaluation = await completeLiveInterview(sessionId, {
          vision_analytics: visionSummary,
          speech_analytics: speechSummary,
        });
        setLastEvaluation({
          verdict: evaluation.overall_score >= 70 ? 'Accepted' : evaluation.overall_score >= 45 ? 'Needs Improvement' : 'Rejected',
          score: evaluation.overall_score,
          summary: evaluation.summary,
          strengths: evaluation.strengths || [],
          improvements: evaluation.improvements || [],
          time_complexity: 'See code review',
          space_complexity: 'See code review',
        });
        setIsCompletingSession(false);
        setInterviewStatus('completed');
        setInterviewerSubtitle('Interview completed. Your full review is ready.');
        const elapsedSecs =
          typeof evaluation.duration_seconds === 'number'
            ? evaluation.duration_seconds
            : Math.max(1, Math.round((Date.now() - sessionStartMsRef.current) / 1000));
        onEndSession({
          track,
          duration: formatElapsedDuration(elapsedSecs),
          questions: [...completedQuestions, { id: `${sessionId}-5-code`, question: liveQuestion, response: `Submitted ${selectedLanguage} code for review. See the code review section for execution results.` }, { id: `${sessionId}-5-explanation`, question: 'Explain your submitted code and approach', response: text.trim() }],
          code: codeContent,
          language: selectedLanguage,
          sessionId,
          evaluation,
          codeProblem: evaluation.coding_problem,
          codeReview: evaluation.code_review,
          visionSummary,
          speechSummary,
        });
        return;
      }
      if (result.explanation_saved) {
        setLiveTranscript('');
        answerBufferRef.current = '';
        finalTranscriptRef.current = '';
        interimTranscriptRef.current = '';
        setInterviewerSubtitle('Please write and submit your solution in the code editor, then explain your approach.');
        setInterviewStatus('listening');
        return;
      }
      const newQA: QuestionResponse = { id: `${sessionId}-${interviewRound}`, question: liveQuestion, response: text.trim() };
      const allQuestions = [...completedQuestions, newQA];
      setCompletedQuestions(allQuestions);
      setInterviewRound(result.round);
      setLiveQuestion(result.question || '');
      if (result.round <= 1) {
        setModeratorSubtitle(result.question || '');
      } else {
        setInterviewerSubtitle(result.question || '');
      }
      setLiveTranscript('');
      answerBufferRef.current = '';
      finalTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      if (result.round_type === 'coding' && result.coding_problem) {
        setLayoutMode('code');
        setActiveCodingProblem(result.coding_problem);
        setSelectedLanguage(result.coding_problem.language || 'python');
        setCodeContent('');
        setLiveQuestion(result.coding_problem.question);
        setModeratorSubtitle(result.coding_problem.question);
        setInterviewerSubtitle(result.coding_problem.question);
        if (result.audio_url) {
          setAiAudioUrl(`${API_BASE}${result.audio_url}`);
        } else {
          setAiAudioUrl('');
          setInterviewStatus('listening');
        }
      } else if (result.audio_url) {
        setAiAudioUrl(`${API_BASE}${result.audio_url}`);
      } else {
        setAiAudioUrl('');
        setInterviewStatus('listening');
      }
    } catch (error) {
      setIsCompletingSession(false);
      setInterviewError(error instanceof Error ? error.message : 'Unable to process your answer.');
      setInterviewStatus('error');
    } finally {
      processingAnswerRef.current = false;
    }
  };

  const handleSkipQuestion = async () => {
    if (!sessionId || isSkipping || processingAnswerRef.current || interviewRound >= 5) return;
    setIsSkipping(true);
    stopSTT();
    if (audioRef.current) audioRef.current.pause();
    setIsAiSpeaking(false);
    notifySpeechEnd();
    try {
      const result = await skipLiveQuestion(sessionId);
      setCompletedQuestions((prev) => [...prev, { id: `${sessionId}-${interviewRound}-skip`, question: liveQuestion, response: '[Skipped]' }]);
      setInterviewRound(result.round);
      setLiveQuestion(result.question || '');
      if (result.round <= 1) {
        setModeratorSubtitle(result.question || '');
      } else {
        setInterviewerSubtitle(result.question || '');
      }
      if (result.round_type === 'coding' && result.coding_problem) {
        setLayoutMode('code');
        setActiveCodingProblem(result.coding_problem);
        setSelectedLanguage(result.coding_problem.language || 'python');
        setCodeContent('');
        setLiveQuestion(result.coding_problem.question);
        setModeratorSubtitle(result.coding_problem.question);
        setInterviewerSubtitle(result.coding_problem.question);
        if (result.audio_url) {
          setAiAudioUrl(`${API_BASE}${result.audio_url}`);
        } else {
          setAiAudioUrl('');
          setInterviewStatus('listening');
        }
      } else if (result.audio_url) {
        setAiAudioUrl(`${API_BASE}${result.audio_url}`);
      } else {
        setAiAudioUrl('');
        setInterviewStatus('listening');
      }
      setLiveTranscript('');
      answerBufferRef.current = '';
      finalTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      roundWordsRef.current = [];
      speechStartTsRef.current = 0;
      setLiveSpeechStats(computeSegmentSpeechStats('', [], 0));
    } catch (error) {
      setInterviewError(error instanceof Error ? error.message : 'Could not skip this question.');
    } finally { setIsSkipping(false); }
  };

  const playQuestionAudio = async (url: string, options?: { forceRestart?: boolean }) => {
    if (!audioRef.current || !url) return;
    // Never capture the interviewer through the candidate microphone.
    stopSTT();
    setIsMuted(true);
    setTtsFallbackHint(false);
    reloadingAudioRef.current = true;
    audioRef.current.src = url;
    audioRef.current.load();
    reloadingAudioRef.current = false;
    setInterviewStatus('speaking');
    const speaker = getSpeechAgentForRound(interviewRound, codeSubmitted);
    setActiveSpeaker(speaker);
    setIsAiSpeaking(true);
    notifySpeechStart(speaker, `${interviewRound}:${url}`, Boolean(options?.forceRestart));
    try {
      await audioRef.current.play();
      setInterviewError('');
    } catch (error) {
      console.warn('Browser blocked autoplay:', error);
      setInterviewError('Browser blocked AI audio. Click Replay AI question or continue with mic.');
      setIsAiSpeaking(false);
      setInterviewStatus('listening');
      notifySpeechEnd();
      setTtsFallbackHint(true);
    }
  };

  useEffect(() => {
    if (!sessionId || interviewStartedRef.current) return;
    interviewStartedRef.current = true;
    const start = async () => {
      try {
        setInterviewStatus('starting');
        const result = await startLiveInterview(sessionId, track.title);
        setInterviewRound(result.round);
        setLiveQuestion(result.question || '');
        if (result.round <= 1) {
          setModeratorSubtitle(result.question || '');
        } else {
          setInterviewerSubtitle(result.question || '');
        }
        const url = `${API_BASE}${result.audio_url || ''}`;
        setAiAudioUrl(url);
      } catch (error) {
        console.error(error);
        setInterviewError(error instanceof Error ? error.message : 'Unable to start the AI interview.');
        setInterviewStatus('error');
      }
    };
    void start();
    return () => {
      stopSTT();
      if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ''; }
    };
  }, [sessionId]);

  useEffect(() => {
    if (!aiAudioUrl || interviewStatus === 'completed') return;
    const prefs = loadPreferences();
    if (!prefs.enableVoiceSynth) {
      setIsAiSpeaking(false);
      setActiveSpeaker('candidate');
      if (!manualMuteRef.current) {
        setIsMuted(false);
        setInterviewStatus('listening');
        window.setTimeout(() => { void startListening(); }, 150);
      } else {
        setIsMuted(true);
        setInterviewStatus('listening');
      }
      return;
    }
    void playQuestionAudio(aiAudioUrl);
  }, [aiAudioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onPlay = () => {
      setIsAiSpeaking(true);
      const speaker = getSpeechAgentForRound(interviewRound, codeSubmitted);
      setActiveSpeaker(speaker);
      notifySpeechStart(speaker, `${interviewRound}:${aiAudioUrl}`);
    };
    const onPause = () => {
      if (reloadingAudioRef.current) return;
      setIsAiSpeaking(false);
      notifySpeechEnd();
    };
    const onEnded = () => {
      setIsAiSpeaking(false);
      notifySpeechEnd();
      if (interviewStatus === 'speaking') {
        setActiveSpeaker('candidate');
        if (!manualMuteRef.current) {
          setIsMuted(false);
          setInterviewStatus('listening');
          window.setTimeout(() => { void startListening(); }, 150);
        } else {
          setIsMuted(true);
          setInterviewStatus('listening');
        }
      }
    };
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, [interviewStatus, aiAudioUrl, interviewRound, codeSubmitted, notifySpeechStart, notifySpeechEnd]);

  // End Session (guarded against duplicate concurrent triggers)
  const handleEndSession = async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    setIsCompletingSession(true);
    stopSTT();
    if (audioRef.current) audioRef.current.pause();
    setIsAiSpeaking(false);
    notifySpeechEnd();
    const pendingTranscript = (finalTranscriptRef.current || answerBufferRef.current).trim();
    if (pendingTranscript) {
      recordCurrentSpeechSegment(pendingTranscript);
    }
    const visionSummary = vision.getSummary();
    const speechSummary = aggregateSessionSpeechAnalytics(speechSegmentsRef.current);
    let evaluation: InterviewEvaluation | undefined;
    if (sessionId) {
      try {
        evaluation = await completeLiveInterview(sessionId, {
          vision_analytics: visionSummary,
          speech_analytics: speechSummary,
        });
      } catch (error) {
        setInterviewError(`Could not generate the full review: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const elapsedSecs =
      typeof evaluation?.duration_seconds === 'number'
        ? evaluation.duration_seconds
        : Math.max(1, Math.round((Date.now() - sessionStartMsRef.current) / 1000));
    setIsCompletingSession(false);
    setInterviewStatus('completed');
    onEndSession({
      track,
      duration: formatElapsedDuration(elapsedSecs),
      questions: completedQuestions,
      code: codeContent,
      language: selectedLanguage,
      sessionId,
      evaluation,
      codeProblem: evaluation?.coding_problem,
      codeReview: evaluation?.code_review,
      visionSummary,
      speechSummary,
    });
  };

  // Run Code — real backend sandbox execution
  const handleRunCode = async () => {
    if (isExecuting) return;
    setConsoleTab('console');
    if (!codeContent.trim()) {
      setCodeOutput('> Please write your code in the editor before running.');
      return;
    }
    setIsExecuting(true);
    const customInput = customInputEnabled ? customInputText : '';
    setCodeOutput('Running in sandbox...');
    try {
      const result = await apiRunCode(codeContent, selectedLanguage, customInput);
      const exitIcon = result.exit_code === 0 ? '✓' : '✗';
      let output = '';
      if (result.stdout) output += result.stdout;
      if (result.stderr) output += (output ? '\n\nSTDERR:\n' : 'STDERR:\n') + result.stderr;
      if (!output && result.error) output = `${exitIcon} ${result.error}`;
      if (!output) output = exitIcon + ' (no output)';
      if (result.error === 'timeout' || result.error === 'Time Limit Exceeded') {
        output = '⏱ Execution timed out while running your code.';
      }
      setCodeOutput(
        output.trimEnd() +
        `\n\n[Exit: ${result.exit_code ?? '—'} | Runtime: ${result.runtime_ms}ms]`
      );
    } catch (err) {
      setCodeOutput('Error contacting execution sandbox: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsExecuting(false);
    }
  };

  // Submit Code — real AI code evaluation via backend (supports both Round 5 challenge and ad-hoc scratch check)
  const handleSubmitCode = async () => {
    if (isExecuting || !sessionId) return;
    if (!codeContent.trim()) {
      setConsoleTab('console');
      setCodeOutput('> Please write your solution in the editor before submitting.');
      return;
    }
    setIsExecuting(true);
    setConsoleTab('console');
    setCodeOutput('Running tests and Technical Interviewer review...');
    try {
      const submission = await apiSubmitCode(sessionId, codeContent, selectedLanguage);
      const review = submission.review;
      const evaluation: EvaluateCodeResult & { results?: CodeTestResult[] } = {
        verdict: review.verdict === 'Accepted' ? 'Accepted' : review.score >= 50 ? 'Needs Improvement' : 'Rejected',
        score: review.score,
        summary: review.summary,
        strengths: review.strengths || [],
        improvements: review.improvements || [],
        time_complexity: review.time_complexity || 'Not estimated',
        space_complexity: review.space_complexity || 'Not estimated',
        results: submission.results || [],
      };
      setLastEvaluation(evaluation);
      const passedCount = submission.results?.filter((r) => r.passed).length ?? review.tests_passed ?? 0;
      const totalCount = submission.results?.length ?? review.tests_total ?? 0;
      const verdictIcon = evaluation.verdict === 'Accepted' ? '✓' : evaluation.verdict === 'Rejected' ? '✗' : '△';
      const lines: string[] = [
        `${verdictIcon} ${submission.is_scratch ? 'Scratch Check Verdict' : 'Verdict'}: ${evaluation.verdict} (Score: ${evaluation.score}/100 | Tests Passed: ${passedCount}/${totalCount})`,
        ``,
        `${evaluation.summary}`,
        ``,
        `Time Complexity:  ${evaluation.time_complexity}`,
        `Space Complexity: ${evaluation.space_complexity}`,
      ];
      if (evaluation.strengths.length > 0) {
        lines.push('', 'Strengths:');
        evaluation.strengths.forEach((s) => lines.push('  ✓ ' + s));
      }
      if (evaluation.improvements.length > 0) {
        lines.push('', 'Suggestions:');
        evaluation.improvements.forEach((s) => lines.push('  → ' + s));
      }
      setCodeOutput(lines.join('\n'));
      setConsoleTab('testcases');

      if (!submission.is_scratch) {
        setCodeSubmitted(true);
        setLiveQuestion('Now explain your solution, why you chose this approach, and its time and space complexity.');
        setInterviewerSubtitle('Please explain your submitted code aloud.');
        setActiveSpeaker('candidate');
        setAiAudioUrl('');
        setInterviewStatus('listening');
        setLiveTranscript('');
        answerBufferRef.current = '';
        finalTranscriptRef.current = '';
        interimTranscriptRef.current = '';
        roundWordsRef.current = [];
        speechStartTsRef.current = 0;
        setLiveSpeechStats(computeSegmentSpeechStats('', [], 0));
        setLayoutMode('video');
        manualMuteRef.current = false;
        setIsMuted(false);
        window.setTimeout(() => void startListening(), 150);
      }
    } catch (err) {
      setConsoleTab('console');
      setCodeOutput('Error during AI evaluation: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsExecuting(false);
    }
  };

  const editorFilename =
    selectedLanguage === 'javascript'
      ? 'main.js'
      : selectedLanguage === 'typescript'
      ? 'main.ts'
      : selectedLanguage === 'java'
      ? 'Main.java'
      : selectedLanguage === 'cpp'
      ? 'main.cpp'
      : 'main.py';

  const isUserSpeaking = isCandidateSpeaking && !isMuted;
  const isModeratorSpeaking = isAiSpeaking && activeSpeaker === 'moderator';
  const isInterviewerSpeaking = isAiSpeaking && activeSpeaker === 'interviewer';

  // Null in normal/idle state -> renders classic 2x2 grid with all 4 panels visible.
  // Automatically spotlights whoever is actively speaking on left 2/3 stage while
  // keeping all other 3 AI/user camera panels stacked visibly on the right.
  const spotlightSpeaker: 'moderator' | 'interviewer' | 'candidate' | null =
    isModeratorSpeaking
      ? 'moderator'
      : isInterviewerSpeaking
      ? 'interviewer'
      : !isMuted && (isUserSpeaking || candidateSpotlightHold)
      ? 'candidate'
      : null;

  const panelOrder: Array<'moderator' | 'interviewer' | 'candidate' | 'observer'> = [
    'moderator',
    'interviewer',
    'candidate',
    'observer',
  ];
  const nonSpotlightPanels = spotlightSpeaker
    ? panelOrder.filter((p) => p !== spotlightSpeaker)
    : [];
  const sideStackSlots = [
    'col-start-3 row-start-1',
    'col-start-3 row-start-2',
    'col-start-3 row-start-3',
  ];
  const getGridTileClass = (panel: 'moderator' | 'interviewer' | 'candidate' | 'observer') => {
    if (!spotlightSpeaker) return '';
    if (panel === spotlightSpeaker) return 'col-span-2 row-span-3 col-start-1 row-start-1';
    return sideStackSlots[nonSpotlightPanels.indexOf(panel)] || '';
  };

  // Helper for Zoom & Discord style speaking aura and glowing halo
  const getSpeakingBorder = (isSpeaking: boolean, isSelected: boolean) => {
    if (isSpeaking) {
      return 'border-2 border-emerald-400 ring-4 ring-emerald-500/80 shadow-[0_0_28px_rgba(16,185,129,0.7)]';
    }
    if (isSelected) {
      return 'border-2 border-blue-500 ring-2 ring-blue-500/20';
    }
    return 'border-slate-200/90 hover:border-slate-300';
  };

  const renderSpeakingEqualizer = () => (
    <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-emerald-400 shadow-xs">
      <div className="flex items-end gap-[2px] h-3">
        <span className="w-1 h-2 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
        <span className="w-1 h-3.5 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
        <span className="w-1 h-2.5 bg-emerald-400 rounded-full animate-bounce" />
      </div>
      <span className="text-[10px] font-bold uppercase tracking-wider">Speaking</span>
    </div>
  );

  return (
    <>
      <audio ref={audioRef} preload="auto" className="hidden" />
      <div className="h-screen w-screen bg-[#F4F6F9] text-slate-900 flex flex-col overflow-hidden font-sans select-none">
        {/* Top Header - Matches InterTrain Dashboard & Practices Header */}
        <header className="h-14 px-6 lg:px-8 flex items-center justify-between shrink-0 border-b border-slate-200/90 bg-white z-10 shadow-2xs">
          {/* Left: Exit button & Session Details */}
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onExit}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200/80 text-xs font-semibold text-slate-700 hover:text-slate-900 transition-all cursor-pointer group"
              title="Exit interview and return to practices"
            >
              <ArrowLeft className="w-4 h-4 text-slate-500 group-hover:-translate-x-0.5 transition-transform" />
              <span>Exit Interview</span>
            </button>

            <div className="h-4 w-px bg-slate-200" />

            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-bold text-slate-900 tracking-tight leading-none">
                {track.title} Mock Interview
              </h2>
            </div>

            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold">
              Round {interviewRound || 1} of 5 · Adaptive
            </div>
          </div>

          <div className="flex items-center gap-2" aria-label={cameraAvailable && !isVideoStopped ? 'Camera on' : 'Camera off'}>
            {cameraAvailable && !isVideoStopped ? <Video className="w-4 h-4 text-emerald-600" /> : <VideoOff className="w-4 h-4 text-slate-400" />}
          </div>
        </header>

        {/* Main Stage (Edge-to-Edge, No Left Sidebar) */}
        <div className="flex-1 flex overflow-hidden min-h-0">
          {/* CENTER INTERVIEW STAGE */}
          <div className="flex-1 flex flex-col min-w-0 bg-[#F4F6F9] overflow-hidden">
            {/* ── MODE 1: MULTI-AGENT VIDEO CONFERENCE (2x2 NORMALLY, AUTO-SPOTLIGHT WHEN SPEAKING) ── */}
            {layoutMode === 'video' && (
              <div className="flex-1 p-4 flex flex-col justify-between overflow-hidden min-h-0 gap-2.5">
                <div
                  className={`flex-1 grid min-h-0 transition-all duration-300 ${
                    spotlightSpeaker
                      ? 'grid-cols-3 grid-rows-3 gap-3'
                      : 'grid-cols-2 grid-rows-2 gap-3.5'
                  }`}
                >
                  {/* 1. MODERATOR PANEL */}
                  <div
                    className={`relative rounded-2xl overflow-hidden bg-slate-900 border transition-all duration-300 shadow-xs min-h-0 ${getGridTileClass(
                      'moderator'
                    )} ${getSpeakingBorder(isModeratorSpeaking, spotlightSpeaker === 'moderator')}`}
                  >
                    {isModeratorSpeaking && (
                      <div className="absolute inset-0 rounded-2xl border-2 border-emerald-400 animate-ping opacity-30 pointer-events-none z-10" />
                    )}
                    <AgentAvatarVideo
                      agent="moderator"
                      state={moderatorState}
                      speechEventId={moderatorSpeechEventId}
                      onSpeakingComplete={() => handleSpeakingClipEnded('moderator')}
                      ariaLabel="Moderator Robot"
                    />

                    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-white/10 shadow-md z-20">
                      <div className="w-4 h-4 rounded-md bg-emerald-500/20 flex items-center justify-center text-emerald-400">
                        <Mic className="w-2.5 h-2.5" />
                      </div>
                      <span className="text-xs font-bold text-white leading-none">
                        Moderator
                      </span>
                    </div>

                    {isModeratorSpeaking && (
                      <div className="absolute top-2.5 right-2.5 z-20">
                        {renderSpeakingEqualizer()}
                      </div>
                    )}

                    {(spotlightSpeaker === null || spotlightSpeaker === 'moderator') && (
                      <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 max-w-[78%] px-3 py-1 rounded-xl bg-black/80 backdrop-blur-md border border-white/15 text-[11px] text-neutral-100 text-center shadow-xl leading-snug z-20 line-clamp-2">
                        {moderatorSubtitle}
                      </div>
                    )}
                  </div>

                  {/* 2. TECHNICAL INTERVIEWER PANEL */}
                  <div
                    className={`relative rounded-2xl overflow-hidden bg-slate-900 border transition-all duration-300 shadow-xs min-h-0 ${getGridTileClass(
                      'interviewer'
                    )} ${getSpeakingBorder(isInterviewerSpeaking, spotlightSpeaker === 'interviewer')}`}
                  >
                    {isInterviewerSpeaking && (
                      <div className="absolute inset-0 rounded-2xl border-2 border-emerald-400 animate-ping opacity-30 pointer-events-none z-10" />
                    )}
                    <AgentAvatarVideo
                      agent="interviewer"
                      state={interviewerState}
                      speechEventId={interviewerSpeechEventId}
                      onSpeakingComplete={() => handleSpeakingClipEnded('interviewer')}
                      ariaLabel="Technical Interviewer Robot"
                    />

                    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-white/10 shadow-md z-20">
                      <div className="w-4 h-4 rounded-md bg-neutral-800 flex items-center justify-center text-white">
                        <Mic className="w-2.5 h-2.5" />
                      </div>
                      <span className="text-xs font-bold text-white leading-none">
                        Technical Interviewer
                      </span>
                    </div>

                    {isInterviewerSpeaking && (
                      <div className="absolute top-2.5 right-2.5 z-20">
                        {renderSpeakingEqualizer()}
                      </div>
                    )}

                    {(spotlightSpeaker === null || spotlightSpeaker === 'interviewer') && (
                      <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 max-w-[78%] px-3 py-1 rounded-xl bg-black/80 backdrop-blur-md border border-white/15 text-[11px] text-neutral-100 text-center shadow-xl leading-snug z-20 line-clamp-2">
                        {interviewerSubtitle}
                      </div>
                    )}
                  </div>

                  {/* 3. CANDIDATE PANEL (PERSISTENT WEBCAM + MEDIAPIPE FACE MESH) */}
                  <div
                    className={`relative rounded-2xl overflow-hidden bg-slate-900 border transition-all duration-300 shadow-xs min-h-0 ${getGridTileClass(
                      'candidate'
                    )} ${getSpeakingBorder(isUserSpeaking, spotlightSpeaker === 'candidate')}`}
                  >
                    {isUserSpeaking && (
                      <div className="absolute inset-0 rounded-2xl border-2 border-emerald-400 animate-ping opacity-30 pointer-events-none z-10" />
                    )}

                    {isLiveCameraActive ? (
                      <>
                        <video
                          ref={(el) => {
                            videoConferenceRef.current = el;
                            if (el && mediaStream && el.srcObject !== mediaStream) {
                              el.srcObject = mediaStream;
                            }
                            if (layoutMode === 'video') activeVideoRef.current = el;
                          }}
                          autoPlay
                          playsInline
                          muted
                          className="w-full h-full object-cover -scale-x-100"
                        />
                        <FaceTrackingOverlay
                          faceResult={vision.faceResult}
                          poseResult={vision.poseResult}
                          videoEl={videoConferenceRef.current}
                          mirrored={true}
                          compact={spotlightSpeaker !== null && spotlightSpeaker !== 'candidate'}
                        />
                      </>
                    ) : (
                      <div className="w-full h-full bg-[#121620] flex flex-col items-center justify-center gap-2 p-4 text-center select-none">
                        <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white text-lg font-bold shadow-md">
                          {userName ? userName.charAt(0).toUpperCase() : 'U'}
                        </div>
                        <span className="text-xs font-semibold text-slate-200">
                          {isVideoStopped ? 'Camera is Turned Off' : 'Camera Standby'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void activateCamera()}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white text-xs font-bold shadow-md transition-all cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>Turn On Camera</span>
                        </button>
                      </div>
                    )}

                    {/* Candidate Identity Pill */}
                    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-white/10 shadow-md z-20">
                      <div
                        className={`w-4 h-4 rounded-md flex items-center justify-center ${
                          isMuted
                            ? 'bg-red-500/20 text-red-400'
                            : 'bg-emerald-500/20 text-emerald-400'
                        }`}
                      >
                        {isMuted ? <MicOff className="w-2.5 h-2.5" /> : <Mic className="w-2.5 h-2.5" />}
                      </div>
                      <span className="text-xs font-bold text-white leading-none">
                        You (Candidate)
                      </span>
                    </div>

                    {isUserSpeaking && (
                      <div className="absolute top-2.5 right-2.5 z-20">
                        {renderSpeakingEqualizer()}
                      </div>
                    )}

                    {liveTranscript && (spotlightSpeaker === null || spotlightSpeaker === 'candidate') && (
                      <div className="absolute bottom-12 left-1/2 -translate-x-1/2 max-w-[82%] px-3 py-1 rounded-xl bg-black/85 backdrop-blur-md border border-emerald-400/50 text-[11px] text-emerald-200 text-center shadow-xl leading-snug z-20 line-clamp-2">
                        "{liveTranscript}"
                      </div>
                    )}
                  </div>

                  {/* 4. OBSERVER PANEL */}
                  <div
                    className={`relative rounded-2xl overflow-hidden bg-slate-900 border transition-all duration-300 shadow-xs min-h-0 ${getGridTileClass(
                      'observer'
                    )} ${
                      interviewStatus === 'processing'
                        ? 'border-blue-400 ring-2 ring-blue-500/40'
                        : 'border-slate-200/90 hover:border-slate-300'
                    }`}
                  >
                    <AgentAvatarVideo
                      agent="observer"
                      state={observerState}
                      active={isObserverActive}
                      ariaLabel="Observer Robot"
                    />

                    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-white/10 shadow-md z-20">
                      <div className="w-4 h-4 rounded-md bg-red-500/20 flex items-center justify-center text-red-400">
                        <MicOff className="w-2.5 h-2.5" />
                      </div>
                      <span className="text-xs font-bold text-white leading-none">
                        Observer
                      </span>
                    </div>

                    <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-white/10 shadow-md text-[11px] font-medium text-neutral-200 z-20">
                      <div className="flex items-center gap-0.5 h-3">
                        <span className="w-0.5 h-1.5 bg-blue-400 rounded-full animate-pulse" />
                        <span className="w-0.5 h-3 bg-blue-400 rounded-full animate-pulse delay-75" />
                        <span className="w-0.5 h-2 bg-blue-300 rounded-full animate-pulse delay-150" />
                      </div>
                      <span>
                        {interviewStatus === 'processing' ? 'Analyzing...' : 'Observing...'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* ── LIVE CONFIDENCE METER & VISION ANALYSIS BELOW STAGE ── */}
                <ConfidenceAnalysisBar
                  faceMetrics={vision.faceMetrics}
                  systemStatus={vision.systemStatus}
                  latencyMs={vision.inferenceLatencyMs}
                  cameraEnabled={isLiveCameraActive}
                />

                {/* ── BOTTOM FLOATING MEETING CONTROLS DOCK ── */}
                <div className="flex justify-center shrink-0">
                  <div className="flex items-center gap-5 px-6 py-2.5 rounded-2xl bg-white border border-slate-200/90 shadow-md">
                    {/* Time Remaining Countdown Pill */}
                    <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 font-mono text-xs font-bold">
                      <Clock className="w-3.5 h-3.5 text-blue-600" />
                      <span className="font-bold text-sm tracking-wide text-slate-900">
                        {formatTime(secondsRemaining)}
                      </span>
                      <span className="text-slate-500 text-[11px] font-sans font-normal ml-0.5">
                        Remaining
                      </span>
                    </div>

                    {/* Mute / Unmute Button */}
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      className="flex flex-col items-center gap-1 group cursor-pointer"
                      title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                    >
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-xs ${
                          isMuted
                            ? 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </div>

                    </button>

                    {/* Start / Stop Video Button */}
                    <button
                      type="button"
                      onClick={handleToggleVideo}
                      className="flex flex-col items-center gap-1 group cursor-pointer"
                      title={isVideoStopped ? 'Start video' : 'Stop video'}
                    >
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-xs ${
                          isVideoStopped
                            ? 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        {isVideoStopped ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                      </div>

                    </button>

                    {/* Device settings arrow: microphone, speaker, and camera */}
                    <div className="relative">
                      <button type="button" onClick={() => { setDeviceMenuOpen((open) => !open); void loadVideoDevices(); }}
                        className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700"
                        title="Choose microphone, speaker, or camera" aria-label="Device settings">
                        <ChevronDown className="w-4 h-4" />
                      </button>
                      {deviceMenuOpen && <div className="absolute bottom-11 left-1/2 -translate-x-1/2 z-50 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl text-left space-y-3">
                        <label className="block text-xs font-semibold text-slate-600">Microphone input
                          <select value={selectedAudioInputId} onChange={(e) => { setSelectedAudioInputId(e.target.value); if (!isMuted && interviewStatus === 'listening') { stopSTT(); window.setTimeout(() => void startListening(), 150); } }} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs">
                            {audioInputDevices.map((dev, idx) => <option key={dev.deviceId || idx} value={dev.deviceId}>{dev.label || `Microphone ${idx + 1}`}</option>)}
                          </select>
                        </label>
                        <label className="block text-xs font-semibold text-slate-600">Audio output
                          <select value={selectedAudioOutputId} onChange={async (e) => { setSelectedAudioOutputId(e.target.value); const audio = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null; if (audio?.setSinkId) { try { await audio.setSinkId(e.target.value); } catch (err) { console.warn('Unable to change audio output', err); } } }} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs">
                            {audioOutputDevices.map((dev, idx) => <option key={dev.deviceId || idx} value={dev.deviceId}>{dev.label || `Speaker ${idx + 1}`}</option>)}
                          </select>
                        </label>
                        <label className="block text-xs font-semibold text-slate-600">Camera
                          <select value={selectedDeviceId} onChange={(e) => { setSelectedDeviceId(e.target.value); void activateCamera(e.target.value); }} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs">
                            {videoDevices.map((dev, idx) => <option key={dev.deviceId || idx} value={dev.deviceId}>{dev.label || `Camera ${idx + 1}`}</option>)}
                          </select>
                        </label>
                      </div>}
                    </div>

                    {/* Icon-only editor control in the bottom dock */}
                    <button
                      type="button"
                      onClick={() => setLayoutMode(layoutMode === 'code' ? 'video' : 'code')}
                      className="w-10 h-10 rounded-full flex items-center justify-center bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 transition-colors"
                      title={layoutMode === 'code' ? 'Return to interview' : 'Open code editor'}
                      aria-label={layoutMode === 'code' ? 'Return to interview' : 'Open code editor'}
                    >
                      <Code2 className="w-4 h-4" />
                    </button>

                    {/* Red End Session Button */}
                    <button
                      type="button"
                      onClick={handleEndSession}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-95 text-white text-xs font-bold shadow-md shadow-red-500/20 transition-all cursor-pointer"
                      title="End interview session"
                    >
                      <PhoneOff className="w-4 h-4" />
                      <span>End Session</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── MODE 2: FULL VS CODE EDITOR WORKSPACE ── */}
            {layoutMode === 'code' && (
              <div className="flex-1 flex overflow-hidden min-h-0 bg-[#0B0F19]">
                {/* 3 AI Video Cameras on Left Side (Filling height with zero gaps, as shown in template) */}
                <div className="w-56 sm:w-60 md:w-64 bg-[#0B0F19] p-2 flex flex-col gap-2 shrink-0 h-full border-r border-slate-800/80">
                  {/* 1. MODERATOR AI CAMERA */}
                  <div className={`flex-1 relative rounded-xl overflow-hidden bg-slate-900 shadow-md min-h-0 group transition-all duration-200 ${
                    isModeratorSpeaking
                      ? 'border-2 border-emerald-400 ring-2 ring-emerald-500/80 shadow-[0_0_20px_rgba(16,185,129,0.6)]'
                      : 'border border-slate-800'
                  }`}>
                    {isModeratorSpeaking && (
                      <div className="absolute inset-0 rounded-xl border-2 border-emerald-400 animate-ping opacity-30 pointer-events-none z-10" />
                    )}
                    <AgentAvatarVideo
                      agent="moderator"
                      state={moderatorState}
                      speechEventId={moderatorSpeechEventId}
                      onSpeakingComplete={() => handleSpeakingClipEnded('moderator')}
                      ariaLabel="Moderator AI"
                    />

                    {/* Speaking Equalizer Badge Top Right */}
                    {isModeratorSpeaking && (
                      <div className="absolute top-2 right-2 z-20">
                        {renderSpeakingEqualizer()}
                      </div>
                    )}

                    {/* Badge Bottom Left: Animated Waveform + Name + Organization */}
                    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/75 backdrop-blur-md border border-white/10 shadow-md z-20">
                      <div className="flex items-center gap-0.5 h-3.5 text-cyan-400">
                        <span className="w-0.5 h-2 bg-cyan-400 rounded-full animate-pulse" />
                        <span className="w-0.5 h-3.5 bg-cyan-400 rounded-full animate-pulse delay-75" />
                        <span className="w-0.5 h-1.5 bg-cyan-400 rounded-full animate-pulse delay-150" />
                      </div>
                      <div className="flex flex-col leading-tight">
                        <span className="text-[11px] font-bold text-white leading-none">
                          Moderator
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 2. TECHNICAL INTERVIEWER AI CAMERA */}
                  <div className={`flex-1 relative rounded-xl overflow-hidden bg-slate-900 shadow-md min-h-0 group transition-all duration-200 ${
                    isInterviewerSpeaking
                      ? 'border-2 border-emerald-400 ring-2 ring-emerald-500/80 shadow-[0_0_20px_rgba(16,185,129,0.6)]'
                      : 'border border-slate-800'
                  }`}>
                    {isInterviewerSpeaking && (
                      <div className="absolute inset-0 rounded-xl border-2 border-emerald-400 animate-ping opacity-30 pointer-events-none z-10" />
                    )}
                    <AgentAvatarVideo
                      agent="interviewer"
                      state={interviewerState}
                      speechEventId={interviewerSpeechEventId}
                      onSpeakingComplete={() => handleSpeakingClipEnded('interviewer')}
                      ariaLabel="Technical Interviewer AI"
                    />

                    {/* Speaking Equalizer Badge Top Right */}
                    {isInterviewerSpeaking && (
                      <div className="absolute top-2 right-2 z-20">
                        {renderSpeakingEqualizer()}
                      </div>
                    )}

                    {/* Badge Bottom Left: Mic + Name + Organization */}
                    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/75 backdrop-blur-md border border-white/10 shadow-md z-20">
                      <div className="w-4 h-4 rounded-md bg-neutral-800 flex items-center justify-center text-white">
                        <Mic className="w-2.5 h-2.5" />
                      </div>
                      <div className="flex flex-col leading-tight">
                        <span className="text-[11px] font-bold text-white leading-none">
                          Technical Interviewer
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 3. OBSERVER AI CAMERA */}
                  <div className="flex-1 relative rounded-xl overflow-hidden bg-slate-900 border border-slate-800 shadow-md min-h-0 group">
                    <AgentAvatarVideo
                      agent="observer"
                      state={observerState}
                      active={isObserverActive}
                      ariaLabel="Observer AI"
                    />

                    {/* Badge Bottom Left: MicOff + Name + Organization */}
                    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/75 backdrop-blur-md border border-white/10 shadow-md z-20">
                      <div className="w-4 h-4 rounded-md bg-red-500/20 flex items-center justify-center text-red-400">
                        <MicOff className="w-2.5 h-2.5" />
                      </div>
                      <div className="flex flex-col leading-tight">
                        <span className="text-[11px] font-bold text-white leading-none">
                          Observer
                        </span>
                      </div>
                    </div>
                  </div>

                    {/* Return to Automatic Speaker View Button */}
                    <button
                      type="button"
                      onClick={() => setLayoutMode('video')}
                      className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#161B24] hover:bg-slate-800 text-white text-xs font-semibold border border-slate-700 transition-all shadow-xs cursor-pointer shrink-0"
                      title="Return to interview stage"
                    >
                      <Maximize2 className="w-3.5 h-3.5 text-blue-400" />
                      <span>Return to Interview</span>
                    </button>
                  </div>

                  {/* Center VS Code Editor & Console Workspace (Black, Blue, White Theme) */}
                  <div className="flex-1 flex flex-col min-w-0 bg-[#0B0F19] border-r border-slate-800 overflow-hidden">
                    {/* Editor Top Bar */}
                    <div className="h-10 bg-[#0E131F] border-b border-slate-800 px-3 flex items-center justify-between shrink-0">
                      <div className="flex items-center gap-1.5">
                        <div className="px-3 py-1 rounded-md bg-[#161F30] border border-blue-500/40 text-xs font-semibold text-white flex items-center gap-2 shadow-xs">
                          <Code2 className="w-3.5 h-3.5 text-blue-400" />
                          <span>{editorFilename}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Session Countdown Pill in Coding Mode */}
                        <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#161B24] border border-slate-700 text-[11px] font-mono font-bold text-slate-200">
                          <Clock className="w-3 h-3 text-blue-400" />
                          {formatTime(secondsRemaining)}
                        </span>

                        {/* Mic & Camera Toggles in Coding Mode */}
                        <button
                          type="button"
                          onClick={handleToggleMute}
                          className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                            isMuted
                              ? 'bg-red-500/20 border-red-500/40 text-red-300'
                              : 'bg-[#161B24] border-slate-700 text-slate-300 hover:text-white'
                          }`}
                          title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                        >
                          {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          type="button"
                          onClick={handleToggleVideo}
                          className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                            isVideoStopped
                              ? 'bg-red-500/20 border-red-500/40 text-red-300'
                              : 'bg-[#161B24] border-slate-700 text-slate-300 hover:text-white'
                          }`}
                          title={isVideoStopped ? 'Start camera' : 'Stop camera'}
                          aria-label={isVideoStopped ? 'Start camera' : 'Stop camera'}
                        >
                          {isVideoStopped ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                        </button>

                        {/* Language Selector */}
                        <select
                          value={selectedLanguage}
                          onChange={(e) => setSelectedLanguage(e.target.value)}
                          className="bg-[#161B24] text-slate-200 text-xs px-2.5 py-1 rounded-lg border border-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                        >
                          <option value="python">Python 3</option>
                          <option value="javascript">JavaScript</option>
                          <option value="typescript">TypeScript</option>
                          <option value="java">Java</option>
                          <option value="cpp">C++</option>
                        </select>

                        <button
                          type="button"
                          onClick={handleEndSession}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                          title="End interview session"
                        >
                          <PhoneOff className="w-3 h-3" />
                          <span className="hidden md:inline">End</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setLayoutMode('video')}
                          className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
                          title="Expand Interview View"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                  {/* Code Editor Body with Line Numbers */}
                  <div className="flex-1 min-h-0 flex bg-[#0B0F19] overflow-hidden relative select-text">
                    <div className="flex-1 min-w-0 h-full select-text"><MonacoEditor value={codeContent} language={selectedLanguage} onChange={setCodeContent} /></div>
                  </div>

                  {/* Action Bar between Editor and Console: Run Code | Submit | Custom Input toggle */}
                  <div className="h-12 bg-[#0E131F] border-t border-b border-slate-800 px-4 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleRunCode}
                        disabled={isExecuting}
                        className="flex items-center gap-2 px-5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-bold text-xs shadow-md transition-all cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{isExecuting ? 'Running...' : 'Run Code'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleSubmitCode}
                        disabled={isExecuting}
                        className="flex items-center gap-2 px-5 py-1.5 rounded-xl bg-slate-700/80 hover:bg-slate-700 active:scale-95 text-slate-200 hover:text-white font-semibold text-xs border border-slate-600/40 transition-all cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-slate-300" />
                        <span>Submit</span>
                      </button>
                    </div>

                    {/* Custom Input Toggle */}
                    <div
                      onClick={() => setCustomInputEnabled(!customInputEnabled)}
                      className="flex items-center gap-2.5 text-xs text-slate-400 cursor-pointer select-none group"
                    >
                      <span className="text-[11px] group-hover:text-slate-200 transition-colors">Custom Input</span>
                      <div className={`w-8 h-4.5 rounded-full transition-colors relative ${customInputEnabled ? 'bg-blue-600' : 'bg-slate-700'}`}>
                        <div className={`w-3.5 h-3.5 rounded-full bg-white transition-transform absolute top-0.5 ${customInputEnabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
                      </div>
                    </div>
                  </div>

                  {/* Bottom Console / Terminal Area with Candidate Camera beside Console */}
                  <div className="h-52 bg-[#0B0F19] flex overflow-hidden shrink-0">
                    {/* Console Tab & Output */}
                    <div className="flex-1 flex flex-col border-r border-slate-800 min-w-0">
                      <div className="h-8 bg-[#0E131F] px-4 flex items-center justify-between border-b border-slate-800">
                        <div className="flex items-center gap-5">
                          <button
                            type="button"
                            onClick={() => setConsoleTab('console')}
                            className={`h-8 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-all ${
                              consoleTab === 'console'
                                ? 'text-white border-blue-500'
                                : 'text-slate-400 hover:text-slate-200 border-transparent'
                            }`}
                          >
                            <Terminal className="w-3 h-3 text-blue-400" />
                            <span>Console</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConsoleTab('testcases')}
                            className={`h-8 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-all ${
                              consoleTab === 'testcases'
                                ? 'text-white border-blue-500'
                                : 'text-slate-400 hover:text-slate-200 border-transparent'
                            }`}
                          >
                            <span>Test Cases</span>
                          </button>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono">Execution Sandbox</span>
                      </div>

                      {/* Custom Input Field (If Toggled) */}
                      {customInputEnabled && (
                        <div className="p-2.5 bg-[#070A10] border-b border-slate-800">
                          <span className="text-[10px] text-slate-400 block mb-1 font-mono">Test Input:</span>
                          <textarea
                            value={customInputText}
                            onChange={(e) => setCustomInputText(e.target.value)}
                            rows={2}
                            className="w-full bg-[#0E131F] text-slate-200 font-mono text-xs p-2 rounded-lg border border-slate-700 focus:outline-none focus:border-blue-500 resize-none"
                            placeholder="Enter custom input arguments..."
                          />
                        </div>
                      )}

                      {/* Console Output Body */}
                      {consoleTab === 'console' && (
                        <div className="flex-1 p-3.5 font-mono text-[11px] text-emerald-400 overflow-y-auto whitespace-pre-wrap bg-[#070A10] leading-relaxed">
                          {codeOutput || '> Click "Run Code" to execute your code'}
                        </div>
                      )}

                      {/* Test Cases Tab Body */}
                      {consoleTab === 'testcases' && (
                        <div className="flex-1 overflow-y-auto bg-[#070A10] p-3">
                          {lastEvaluation?.results && lastEvaluation.results.length > 0 ? (
                            <table className="w-full text-[11px] font-mono border-collapse">
                              <thead>
                                <tr className="text-slate-400 border-b border-slate-700">
                                  <th className="text-left py-1.5 px-2">#</th>
                                  <th className="text-left py-1.5 px-2">Input</th>
                                  <th className="text-left py-1.5 px-2">Expected</th>
                                  <th className="text-left py-1.5 px-2">Actual</th>
                                  <th className="text-left py-1.5 px-2">Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {lastEvaluation.results.map((r, i) => (
                                  <tr key={i} className="border-b border-slate-800/60">
                                    <td className="py-1.5 px-2 text-slate-500">{i + 1}</td>
                                    <td className="py-1.5 px-2 text-slate-300 max-w-[120px] truncate">{r.input || '—'}</td>
                                    <td className="py-1.5 px-2 text-slate-300 max-w-[120px] truncate">{r.expected_output || '—'}</td>
                                    <td className="py-1.5 px-2 text-slate-300 max-w-[120px] truncate">{r.stdout || r.stderr || '—'}</td>
                                    <td className="py-1.5 px-2">
                                      {r.passed ? (
                                        <span className="text-emerald-400 font-bold">✔ Pass</span>
                                      ) : (
                                        <span className="text-red-400 font-bold">✘ Fail</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : (
                            <p className="text-slate-500 text-[11px] font-mono pt-2">
                              {lastEvaluation ? 'No test case results available.' : '> Write your solution and click "Submit" to see test case results'}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* User's Camera beside Console (Kept exactly here as instructed) */}
                    <div className="w-64 bg-[#0E131F] flex flex-col shrink-0">
                      <div className="h-8 bg-[#161B24] px-3 flex items-center justify-between border-b border-slate-800 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                          <span className="font-semibold text-white">Your Camera</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLayoutMode('video')}
                          className="text-[10px] text-blue-400 hover:text-blue-300 font-semibold cursor-pointer"
                          title="Expand camera view"
                        >
                          Expand ⤢
                        </button>
                      </div>

                      <div className={`flex-1 relative bg-black flex items-center justify-center overflow-hidden transition-all duration-200 ${
                        isUserSpeaking
                          ? 'border-2 border-emerald-400 ring-2 ring-emerald-500/80 shadow-[0_0_20px_rgba(16,185,129,0.6)]'
                          : ''
                      }`}>
                        {isUserSpeaking && (
                          <div className="absolute inset-0 border-2 border-emerald-400 animate-ping opacity-30 pointer-events-none z-10" />
                        )}
                        {isLiveCameraActive ? (
                          <>
                            <video
                              ref={(el) => {
                                videoConsoleRef.current = el;
                                if (el && mediaStream && el.srcObject !== mediaStream) {
                                  el.srcObject = mediaStream;
                                }
                                if (layoutMode === 'code') activeVideoRef.current = el;
                              }}
                              autoPlay
                              playsInline
                              muted
                              className="w-full h-full object-cover -scale-x-100"
                            />
                            <FaceTrackingOverlay
                              faceResult={vision.faceResult}
                              poseResult={vision.poseResult}
                              videoEl={videoConsoleRef.current}
                              mirrored={true}
                              compact={true}
                            />
                          </>
                        ) : (
                          <div className="flex flex-col items-center justify-center p-3 text-center">
                            <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-slate-400 mb-1">
                              <VideoOff className="w-4 h-4" />
                            </div>
                            <span className="text-[10px] text-neutral-400">Camera Off</span>
                          </div>
                        )}

                        {isUserSpeaking && (
                          <div className="absolute top-2 right-2 z-20">
                            {renderSpeakingEqualizer()}
                          </div>
                        )}

                        <div className="absolute bottom-2 left-2 bg-black/70 px-2 py-0.5 rounded text-[10px] text-white z-20">
                          {userName || 'Candidate'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Live Confidence & Vision Telemetry Bar inside Code Workspace */}
                  <div className="px-2 pb-2 bg-[#0B0F19] shrink-0">
                    <ConfidenceAnalysisBar
                      faceMetrics={vision.faceMetrics}
                      systemStatus={vision.systemStatus}
                      latencyMs={vision.inferenceLatencyMs}
                      cameraEnabled={isLiveCameraActive}
                      compact={true}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT PANEL: PROBLEM DESCRIPTION & LIVE QUESTION (Submissions/Hints/Notes removed) */}
          <div className="w-[390px] lg:w-[420px] bg-white border-l border-slate-200/90 flex flex-col shrink-0 overflow-hidden shadow-xs">
            {/* Single Clean Header: Problem */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 shrink-0 bg-white">
              <div className="py-3 px-1 text-xs font-bold text-blue-600 border-b-2 border-blue-600">
                Problem & Live Interview
              </div>
              <span className="text-[11px] font-semibold text-slate-400">
                Round {interviewRound || 1} / 5
              </span>
            </div>

            {/* Panel Contents: Scrollable */}
            <div className="flex-1 overflow-y-auto p-5 text-xs text-slate-700 space-y-4 font-sans leading-relaxed">
              {/* Track Title & Metadata (no static difficulty label) */}
              <div className="space-y-2.5">
                <h3 className="text-xl font-black text-slate-900 tracking-tight">
                  {track.title}
                </h3>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                    {track.category}
                  </span>
                  {track.topics.slice(0, 2).map((topic) => (
                    <span key={topic} className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                      {topic}
                    </span>
                  ))}
                </div>
              </div>

                  {/* Track Description */}
                  <div className="text-xs text-slate-700 leading-relaxed">
                    <p>{track.description}</p>
                  </div>

                  {/* Live Interview / Audio Error Banner */}
                  {interviewError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] font-medium leading-snug">
                      {interviewError}
                    </div>
                  )}

                  {/* Live AI Audio Prompt */}
                  {liveQuestion ? (
                    <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">
                          Interviewer Question
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-blue-600 font-medium">Round {interviewRound || 1} of 5</span>
                          {interviewRound > 0 && interviewRound < 5 && interviewStatus !== 'completed' && (
                            <button type="button" onClick={() => void handleSkipQuestion()} disabled={isSkipping || interviewStatus === 'processing'} className="px-2.5 py-1 rounded-lg border border-blue-200 bg-white text-blue-700 hover:bg-blue-100 text-[10px] font-semibold disabled:opacity-50">{isSkipping ? 'Skipping…' : 'Skip question'}</button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">
                        {liveQuestion}
                      </p>
                      {aiAudioUrl && interviewStatus !== 'completed' && (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => void playQuestionAudio(aiAudioUrl, { forceRestart: true })}
                            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>{interviewStatus === 'speaking' ? 'AI is speaking...' : 'Replay AI question'}</span>
                          </button>
                          {ttsFallbackHint && (
                            <button
                              type="button"
                              onClick={() => {
                                setTtsFallbackHint(false);
                                setInterviewError('');
                                setIsAiSpeaking(false);
                                setActiveSpeaker('candidate');
                                manualMuteRef.current = false;
                                setIsMuted(false);
                                setInterviewStatus('listening');
                                window.setTimeout(() => void startListening(), 150);
                              }}
                              className="w-full py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              Continue with Microphone (Skip Audio)
                            </button>
                          )}
                        </div>
                      )}
                      <div className="pt-2 border-t border-blue-200/60 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                          <span>Live transcription</span>
                          <span className={interviewStatus === 'listening' && !isMuted ? 'text-emerald-600' : 'text-slate-500'}>
                            {interviewStatus === 'speaking' || isAiSpeaking ? 'Mic off · interviewer speaking' : interviewStatus === 'listening' && !isMuted ? 'Mic on · listening' : interviewStatus === 'processing' ? 'Submitting answer…' : isMuted ? 'Mic off' : 'Waiting for speech'}
                          </span>
                        </div>
                        {liveSpeechStats.totalWords > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-slate-700 font-semibold">
                              {liveSpeechStats.averageWpm} WPM
                            </span>
                            <span className={`px-2 py-0.5 rounded-full border font-semibold ${liveSpeechStats.fillerCount > 2 ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-white border-blue-200 text-slate-700'}`}>
                              {liveSpeechStats.fillerCount} {liveSpeechStats.fillerCount === 1 ? 'filler' : 'fillers'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-slate-700 font-semibold">
                              {liveSpeechStats.pauseCount} {liveSpeechStats.pauseCount === 1 ? 'pause' : 'pauses'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
                              Fluency {liveSpeechStats.fluencyScore}%
                            </span>
                          </div>
                        )}
                        <div className="max-h-36 min-h-16 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-blue-100 bg-white/90 p-2.5 text-[11px] leading-relaxed text-slate-700" aria-live="polite">
                          {liveTranscript || (interviewStatus === 'listening' && !isMuted ? 'Listening… your recognized answer will appear here.' : 'Your answer will appear here while you speak.')}
                        </div>

                        {interviewRound > 0 && interviewStatus !== 'completed' && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const val = typedAnswer.trim();
                              if (!val || interviewStatus === 'processing') return;
                              setTypedAnswer('');
                              void finalizeSpokenAnswer(val);
                            }}
                            className="flex items-center gap-1.5 pt-1"
                          >
                            <input
                              type="text"
                              value={typedAnswer}
                              onChange={(e) => setTypedAnswer(e.target.value)}
                              disabled={interviewStatus === 'processing'}
                              placeholder="Or type your answer / explanation..."
                              className="flex-1 min-w-0 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 disabled:opacity-60"
                            />
                            <button
                              type="submit"
                              disabled={!typedAnswer.trim() || interviewStatus === 'processing'}
                              className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                              title="Submit typed answer"
                              aria-label="Submit typed answer"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                      {interviewStatus === 'starting' ? 'Connecting to AI interviewer...' : 'Waiting for next question...'}
                    </div>
                  )}

                  {/* Latest Submitted Code Evaluation Summary (always visible even after switching back to Video stage) */}
                  {lastEvaluation && (
                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-900">
                          Code Evaluation: {lastEvaluation.verdict} ({lastEvaluation.score}/100)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setConsoleTab('testcases');
                            setLayoutMode('code');
                          }}
                          className="text-[10px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer shrink-0"
                        >
                          View Code &amp; Tests
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-snug">
                        {lastEvaluation.summary}
                      </p>
                      <div className="flex flex-wrap gap-2 text-[10px] text-slate-500 font-mono">
                        <span>Time: {lastEvaluation.time_complexity}</span>
                        <span>·</span>
                        <span>Space: {lastEvaluation.space_complexity}</span>
                      </div>
                    </div>
                  )}

                  {/* Round 5 Sample Input / Output Examples (when writing code from scratch) */}
                  {activeCodingProblem && activeCodingProblem.test_cases.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-slate-900 block">Sample Input / Output</span>
                      <div className="space-y-2">
                        {activeCodingProblem.test_cases.slice(0, 2).map((tc, idx) => (
                          <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-[11px] space-y-1">
                            <div>
                              <span className="text-slate-400 font-semibold">Input #{idx + 1}: </span>
                              <span className="text-slate-800 whitespace-pre-wrap">{tc.input || '(empty)'}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 font-semibold">Expected Output: </span>
                              <span className="text-emerald-700 font-semibold whitespace-pre-wrap">{tc.expected_output}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Completed Rounds Q&A History */}
                  {completedQuestions.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-slate-900 block">Interview History</span>
                      {completedQuestions.map((qa, idx) => (
                        <div key={qa.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Round {idx + 1}</span>
                          <p className="text-[11px] font-semibold text-slate-800 leading-snug">{qa.question}</p>
                          <p className="text-[11px] text-slate-600 leading-snug border-t border-slate-200 pt-1.5">{qa.response}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Track Topics */}
                  <div className="space-y-1.5 pt-1">
                    <span className="text-xs font-bold text-slate-900 block">Topics Covered</span>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                      {track.topics.map((topic) => (
                        <li key={topic}>{topic}</li>
                      ))}
                    </ul>
                  </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

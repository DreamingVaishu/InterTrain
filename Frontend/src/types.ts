export type NavTab = 'home' | 'practices' | 'analytics' | 'best-practices' | 'review' | 'live-practice' | 'practice-setup' | 'history' | 'settings' | 'profile';

export interface InterviewConfig {
  isCameraEnabled: boolean;
  isMicEnabled: boolean;
  videoDeviceId?: string;
  audioInputDeviceId?: string;
  audioOutputDeviceId?: string;
}

export interface QuestionResponse {
  id: string;
  question: string;
  response: string;
  feedback?: string;
  shortFeedback?: string;
  score?: number;
  timeSpent?: string;
  idealAnswer?: string;
  keyPoints?: string[];
  category?: string;
}

export interface SpeechAnalytics {
  totalWords: number;
  averageWpm: number;
  fillerCount: number;
  fillerRatePercent: number;
  fillerBreakdown: Record<string, number>;
  pauseCount: number;
  longestPauseSec: number;
  totalPauseSec: number;
  fluencyScore: number;
}

export interface VisionAnalytics {
  avgConfidence: number;
  avgEyeContact: number;
  avgFocus: number;
  avgPosture: number;
  framesAnalyzed: number;
}

export interface AttemptReview {
  attemptNumber: number;
  date: string;
  timestamp?: number;
  sectionId?: string;
  duration?: string;
  role: string;
  title: string;
  questions: QuestionResponse[];
  finalSummary: string;
  tips: string[];
  strengths?: string[];
  areasToImprove?: string[];
  cheerQuote?: string;
  aiSuggestions?: string[];
  metrics: {
    confidence: number;
    technicalAccuracy: number;
    conciseness: number;
    overallScore: number;
  };
  speechAnalytics?: SpeechAnalytics;
  visionAnalytics?: VisionAnalytics;
  codeProblem?: {
    question: string;
    language: string;
    starter_code: string;
    test_cases: Array<{ input: string; expected_output: string }>;
  };
  codeReview?: {
    verdict: string;
    score: number;
    summary: string;
    strengths: string[];
    improvements: string[];
    time_complexity: string;
    space_complexity: string;
    tests_passed: number;
    tests_total: number;
  };
  code?: string;
  language?: string;
}

export interface HistoryFolder {
  id: string;
  title: string;
  count: number;
  description: string;
  attempts: AttemptReview[];
}

export interface PracticeTrack {
  id: string;
  title: string;
  category: string;
  description: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  duration: string;
  topics: string[];
  interviewers: Array<{ name: string; role: string; avatarColor: string }>;
  defaultCode: {
    language: string;
    code: string;
  };
  questions: string[];
}

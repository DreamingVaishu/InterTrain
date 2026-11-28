/**
 * speechAnalytics.ts — Real-time & session-level speech fluency computation.
 *
 * Processes Deepgram word timings & transcripts to derive observable speech indicators:
 *  - Speaking pace (words per minute)
 *  - Filler word frequency & breakdown
 *  - Inter-word pause counts & durations (>= 1.2s threshold)
 *  - Composite speech fluency score (0-100)
 */

import type { SpeechAnalytics } from '../types';

export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

export interface SpeechSegmentTelemetry {
  transcript: string;
  words: WordTiming[];
  durationSec: number;
}

const SINGLE_FILLERS = new Set([
  'um',
  'umm',
  'uh',
  'uhh',
  'er',
  'erm',
  'ah',
  'hmm',
  'mhm',
  'mhmm',
]);

const CONTEXTUAL_FILLERS = ['basically', 'actually', 'literally'];
const MULTIWORD_FILLERS = ['you know', 'i mean', 'kind of', 'sort of'];
const PAUSE_THRESHOLD_SEC = 1.2;

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, n));
}

export function analyzeTranscriptFillers(text: string): {
  fillerCount: number;
  breakdown: Record<string, number>;
} {
  const lower = text.toLowerCase();
  const breakdown: Record<string, number> = {};
  let fillerCount = 0;

  // Multi-word fillers
  for (const phrase of MULTIWORD_FILLERS) {
    const regex = new RegExp(`\\b${phrase.replace(/\s+/g, '\\s+')}\\b`, 'g');
    const matches = lower.match(regex);
    if (matches && matches.length > 0) {
      breakdown[phrase] = (breakdown[phrase] || 0) + matches.length;
      fillerCount += matches.length;
    }
  }

  // Tokenize words cleanly
  const tokens = lower.replace(/[^a-z'\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (SINGLE_FILLERS.has(tok) || CONTEXTUAL_FILLERS.includes(tok)) {
      breakdown[tok] = (breakdown[tok] || 0) + 1;
      fillerCount += 1;
    } else if (tok === 'like') {
      // Count 'like' when repeated ("like like") or hesitant filler pattern after comma/start
      const prev = tokens[i - 1];
      if (i === 0 || prev === 'like' || prev === 'um' || prev === 'uh') {
        breakdown['like'] = (breakdown['like'] || 0) + 1;
        fillerCount += 1;
      }
    }
  }

  return { fillerCount, breakdown };
}

export function computeSegmentSpeechStats(
  transcript: string,
  words: WordTiming[],
  fallbackDurationSec: number
): {
  wordCount: number;
  wpm: number;
  fillerCount: number;
  fillerBreakdown: Record<string, number>;
  pauseCount: number;
  longestPauseSec: number;
  totalPauseSec: number;
  activeSpeakingSec: number;
} {
  const cleanTokens = transcript.trim().split(/\s+/).filter(Boolean);
  const wordCount = Math.max(cleanTokens.length, words.length);
  const { fillerCount, breakdown } = analyzeTranscriptFillers(transcript);

  let pauseCount = 0;
  let longestPauseSec = 0;
  let totalPauseSec = 0;
  let activeSpeakingSec = Math.max(0.5, fallbackDurationSec);

  if (words.length > 0) {
    const firstStart = words[0].start;
    const lastEnd = words[words.length - 1].end;
    if (lastEnd > firstStart) {
      activeSpeakingSec = Math.max(activeSpeakingSec, lastEnd - firstStart);
    }

    for (let i = 1; i < words.length; i++) {
      const gap = words[i].start - words[i - 1].end;
      if (gap >= PAUSE_THRESHOLD_SEC) {
        pauseCount += 1;
        totalPauseSec += gap;
        if (gap > longestPauseSec) longestPauseSec = gap;
      }
    }
  }

  const minutes = Math.max(0.05, activeSpeakingSec / 60);
  const rawWpm = wordCount > 0 ? Math.round(wordCount / minutes) : 0;
  const wpm = Math.min(260, rawWpm);

  return {
    wordCount,
    wpm,
    fillerCount,
    fillerBreakdown: breakdown,
    pauseCount,
    longestPauseSec: Number(longestPauseSec.toFixed(1)),
    totalPauseSec: Number(totalPauseSec.toFixed(1)),
    activeSpeakingSec: Number(activeSpeakingSec.toFixed(1)),
  };
}

export function aggregateSessionSpeechAnalytics(
  segments: SpeechSegmentTelemetry[]
): SpeechAnalytics {
  if (segments.length === 0) {
    return {
      totalWords: 0,
      averageWpm: 0,
      fillerCount: 0,
      fillerRatePercent: 0,
      fillerBreakdown: {},
      pauseCount: 0,
      longestPauseSec: 0,
      totalPauseSec: 0,
      fluencyScore: 0,
    };
  }

  let totalWords = 0;
  let totalActiveSec = 0;
  let totalFillers = 0;
  let totalPauses = 0;
  let longestPauseSec = 0;
  let totalPauseSec = 0;
  const fillerBreakdown: Record<string, number> = {};

  for (const seg of segments) {
    if (!seg.transcript.trim()) continue;
    const stats = computeSegmentSpeechStats(seg.transcript, seg.words, seg.durationSec);
    totalWords += stats.wordCount;
    totalActiveSec += stats.activeSpeakingSec;
    totalFillers += stats.fillerCount;
    totalPauses += stats.pauseCount;
    totalPauseSec += stats.totalPauseSec;
    if (stats.longestPauseSec > longestPauseSec) {
      longestPauseSec = stats.longestPauseSec;
    }
    for (const [k, v] of Object.entries(stats.fillerBreakdown)) {
      fillerBreakdown[k] = (fillerBreakdown[k] || 0) + v;
    }
  }

  if (totalWords === 0) {
    return {
      totalWords: 0,
      averageWpm: 0,
      fillerCount: 0,
      fillerRatePercent: 0,
      fillerBreakdown: {},
      pauseCount: 0,
      longestPauseSec: 0,
      totalPauseSec: 0,
      fluencyScore: 0,
    };
  }

  const minutes = Math.max(0.08, totalActiveSec / 60);
  const averageWpm = Math.min(260, Math.round(totalWords / minutes));
  const fillerRatePercent = Number(((totalFillers / totalWords) * 100).toFixed(1));

  // Fluency score (0-100): penalize high filler rate, excessive pauses, and extreme pacing
  const pacePenalty =
    averageWpm < 95 ? (95 - averageWpm) * 0.45 : averageWpm > 175 ? (averageWpm - 175) * 0.35 : 0;
  const fillerPenalty = fillerRatePercent * 3.2;
  const pausePenalty = Math.min(25, (totalPauses / Math.max(1, segments.length)) * 5.5);
  const fluencyScore = clamp(Math.round(100 - pacePenalty - fillerPenalty - pausePenalty));

  return {
    totalWords,
    averageWpm,
    fillerCount: totalFillers,
    fillerRatePercent,
    fillerBreakdown,
    pauseCount: totalPauses,
    longestPauseSec: Number(longestPauseSec.toFixed(1)),
    totalPauseSec: Number(totalPauseSec.toFixed(1)),
    fluencyScore,
  };
}

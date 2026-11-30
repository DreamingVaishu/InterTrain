import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  InterviewerState,
  ModeratorState,
  ObserverState,
} from '../components/avatar/agentVideos';

export type InterviewLifecycleStatus =
  | 'starting'
  | 'speaking'
  | 'listening'
  | 'processing'
  | 'completed'
  | 'error';

export type ActiveSpeakerRole = 'moderator' | 'interviewer' | 'candidate' | 'observer';

export interface AgentVideoDeriveInput {
  interviewStatus: InterviewLifecycleStatus;
  interviewRound: number;
  isAiSpeaking: boolean;
  activeSpeaker: ActiveSpeakerRole;
  isExecuting: boolean;
  isSkipping: boolean;
  isCompletingSession: boolean;
  codeSubmitted: boolean;
  speakingClipFinished: boolean;
}

export interface AgentVideoStates {
  interviewerState: InterviewerState;
  moderatorState: ModeratorState;
  observerState: ObserverState;
  isObserverActive: boolean;
  effectiveSpeakingAgent: 'moderator' | 'interviewer' | null;
}

/**
 * Maps InterTrain's real round & lifecycle events to independent states
 * for Moderator, Technical Interviewer, and Observer.
 */
export function getSpeechAgentForRound(
  interviewRound: number,
  codeSubmitted: boolean
): 'moderator' | 'interviewer' {
  // Round 1 greeting/introduction and Round 5 practical challenge introduction are hosted by Moderator.
  if (interviewRound <= 1) return 'moderator';
  if (interviewRound === 5 && !codeSubmitted) return 'moderator';
  return 'interviewer';
}

export function deriveAgentVideoStates({
  interviewStatus,
  interviewRound,
  isAiSpeaking,
  activeSpeaker,
  isExecuting,
  isSkipping,
  isCompletingSession,
  codeSubmitted,
  speakingClipFinished,
}: AgentVideoDeriveInput): AgentVideoStates {
  if (interviewStatus === 'completed') {
    return {
      interviewerState: 'idle',
      moderatorState: 'idle',
      observerState: 'observing',
      isObserverActive: false,
      effectiveSpeakingAgent: null,
    };
  }

  let interviewerState: InterviewerState = 'idle';
  let moderatorState: ModeratorState = 'idle';
  let effectiveSpeakingAgent: 'moderator' | 'interviewer' | null = null;

  if (isCompletingSession) {
    // Session wrap-up: Moderator coordinates end-of-session while Interviewer finalizes review.
    moderatorState = 'processing';
    interviewerState = 'processing';
  } else if (interviewStatus === 'starting') {
    // Initial start request / greeting generation before first spoken audio plays.
    moderatorState = 'processing';
  } else if (isSkipping) {
    // Stage skip request is coordinated by Moderator before next prompt audio arrives.
    moderatorState = 'processing';
  } else if (isAiSpeaking || interviewStatus === 'speaking') {
    const speaker: 'moderator' | 'interviewer' =
      activeSpeaker === 'moderator' || activeSpeaker === 'interviewer'
        ? activeSpeaker
        : getSpeechAgentForRound(interviewRound, codeSubmitted);

    effectiveSpeakingAgent = speaker;

    if (!speakingClipFinished) {
      if (speaker === 'moderator') {
        moderatorState = 'speaking';
      } else {
        interviewerState = 'speaking';
      }
    }
  } else if (interviewStatus === 'processing') {
    // Round 4 answer submission advances into the Round 5 Coding stage (Moderator stage change).
    if (interviewRound === 4) {
      moderatorState = 'processing';
      interviewerState = 'processing';
    } else {
      interviewerState = 'processing';
    }
  } else if (isExecuting) {
    // Running test cases / AI code review evaluation in Round 5.
    interviewerState = 'processing';
  }

  return {
    interviewerState,
    moderatorState,
    observerState: 'observing',
    isObserverActive: true,
    effectiveSpeakingAgent,
  };
}

export interface UseAgentVideoManagerOptions {
  interviewStatus: InterviewLifecycleStatus;
  interviewRound: number;
  isAiSpeaking: boolean;
  activeSpeaker: ActiveSpeakerRole;
  isExecuting: boolean;
  isSkipping: boolean;
  isCompletingSession: boolean;
  codeSubmitted: boolean;
  speechKey: string;
}

export function useAgentVideoManager({
  interviewStatus,
  interviewRound,
  isAiSpeaking,
  activeSpeaker,
  isExecuting,
  isSkipping,
  isCompletingSession,
  codeSubmitted,
  speechKey,
}: UseAgentVideoManagerOptions) {
  const [interviewerSpeechEventId, setInterviewerSpeechEventId] = useState(0);
  const [moderatorSpeechEventId, setModeratorSpeechEventId] = useState(0);
  const [speakingClipFinished, setSpeakingClipFinished] = useState(false);

  // Deduplicates repeated play/transcript triggers for the same utterance so one-shot speech never restarts.
  const activeSpeechKeyRef = useRef<string | null>(null);
  const interviewRoundRef = useRef(interviewRound);
  interviewRoundRef.current = interviewRound;
  const speakingClipFinishedRef = useRef(speakingClipFinished);
  speakingClipFinishedRef.current = speakingClipFinished;

  const notifySpeechStart = useCallback(
    (speaker: 'moderator' | 'interviewer', key: string, forceRestart = false) => {
      const normalizedKey = `${speaker}:${key || interviewRoundRef.current}`;
      if (!forceRestart && activeSpeechKeyRef.current === normalizedKey) {
        return;
      }
      activeSpeechKeyRef.current = normalizedKey;
      setSpeakingClipFinished(false);
      if (speaker === 'moderator') {
        setModeratorSpeechEventId((prev) => prev + 1);
      } else {
        setInterviewerSpeechEventId((prev) => prev + 1);
      }
    },
    []
  );

  const notifySpeechEnd = useCallback(() => {
    activeSpeechKeyRef.current = null;
    setSpeakingClipFinished(false);
  }, []);

  const handleSpeakingClipEnded = useCallback(
    (agent: 'moderator' | 'interviewer') => {
      const expectedSpeaker =
        activeSpeaker === 'moderator' || activeSpeaker === 'interviewer'
          ? activeSpeaker
          : getSpeechAgentForRound(interviewRound, codeSubmitted);
      if (agent === expectedSpeaker) {
        setSpeakingClipFinished(true);
      }
    },
    [activeSpeaker, interviewRound, codeSubmitted]
  );

  useEffect(() => {
    if (isAiSpeaking || interviewStatus === 'speaking') {
      const speaker: 'moderator' | 'interviewer' =
        activeSpeaker === 'moderator' || activeSpeaker === 'interviewer'
          ? activeSpeaker
          : getSpeechAgentForRound(interviewRound, codeSubmitted);
      const fallbackKey = speechKey || `round-${interviewRound}`;
      notifySpeechStart(speaker, fallbackKey);
      return;
    }

    if (activeSpeechKeyRef.current !== null || speakingClipFinishedRef.current) {
      activeSpeechKeyRef.current = null;
      setSpeakingClipFinished(false);
    }
  }, [
    isAiSpeaking,
    interviewStatus,
    activeSpeaker,
    interviewRound,
    codeSubmitted,
    speechKey,
    notifySpeechStart,
  ]);

  const states = useMemo(
    () =>
      deriveAgentVideoStates({
        interviewStatus,
        interviewRound,
        isAiSpeaking,
        activeSpeaker,
        isExecuting,
        isSkipping,
        isCompletingSession,
        codeSubmitted,
        speakingClipFinished,
      }),
    [
      interviewStatus,
      interviewRound,
      isAiSpeaking,
      activeSpeaker,
      isExecuting,
      isSkipping,
      isCompletingSession,
      codeSubmitted,
      speakingClipFinished,
    ]
  );

  return {
    ...states,
    interviewerSpeechEventId,
    moderatorSpeechEventId,
    notifySpeechStart,
    notifySpeechEnd,
    handleSpeakingClipEnded,
  };
}

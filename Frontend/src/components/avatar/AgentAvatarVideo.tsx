import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AgentRole,
  AgentVideoState,
  InterviewerState,
  ModeratorState,
  ObserverState,
  agentVideos,
} from './agentVideos';

export interface AgentAvatarVideoProps {
  agent: AgentRole;
  state: InterviewerState | ModeratorState | ObserverState;
  /**
   * When false (e.g., Observer after session completion), stops playback immediately.
   */
  active?: boolean;
  /**
   * Incremented once per distinct speaking utterance so speaking clips start from t=0
   * only on real new utterances and ignore duplicate state/WebSocket updates.
   */
  speechEventId?: number;
  onSpeakingComplete?: () => void;
  ariaLabel: string;
  className?: string;
}

const STATES_BY_AGENT: Record<AgentRole, readonly AgentVideoState[]> = {
  interviewer: ['idle', 'speaking', 'processing'],
  moderator: ['idle', 'speaking', 'processing'],
  observer: ['observing'],
};

const AGENT_FALLBACK_LABELS: Record<AgentRole, string> = {
  interviewer: 'Technical Interviewer',
  moderator: 'Moderator',
  observer: 'Observer',
};

function enforceStrictlyMuted(el: HTMLVideoElement | null) {
  if (!el) return;
  el.muted = true;
  el.defaultMuted = true;
  el.volume = 0;
}

export function AgentAvatarVideo({
  agent,
  state,
  active = true,
  speechEventId = 0,
  onSpeakingComplete,
  ariaLabel,
  className = '',
}: AgentAvatarVideoProps) {
  const availableStates = STATES_BY_AGENT[agent];
  const baseState: AgentVideoState = agent === 'observer' ? 'observing' : 'idle';

  const videoRefs = useRef<Partial<Record<AgentVideoState, HTMLVideoElement | null>>>({});
  const lastPlaybackTokenRef = useRef<string>('');
  const completionNotifiedRef = useRef<string>('');

  const [erroredMap, setErroredMap] = useState<Partial<Record<AgentVideoState, boolean>>>({});
  const [settledToken, setSettledToken] = useState<string>('');
  const [activeOverlayState, setActiveOverlayState] = useState<AgentVideoState>(baseState);

  const requestedState: AgentVideoState = useMemo(() => {
    const valid = availableStates.includes(state) ? state : baseState;
    if (erroredMap[valid]) {
      return baseState;
    }
    return valid;
  }, [availableStates, baseState, erroredMap, state]);

  const targetToken = useMemo(
    () => (requestedState === 'speaking' ? `speaking:${speechEventId}` : requestedState),
    [requestedState, speechEventId]
  );

  // Reset transient clip tracking if agent changes.
  useEffect(() => {
    lastPlaybackTokenRef.current = '';
    completionNotifiedRef.current = '';
    setSettledToken('');
    setActiveOverlayState(baseState);
  }, [agent, baseState]);

  const pauseOtherClips = useCallback(
    (keepState: AgentVideoState) => {
      for (const s of availableStates) {
        if (s === keepState) continue;
        const el = videoRefs.current[s];
        if (el && !el.paused) {
          el.pause();
        }
      }
    },
    [availableStates]
  );

  // Orchestrate playback, one-shot seek, and flicker-free layer promotion.
  useEffect(() => {
    if (!active) {
      for (const s of availableStates) {
        const el = videoRefs.current[s];
        if (el && !el.paused) {
          el.pause();
        }
      }
      return;
    }

    const targetVideo = videoRefs.current[requestedState];
    if (!targetVideo || erroredMap[requestedState]) {
      setSettledToken(baseState);
      setActiveOverlayState(baseState);
      return;
    }

    enforceStrictlyMuted(targetVideo);

    const isFreshTransition = lastPlaybackTokenRef.current !== targetToken;
    let didSeek = false;
    if (isFreshTransition) {
      lastPlaybackTokenRef.current = targetToken;
      if (requestedState === 'speaking' || requestedState === 'processing') {
        if (Math.abs(targetVideo.currentTime) > 0.05) {
          try {
            targetVideo.currentTime = 0;
            didSeek = true;
          } catch {
            // Ignore seek errors before metadata finishes loading.
          }
        }
      }
      if (requestedState === 'speaking') {
        completionNotifiedRef.current = '';
      }
    }

    // Only promote immediately if no seek is in progress so a stale paused frame never flashes.
    if (!didSeek && !targetVideo.seeking && targetVideo.readyState >= 2 && !targetVideo.paused) {
      setSettledToken(targetToken);
      setActiveOverlayState(requestedState);
      pauseOtherClips(requestedState);
    }

    if (targetVideo.paused) {
      void targetVideo.play().catch(() => {
        // Autoplay/play can abort transiently during rapid source handoffs; canplay/playing will retry cleanly.
      });
    }
  }, [active, availableStates, baseState, erroredMap, pauseOtherClips, requestedState, targetToken]);

  const handleVideoReadyOrPlaying = useCallback(
    (clipState: AgentVideoState, el: HTMLVideoElement) => {
      enforceStrictlyMuted(el);

      if (!active) {
        if (!el.paused) el.pause();
        return;
      }

      if (clipState !== requestedState) {
        return;
      }

      if (el.seeking || el.readyState < 2) {
        return;
      }

      if (el.paused) {
        void el.play().catch(() => {});
        return;
      }

      setSettledToken(targetToken);
      setActiveOverlayState(clipState);
      pauseOtherClips(clipState);
    },
    [active, pauseOtherClips, requestedState, targetToken]
  );

  const handleClipEnded = useCallback(
    (clipState: AgentVideoState) => {
      if (clipState !== 'speaking') return;
      const doneToken = `speaking:${speechEventId}`;
      if (completionNotifiedRef.current === doneToken) return;
      completionNotifiedRef.current = doneToken;
      onSpeakingComplete?.();
    },
    [onSpeakingComplete, speechEventId]
  );

  const handleClipError = useCallback((clipState: AgentVideoState) => {
    setErroredMap((prev) => (prev[clipState] ? prev : { ...prev, [clipState]: true }));
  }, []);

  const allFailed = availableStates.every((s) => erroredMap[s]);

  const resolveSrc = (clipState: AgentVideoState): string => {
    if (agent === 'interviewer') {
      return agentVideos.interviewer[clipState as InterviewerState] ?? agentVideos.interviewer.idle;
    }
    if (agent === 'moderator') {
      return agentVideos.moderator[clipState as ModeratorState] ?? agentVideos.moderator.idle;
    }
    return agentVideos.observer.observing;
  };

  return (
    <div
      className={`relative isolate w-full h-full overflow-hidden bg-slate-900 select-none ${className}`}
      role="img"
      aria-label={ariaLabel}
    >
      {allFailed ? (
        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-slate-300 px-4 text-center">
          <div className="w-12 h-12 rounded-full bg-blue-500/20 border border-blue-400/40 flex items-center justify-center text-sm font-bold text-blue-300 mb-2">
            {AGENT_FALLBACK_LABELS[agent].slice(0, 2).toUpperCase()}
          </div>
          <span className="text-xs font-semibold text-white">{AGENT_FALLBACK_LABELS[agent]}</span>
          <span className="text-[10px] text-slate-400 mt-0.5 capitalize">{state}</span>
        </div>
      ) : (
        availableStates.map((clipState) => {
          if (erroredMap[clipState]) return null;

          const isBaseLayer = clipState === baseState;
          const isTarget = clipState === requestedState;
          const isTargetSettled = isTarget && settledToken === targetToken;
          const isRetainedOverlay = clipState === activeOverlayState && clipState !== baseState;
          const isVisible = isBaseLayer || isTargetSettled || isRetainedOverlay;

          return (
            <video
              key={clipState}
              ref={(el) => {
                videoRefs.current[clipState] = el;
                enforceStrictlyMuted(el);
              }}
              src={resolveSrc(clipState)}
              autoPlay={active && isTarget}
              muted
              loop={clipState !== 'speaking'}
              playsInline
              preload="auto"
              disablePictureInPicture
              controls={false}
              tabIndex={-1}
              aria-hidden="true"
              onLoadedData={(e) => handleVideoReadyOrPlaying(clipState, e.currentTarget)}
              onCanPlay={(e) => handleVideoReadyOrPlaying(clipState, e.currentTarget)}
              onSeeked={(e) => handleVideoReadyOrPlaying(clipState, e.currentTarget)}
              onPlaying={(e) => handleVideoReadyOrPlaying(clipState, e.currentTarget)}
              onVolumeChange={(e) => enforceStrictlyMuted(e.currentTarget)}
              onEnded={() => handleClipEnded(clipState)}
              onError={() => handleClipError(clipState)}
              className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none transition-opacity duration-200 ${
                isBaseLayer ? 'z-0' : isTarget ? 'z-[2]' : 'z-[1]'
              } ${isVisible ? 'opacity-100' : 'opacity-0'}`}
            />
          );
        })
      )}
    </div>
  );
}

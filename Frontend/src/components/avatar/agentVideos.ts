export type InterviewerState = 'idle' | 'speaking' | 'processing';

export type ModeratorState = 'idle' | 'speaking' | 'processing';

export type ObserverState = 'observing';

export type AgentRole = 'interviewer' | 'moderator' | 'observer';

export type AgentVideoState = InterviewerState | ModeratorState | ObserverState;

/**
 * Exact browser-accessible MP4 paths matching Frontend/public/avatars/ on disk.
 * Never move or rename the underlying media assets; update here only if assets change.
 */
export const agentVideos = {
  interviewer: {
    idle: '/avatars/Interviewer/Interviwer_idle.mp4',
    speaking: '/avatars/Interviewer/Interviewer_Speaking.mp4',
    processing: '/avatars/Interviewer/Interviwer_Processing.mp4',
  },
  moderator: {
    idle: '/avatars/Moderator/Moderator_Idle.mp4',
    speaking: '/avatars/Moderator/Moderator_Speaking.mp4',
    processing: '/avatars/Moderator/Moderator_Processing.mp4',
  },
  observer: {
    observing: '/avatars/Observer/Observer_Observing.mp4',
  },
} as const;

export interface VideoMovementCue {
  timestamp: string;
  phase: 'start' | 'movement' | 'peak' | 'return';
  description: string;
}

export interface AgentVideoSpec {
  path: string;
  agent: AgentRole;
  state: AgentVideoState;
  durationSeconds: number;
  width: number;
  height: number;
  fps: number;
  playbackMode: 'loop' | 'one-shot';
  loopWindow: string;
  startingPose: string;
  cues: VideoMovementCue[];
}

/**
 * Verified container metadata and observed frame-by-frame animation cue reference
 * for all 7 supplied MP4 avatar clips in public/avatars/.
 */
export const AGENT_VIDEO_SPECS: readonly AgentVideoSpec[] = [
  {
    path: agentVideos.interviewer.idle,
    agent: 'interviewer',
    state: 'idle',
    durationSeconds: 10.027,
    width: 1280,
    height: 720,
    fps: 23.935,
    playbackMode: 'loop',
    loopWindow: '00:00.00 - 00:10.03 (full clip loop)',
    startingPose: 'Neutral upright posture at holographic desk, hands clasped, circular cyan eyes',
    cues: [
      { timestamp: '00:00', phase: 'start', description: 'Centered upright seated pose, hands resting clasped on desk' },
      { timestamp: '00:01', phase: 'movement', description: 'Gentle attentive head tilt to the left while listening' },
      { timestamp: '00:02 - 00:03', phase: 'peak', description: 'Natural eye blink/squint and subtle downward desk glance' },
      { timestamp: '00:04 - 00:06', phase: 'movement', description: 'Re-centers head upright with steady forward gaze' },
      { timestamp: '00:07 - 00:09', phase: 'return', description: 'Subtle approving nod and closing blink returning cleanly to neutral loop start' },
    ],
  },
  {
    path: agentVideos.interviewer.speaking,
    agent: 'interviewer',
    state: 'speaking',
    durationSeconds: 10.027,
    width: 1280,
    height: 720,
    fps: 23.935,
    playbackMode: 'one-shot',
    loopWindow: '00:00.00 - 00:10.03 (single playback per speech event)',
    startingPose: 'Neutral hands-clasped seated pose matching idle boundary',
    cues: [
      { timestamp: '00:00', phase: 'start', description: 'Neutral desk pose immediately before speech gesture' },
      { timestamp: '00:01', phase: 'movement', description: 'Left arm lifts from desk with open hand; brief natural blink' },
      { timestamp: '00:02 - 00:03', phase: 'movement', description: 'Open-palm explanation posture held at chest level' },
      { timestamp: '00:04', phase: 'peak', description: 'Peak expressive explaining gesture with left hand raised toward chin' },
      { timestamp: '00:05 - 00:06', phase: 'movement', description: 'Conversational open-palm follow-through gesture forward' },
      { timestamp: '00:07 - 00:09', phase: 'return', description: 'Left arm smoothly lowers and clasps back onto desk with closing blink' },
    ],
  },
  {
    path: agentVideos.interviewer.processing,
    agent: 'interviewer',
    state: 'processing',
    durationSeconds: 10.027,
    width: 1280,
    height: 720,
    fps: 23.935,
    playbackMode: 'loop',
    loopWindow: '00:00.00 - 00:10.03 (loops if evaluation takes >10s)',
    startingPose: 'Neutral seated pose before raising thinking hand',
    cues: [
      { timestamp: '00:00 - 00:01', phase: 'start', description: 'Begins in neutral pose (00:00) and raises right arm toward chin (00:01)' },
      { timestamp: '00:02 - 00:04', phase: 'peak', description: 'Peak analytical thinking pose: right hand under chin, head tilted upward/left' },
      { timestamp: '00:05 - 00:07', phase: 'movement', description: 'Hands move down to holographic keyboard, typing across glowing surface' },
      { timestamp: '00:08 - 00:09', phase: 'return', description: 'Raises gaze upright and returns clasped hands cleanly onto desk' },
    ],
  },
  {
    path: agentVideos.moderator.idle,
    agent: 'moderator',
    state: 'idle',
    durationSeconds: 10.027,
    width: 848,
    height: 478,
    fps: 23.936,
    playbackMode: 'loop',
    loopWindow: '00:00.00 - 00:10.03 (full clip loop)',
    startingPose: 'Centered forward-facing at InterTrain desk mic with horizontal eye bars',
    cues: [
      { timestamp: '00:00', phase: 'start', description: 'Centered attentive stance with neutral horizontal eye display' },
      { timestamp: '00:01 - 00:03', phase: 'peak', description: 'Head tilts softly left as eyes arc into warm attentive smile (peak at 00:03)' },
      { timestamp: '00:04 - 00:06', phase: 'movement', description: 'Smoothly transitions head tilt right while maintaining warm arched eyes' },
      { timestamp: '00:07 - 00:09', phase: 'return', description: 'Returns upright centered and relaxes eyes back to neutral horizontal bars' },
    ],
  },
  {
    path: agentVideos.moderator.speaking,
    agent: 'moderator',
    state: 'speaking',
    durationSeconds: 10.027,
    width: 848,
    height: 478,
    fps: 23.936,
    playbackMode: 'one-shot',
    loopWindow: '00:00.00 - 00:10.03 (single playback per speech event)',
    startingPose: 'Centered at InterTrain desk mic with warm greeting posture',
    cues: [
      { timestamp: '00:00', phase: 'start', description: 'Centered forward-facing host posture behind desk microphone' },
      { timestamp: '00:01 - 00:03', phase: 'peak', description: 'Welcoming left head nod with arched eyes engaging candidate' },
      { timestamp: '00:04 - 00:06', phase: 'movement', description: 'Friendly right-tilt conversational beat keeping arched eyes' },
      { timestamp: '00:07 - 00:09', phase: 'return', description: 'Returns upright centered to resting expression' },
    ],
  },
  {
    path: agentVideos.moderator.processing,
    agent: 'moderator',
    state: 'processing',
    durationSeconds: 10.027,
    width: 848,
    height: 478,
    fps: 23.936,
    playbackMode: 'loop',
    loopWindow: '00:00.00 - 00:10.03 (loops during multi-step coordination)',
    startingPose: 'Centered behind InterTrain desk laptop and microphone',
    cues: [
      { timestamp: '00:00 - 00:03', phase: 'start', description: 'Opens with warm left-tilted nod before coordinating session transition' },
      { timestamp: '00:04 - 00:06', phase: 'peak', description: 'Eyes shift to circular scanning irises (00:04) while hands type actively on laptop (00:05 - 00:06)' },
      { timestamp: '00:07 - 00:08', phase: 'movement', description: 'Completes laptop coordination; eyes return to smiling arcs and head straightens' },
      { timestamp: '00:09', phase: 'return', description: 'Brief expressive eye settle returning to neutral upright alignment' },
    ],
  },
  {
    path: agentVideos.observer.observing,
    agent: 'observer',
    state: 'observing',
    durationSeconds: 10.027,
    width: 1280,
    height: 720,
    fps: 23.935,
    playbackMode: 'loop',
    loopWindow: '00:00.00 - 00:10.03 (continuous loop until interview completion)',
    startingPose: 'Seated angled left holding digital stylus poised above note tablet',
    cues: [
      { timestamp: '00:00', phase: 'start', description: 'Seated with stylus raised over note tablet against Observe/Understand/Evaluate/Support wall' },
      { timestamp: '00:01 - 00:03', phase: 'movement', description: 'Lowers gaze onto tablet while writing continuous behavioural notes with stylus' },
      { timestamp: '00:04 - 00:06', phase: 'peak', description: 'Peak observation check: raises head and gaze directly toward candidate while pausing stylus' },
      { timestamp: '00:07 - 00:09', phase: 'return', description: 'Returns gaze smoothly down to tablet and resets stylus posture cleanly for loop' },
    ],
  },
] as const;

export function getAgentVideoUrl(agent: 'interviewer', state: InterviewerState): string;
export function getAgentVideoUrl(agent: 'moderator', state: ModeratorState): string;
export function getAgentVideoUrl(agent: 'observer', state: ObserverState): string;
export function getAgentVideoUrl(agent: AgentRole, state: AgentVideoState): string;
export function getAgentVideoUrl(agent: AgentRole, state: AgentVideoState): string {
  if (agent === 'interviewer') {
    return agentVideos.interviewer[(state as InterviewerState) in agentVideos.interviewer ? (state as InterviewerState) : 'idle'];
  }
  if (agent === 'moderator') {
    return agentVideos.moderator[(state as ModeratorState) in agentVideos.moderator ? (state as ModeratorState) : 'idle'];
  }
  return agentVideos.observer.observing;
}

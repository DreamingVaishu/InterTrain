/**
 * vision.ts — Data contracts for MediaPipe real-time face mesh & confidence telemetry.
 */

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
  presence?: number;
}

export interface FaceLandmarkResult {
  landmarks: NormalizedLandmark[][];
  blendshapes?: Array<{ categoryName: string; score: number }>;
}

export interface PoseLandmarkResult {
  landmarks: NormalizedLandmark[][];
}

export interface FaceMetrics {
  /** Whether a face is currently detected in the webcam frame. */
  faceDetected: boolean;
  /** Instantaneous eye contact boolean (gaze & head oriented at screen/camera). */
  eyeContact: boolean;
  /** Instantaneous eye contact alignment (0-100). */
  eyeContactScore: number;
  /** Smoothed Eye Contact % (0-100). */
  eyeContactPercent: number;
  /** Smoothed Focus & Head Alignment % (0-100). */
  focusScore: number;
  /** Smoothed Posture & Stability % (0-100). */
  postureScore: number;
  /** Smoothed Facial Composure % (0-100). */
  composureScore: number;
  /** Overall accurate Confidence Meter % (0-100). */
  confidenceScore: number;
  /** Horizontal head yaw in degrees. */
  yawDeg: number;
  /** Vertical head pitch in degrees. */
  pitchDeg: number;
  /** Head tilt roll in degrees. */
  rollDeg: number;
  /** True when rapid head/body movement spike occurs. */
  excessiveMovement: boolean;
  /** Average Rec.709 luminance of face/center region (0-255). */
  lightingLuminance: number;
  /** True when lighting is within acceptable visibility range. */
  lightingOk: boolean;
  /** True when face is well centered in frame. */
  faceCentered: boolean;
  /** Human-readable observable status note. */
  statusNote: string;
}

export interface SessionVisionSummary {
  avgConfidence: number;
  avgEyeContact: number;
  avgFocus: number;
  avgPosture: number;
  framesAnalyzed: number;
}

export type SystemStatus = 'idle' | 'initializing' | 'ready' | 'failed';

export interface VisionSystemState {
  faceMetrics: FaceMetrics;
  systemStatus: SystemStatus;
  inferenceLatencyMs: number;
  faceResult: FaceLandmarkResult | null;
  poseResult: PoseLandmarkResult | null;
  getSummary: () => SessionVisionSummary;
}

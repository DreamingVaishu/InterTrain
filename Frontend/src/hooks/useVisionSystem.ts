/**
 * useVisionSystem.ts — Real-time MediaPipe FaceLandmarker + PoseLandmarker hook.
 *
 * Computes accurate observable interview readiness & confidence metrics:
 *  - Full 478-point face mesh + iris landmarks + facial blendshapes
 *  - Eye contact alignment & rolling percentage
 *  - Head orientation (yaw, pitch, roll) & frame centering -> Focus Score
 *  - Head/shoulder steadiness & posture -> Stability Score
 *  - Face-region Rec.709 luminance -> Lighting check
 *  - Weighted composite Confidence Meter (0-100%)
 */

import { useRef, useState, useCallback, useEffect, type RefObject } from 'react';
import {
  FaceLandmarker,
  PoseLandmarker,
  FilesetResolver,
} from '@mediapipe/tasks-vision';
import type {
  FaceMetrics,
  FaceLandmarkResult,
  PoseLandmarkResult,
  NormalizedLandmark,
  SessionVisionSummary,
  SystemStatus,
  VisionSystemState,
} from '../types/vision';

// MediaPipe canonical landmark indices
const LEFT_IRIS_CENTER = 468;
const RIGHT_IRIS_CENTER = 473;
const LEFT_EYE_OUTER = 33;
const LEFT_EYE_INNER = 133;
const RIGHT_EYE_INNER = 362;
const RIGHT_EYE_OUTER = 263;
const POSE_LEFT_SHOULDER = 11;
const POSE_RIGHT_SHOULDER = 12;

const INFERENCE_INTERVAL_MS = 66; // ~15 FPS
const LUMA_INTERVAL_MS = 250; // 4 Hz pixel brightness sampling
const MOVEMENT_WINDOW_MS = 500;
const EMA_ALPHA = 0.2;

type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
let cachedVisionFilesetPromise: Promise<VisionFileset> | null = null;

function getVisionFileset(): Promise<VisionFileset> {
  if (!cachedVisionFilesetPromise) {
    cachedVisionFilesetPromise = FilesetResolver.forVisionTasks('/mediapipe/wasm').catch(() =>
      FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm')
    ).catch((err) => {
      cachedVisionFilesetPromise = null;
      throw err;
    });
  }
  return cachedVisionFilesetPromise;
}

export function defaultFaceMetrics(): FaceMetrics {
  return {
    faceDetected: false,
    eyeContact: false,
    eyeContactScore: 0,
    eyeContactPercent: 0,
    focusScore: 0,
    postureScore: 0,
    composureScore: 0,
    confidenceScore: 0,
    yawDeg: 0,
    pitchDeg: 0,
    rollDeg: 0,
    excessiveMovement: false,
    lightingLuminance: 0,
    lightingOk: false,
    faceCentered: false,
    statusNote: 'Initializing camera vision...',
  };
}

function clamp(val: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, val));
}

function getBlendshapeScore(
  blendshapes: Array<{ categoryName: string; score: number }> | undefined,
  name: string
): number {
  if (!blendshapes) return 0;
  return blendshapes.find((b) => b.categoryName === name)?.score ?? 0;
}

function computeHeadPose(lms: NormalizedLandmark[]): {
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
} {
  if (lms.length < 468) return { yawDeg: 0, pitchDeg: 0, rollDeg: 0 };
  const noseTip = lms[1];
  const noseBridge = lms[6];
  const leftTemple = lms[234];
  const rightTemple = lms[454];
  const chin = lms[152];
  const leftEyeOuter = lms[LEFT_EYE_OUTER];
  const rightEyeOuter = lms[RIGHT_EYE_OUTER];

  const templeMidX = (leftTemple.x + rightTemple.x) / 2;
  const faceW = Math.abs(rightTemple.x - leftTemple.x);
  const yawDeg = faceW > 0.01 ? ((noseTip.x - templeMidX) / faceW) * 90 : 0;

  const faceH = Math.abs(chin.y - noseBridge.y);
  const pitchDeg = faceH > 0.01 ? ((noseTip.y - noseBridge.y) / faceH - 0.5) * 90 : 0;

  const dx = rightEyeOuter.x - leftEyeOuter.x;
  const dy = rightEyeOuter.y - leftEyeOuter.y;
  const rollDeg = Math.atan2(dy, dx) * (180 / Math.PI);

  return { yawDeg, pitchDeg, rollDeg };
}

function computeEyeContactScore(
  lms: NormalizedLandmark[],
  blendshapes: Array<{ categoryName: string; score: number }> | undefined,
  yawDeg: number,
  pitchDeg: number
): { score: number; inContact: boolean } {
  if (lms.length < 468) return { score: 0, inContact: false };

  const absYaw = Math.abs(yawDeg);
  const absPitch = Math.abs(pitchDeg);

  // If head is clearly turned away, eye contact cannot be maintained
  if (absYaw > 28 || absPitch > 24) {
    const headFallback = clamp(50 - (absYaw - 20) * 2 - (absPitch - 18) * 2);
    return { score: headFallback, inContact: false };
  }

  let gazeScore = 92;

  if (lms.length >= 478) {
    const leftIris = lms[LEFT_IRIS_CENTER];
    const leftOuter = lms[LEFT_EYE_OUTER];
    const leftInner = lms[LEFT_EYE_INNER];
    const leftTop = lms[159];
    const leftBottom = lms[145];

    const rightIris = lms[RIGHT_IRIS_CENTER];
    const rightOuter = lms[RIGHT_EYE_OUTER];
    const rightInner = lms[RIGHT_EYE_INNER];
    const rightTop = lms[386];
    const rightBottom = lms[374];

    const lHalfX = Math.max(0.002, Math.abs(leftOuter.x - leftInner.x) / 2);
    const lDevX = Math.abs(leftIris.x - (leftOuter.x + leftInner.x) / 2) / lHalfX;
    const rHalfX = Math.max(0.002, Math.abs(rightOuter.x - rightInner.x) / 2);
    const rDevX = Math.abs(rightIris.x - (rightOuter.x + rightInner.x) / 2) / rHalfX;

    const lHalfY = Math.max(0.002, Math.abs(leftBottom.y - leftTop.y) / 2);
    const lDevY = Math.abs(leftIris.y - (leftTop.y + leftBottom.y) / 2) / lHalfY;
    const rHalfY = Math.max(0.002, Math.abs(rightBottom.y - rightTop.y) / 2);
    const rDevY = Math.abs(rightIris.y - (rightTop.y + rightBottom.y) / 2) / rHalfY;

    const avgDevX = (lDevX + rDevX) / 2;
    const avgDevY = (lDevY + rDevY) / 2;

    // Gentle deadzone for natural screen reading (~0.25 horiz, ~0.35 vert)
    const xPenalty = Math.max(0, avgDevX - 0.24) * 95;
    const yPenalty = Math.max(0, avgDevY - 0.35) * 65;
    gazeScore = clamp(100 - xPenalty - yPenalty);
  }

  // Factor blendshape gaze aversion & blinks if available
  if (blendshapes && blendshapes.length > 0) {
    const blinkAvg =
      (getBlendshapeScore(blendshapes, 'eyeBlinkLeft') +
        getBlendshapeScore(blendshapes, 'eyeBlinkRight')) /
      2;
    const lookAwayMax = Math.max(
      getBlendshapeScore(blendshapes, 'eyeLookOutLeft'),
      getBlendshapeScore(blendshapes, 'eyeLookOutRight'),
      getBlendshapeScore(blendshapes, 'eyeLookInLeft'),
      getBlendshapeScore(blendshapes, 'eyeLookInRight'),
      getBlendshapeScore(blendshapes, 'eyeLookDownLeft'),
      getBlendshapeScore(blendshapes, 'eyeLookDownRight')
    );

    if (lookAwayMax > 0.45) {
      gazeScore = Math.min(gazeScore, clamp(100 - (lookAwayMax - 0.3) * 110));
    }
    if (blinkAvg > 0.72) {
      gazeScore = Math.max(40, gazeScore * 0.78);
    }
  }

  // Head angle alignment modifier
  const headPenalty = Math.max(0, absYaw - 12) * 1.8 + Math.max(0, absPitch - 12) * 2.0;
  const finalScore = clamp(Math.round(gazeScore - headPenalty));
  return { score: finalScore, inContact: finalScore >= 60 };
}

function computeFocusScore(
  lms: NormalizedLandmark[],
  yawDeg: number,
  pitchDeg: number,
  rollDeg: number
): { focusScore: number; faceCentered: boolean; centroid: { x: number; y: number }; faceWidth: number } {
  let sx = 0;
  let sy = 0;
  let minX = 1;
  let maxX = 0;
  for (let i = 0; i < lms.length; i++) {
    sx += lms[i].x;
    sy += lms[i].y;
    if (lms[i].x < minX) minX = lms[i].x;
    if (lms[i].x > maxX) maxX = lms[i].x;
  }
  const centroid = { x: sx / lms.length, y: sy / lms.length };
  const faceWidth = Math.max(0.08, maxX - minX);

  const centerOffset = Math.hypot(centroid.x - 0.5, centroid.y - 0.46);
  const faceCentered = centerOffset < 0.25 && faceWidth > 0.11;

  const yawPenalty = Math.max(0, Math.abs(yawDeg) - 10) * 2.1;
  const pitchPenalty = Math.max(0, Math.abs(pitchDeg) - 10) * 2.3;
  const rollPenalty = Math.max(0, Math.abs(rollDeg) - 10) * 1.4;
  const framingPenalty = Math.max(0, centerOffset - 0.22) * 85;
  const distancePenalty = faceWidth < 0.11 ? (0.11 - faceWidth) * 220 : 0;

  const focusScore = clamp(
    Math.round(100 - yawPenalty - pitchPenalty - rollPenalty - framingPenalty - distancePenalty)
  );
  return { focusScore, faceCentered, centroid, faceWidth };
}

function computeComposureScore(
  blendshapes: Array<{ categoryName: string; score: number }> | undefined
): number {
  if (!blendshapes || blendshapes.length === 0) return 86;

  const browDown =
    (getBlendshapeScore(blendshapes, 'browDownLeft') +
      getBlendshapeScore(blendshapes, 'browDownRight')) /
    2;
  const squint =
    (getBlendshapeScore(blendshapes, 'eyeSquintLeft') +
      getBlendshapeScore(blendshapes, 'eyeSquintRight')) /
    2;
  const smile =
    (getBlendshapeScore(blendshapes, 'mouthSmileLeft') +
      getBlendshapeScore(blendshapes, 'mouthSmileRight')) /
    2;

  const stressPenalty = Math.max(0, browDown - 0.35) * 45 + Math.max(0, squint - 0.45) * 30;
  const engagementBonus = Math.min(10, smile * 18);
  return clamp(Math.round(88 - stressPenalty + engagementBonus));
}

function sampleFaceLuminance(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  lms?: NormalizedLandmark[]
): number {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.videoWidth === 0 || video.videoHeight === 0) return 0;

  const w = 64;
  const h = 48;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  ctx.drawImage(video, 0, 0, w, h);

  let rx = Math.floor(w * 0.25);
  let ry = Math.floor(h * 0.25);
  let rw = Math.floor(w * 0.5);
  let rh = Math.floor(h * 0.5);

  if (lms && lms.length > 0) {
    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (let i = 0; i < Math.min(468, lms.length); i++) {
      const p = lms[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    rx = Math.max(0, Math.floor(minX * w));
    ry = Math.max(0, Math.floor(minY * h));
    rw = Math.max(4, Math.min(w - rx, Math.ceil((maxX - minX) * w)));
    rh = Math.max(4, Math.min(h - ry, Math.ceil((maxY - minY) * h)));
  }

  const data = ctx.getImageData(rx, ry, rw, rh).data;
  if (data.length === 0) return 0;
  let total = 0;
  const count = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    total += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  return Math.round(total / count);
}

export interface UseVisionSystemOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  enabled: boolean;
}

export function useVisionSystem({
  videoRef,
  enabled,
}: UseVisionSystemOptions): VisionSystemState {
  const [systemStatus, setSystemStatus] = useState<SystemStatus>('idle');
  const [faceMetrics, setFaceMetrics] = useState<FaceMetrics>(defaultFaceMetrics);
  const [inferenceLatencyMs, setInferenceLatencyMs] = useState(0);
  const [faceResult, setFaceResult] = useState<FaceLandmarkResult | null>(null);
  const [poseResult, setPoseResult] = useState<PoseLandmarkResult | null>(null);

  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const poseLandmarkerRef = useRef<PoseLandmarker | null>(null);
  const rafRef = useRef<number>(0);
  const lastInferTsRef = useRef<number>(0);
  const lastMediaTsRef = useRef<number>(0);
  const lastLumaTsRef = useRef<number>(0);
  const lastLumaValRef = useRef<number>(0);
  const lumaCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const prevHeadRef = useRef<{ x: number; y: number; ts: number } | null>(null);
  const lastMovementSpikeTsRef = useRef<number>(0);

  const summaryRef = useRef({
    framesAnalyzed: 0,
    sumConfidence: 0,
    sumEyeContact: 0,
    sumFocus: 0,
    sumPosture: 0,
  });

  // Load MediaPipe models (tries local /mediapipe/wasm first, then CDN)
  useEffect(() => {
    if (!enabled) {
      setSystemStatus('idle');
      setFaceResult(null);
      setPoseResult(null);
      setFaceMetrics(defaultFaceMetrics());
      return;
    }

    let cancelled = false;

    const initModels = async () => {
      try {
        setSystemStatus('initializing');

        // Temporarily mask AMD `define` only if Monaco has loaded previously so UMD WASM scripts bind cleanly.
        const win = window as unknown as { define?: { amd?: unknown } };
        const savedAmd = win.define?.amd;
        if (win.define && savedAmd !== undefined) {
          win.define.amd = undefined;
        }
        let vision: VisionFileset;
        try {
          vision = await getVisionFileset();
        } finally {
          if (win.define && savedAmd !== undefined) {
            win.define.amd = savedAmd;
          }
        }

        const faceModelPath =
          'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
        const createFaceLandmarker = (delegate: 'GPU' | 'CPU') =>
          FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: faceModelPath, delegate },
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
            runningMode: 'VIDEO',
            numFaces: 1,
            minFaceDetectionConfidence: 0.35,
            minFacePresenceConfidence: 0.35,
            minTrackingConfidence: 0.35,
          });

        let faceLandmarker: FaceLandmarker;
        try {
          faceLandmarker = await createFaceLandmarker('GPU');
        } catch {
          faceLandmarker = await createFaceLandmarker('CPU');
        }

        if (cancelled) {
          faceLandmarker.close();
          return;
        }
        faceLandmarkerRef.current = faceLandmarker;

        // PoseLandmarker is optional so FaceLandmarker starts immediately even if pose fails
        PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.35,
          minPosePresenceConfidence: 0.35,
          minTrackingConfidence: 0.35,
        })
          .then((pose) => {
            if (cancelled) pose.close();
            else poseLandmarkerRef.current = pose;
          })
          .catch(() => {});

        setSystemStatus('ready');
      } catch (err) {
        console.warn('[Vision] MediaPipe initialization failed:', err);
        if (!cancelled) setSystemStatus('failed');
      }
    };

    void initModels();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      faceLandmarkerRef.current?.close();
      faceLandmarkerRef.current = null;
      poseLandmarkerRef.current?.close();
      poseLandmarkerRef.current = null;
    };
  }, [enabled]);

  // Main real-time inference loop
  useEffect(() => {
    if (!enabled) return;

    if (!lumaCanvasRef.current) {
      lumaCanvasRef.current = document.createElement('canvas');
    }

    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      rafRef.current = requestAnimationFrame(tick);

      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return;
      }

      const now = performance.now();
      if (now - lastInferTsRef.current < INFERENCE_INTERVAL_MS) return;
      lastInferTsRef.current = now;

      // Guarantee strictly monotonic timestamp for MediaPipe VIDEO mode
      const mpTs = Math.max(Math.round(now), lastMediaTsRef.current + 1);
      lastMediaTsRef.current = mpTs;

      const fl = faceLandmarkerRef.current;
      if (!fl) {
        // Even while MediaPipe loads, sample brightness
        if (now - lastLumaTsRef.current >= LUMA_INTERVAL_MS && lumaCanvasRef.current) {
          lastLumaTsRef.current = now;
          const luma = sampleFaceLuminance(video, lumaCanvasRef.current);
          lastLumaValRef.current = luma;
          setFaceMetrics((prev) => ({
            ...prev,
            lightingLuminance: luma,
            lightingOk: luma >= 40 && luma <= 235,
          }));
        }
        return;
      }

      try {
        const t0 = performance.now();
        const faceRaw = fl.detectForVideo(video, mpTs);
        const poseRaw = poseLandmarkerRef.current
          ? poseLandmarkerRef.current.detectForVideo(video, mpTs)
          : null;
        const latencyMs = performance.now() - t0;
        setInferenceLatencyMs(latencyMs);

        const hasFace = faceRaw.faceLandmarks.length > 0;
        const adaptedFace: FaceLandmarkResult | null = hasFace
          ? {
              landmarks: faceRaw.faceLandmarks.map((f) =>
                f.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z, visibility: lm.visibility }))
              ),
              blendshapes: faceRaw.faceBlendshapes?.[0]?.categories?.map((c) => ({
                categoryName: c.categoryName,
                score: c.score,
              })),
            }
          : null;

        const hasPose = Boolean(poseRaw && poseRaw.landmarks.length > 0);
        const adaptedPose: PoseLandmarkResult | null =
          hasPose && poseRaw
            ? {
                landmarks: poseRaw.landmarks.map((p) =>
                  p.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z, visibility: lm.visibility }))
                ),
              }
            : null;

        setFaceResult(adaptedFace);
        setPoseResult(adaptedPose);

        // Sample lighting luminance every 250ms (using detected face bbox when available)
        if (now - lastLumaTsRef.current >= LUMA_INTERVAL_MS && lumaCanvasRef.current) {
          lastLumaTsRef.current = now;
          lastLumaValRef.current = sampleFaceLuminance(
            video,
            lumaCanvasRef.current,
            adaptedFace?.landmarks[0]
          );
        }
        const lightingLuminance = lastLumaValRef.current;
        const lightingOk = lightingLuminance >= 40 && lightingLuminance <= 235;

        if (!hasFace || !adaptedFace) {
          prevHeadRef.current = null;
          setFaceMetrics((prev) => ({
            ...prev,
            faceDetected: false,
            eyeContact: false,
            eyeContactScore: 0,
            eyeContactPercent: Math.round(prev.eyeContactPercent * 0.8),
            focusScore: Math.round(prev.focusScore * 0.8),
            postureScore: Math.round(prev.postureScore * 0.85),
            composureScore: Math.round(prev.composureScore * 0.85),
            confidenceScore: Math.round(prev.confidenceScore * 0.8),
            excessiveMovement: false,
            lightingLuminance,
            lightingOk,
            faceCentered: false,
            statusNote: 'Face not detected — center yourself in frame',
          }));
          return;
        }

        const lms = adaptedFace.landmarks[0];
        const blendshapes = adaptedFace.blendshapes;

        // 1. Head pose + Focus + Framing
        const { yawDeg, pitchDeg, rollDeg } = computeHeadPose(lms);
        const { focusScore, faceCentered, centroid, faceWidth } = computeFocusScore(
          lms,
          yawDeg,
          pitchDeg,
          rollDeg
        );

        // 2. Eye contact alignment
        const eyeRes = computeEyeContactScore(lms, blendshapes, yawDeg, pitchDeg);

        // 3. Head stability & Shoulder posture
        let rawPosture = 96;
        if (prevHeadRef.current) {
          const dt = Math.max(16, now - prevHeadRef.current.ts);
          const dist = Math.hypot(centroid.x - prevHeadRef.current.x, centroid.y - prevHeadRef.current.y);
          // Normalize movement by face width & frame time so zoom distance doesn't skew
          const normalizedSpeed = (dist / faceWidth) / (dt / 100);
          if (normalizedSpeed > 0.22) {
            lastMovementSpikeTsRef.current = now;
          }
          rawPosture -= Math.min(45, Math.max(0, normalizedSpeed - 0.05) * 140);
        }
        prevHeadRef.current = { x: centroid.x, y: centroid.y, ts: now };

        const excessiveMovement = now - lastMovementSpikeTsRef.current < MOVEMENT_WINDOW_MS;
        if (excessiveMovement) rawPosture -= 18;
        rawPosture -= Math.max(0, Math.abs(rollDeg) - 8) * 1.8;

        // Combine shoulder symmetry when PoseLandmarker sees shoulders
        if (adaptedPose) {
          const poseLms = adaptedPose.landmarks[0];
          const ls = poseLms[POSE_LEFT_SHOULDER];
          const rs = poseLms[POSE_RIGHT_SHOULDER];
          if (ls && rs && (ls.visibility ?? 0) > 0.35 && (rs.visibility ?? 0) > 0.35) {
            const shoulderW = Math.max(0.1, Math.abs(rs.x - ls.x));
            const shoulderTilt = Math.abs(rs.y - ls.y) / shoulderW;
            rawPosture -= Math.max(0, shoulderTilt - 0.08) * 90;
          }
        }
        const instantPosture = clamp(Math.round(rawPosture));

        // 4. Facial Composure
        const instantComposure = computeComposureScore(blendshapes);

        setFaceMetrics((prev) => {
          const smooth = (prevVal: number, nextVal: number) =>
            prev.faceDetected ? Math.round(prevVal * (1 - EMA_ALPHA) + nextVal * EMA_ALPHA) : nextVal;

          const smoothedEye = smooth(prev.eyeContactPercent, eyeRes.score);
          const smoothedFocus = smooth(prev.focusScore, focusScore);
          const smoothedPosture = smooth(prev.postureScore, instantPosture);
          const smoothedComposure = smooth(prev.composureScore, instantComposure);

          const rawConfidence = clamp(
            Math.round(
              0.35 * smoothedEye +
                0.30 * smoothedPosture +
                0.25 * smoothedFocus +
                0.10 * smoothedComposure
            )
          );
          const smoothedConfidence = smooth(prev.confidenceScore, rawConfidence);

          let statusNote = 'Strong eye contact & steady posture';
          if (!lightingOk) {
            statusNote =
              lightingLuminance < 40
                ? 'Lighting too dark — face a light source'
                : 'Lighting overexposed — reduce glare';
          } else if (excessiveMovement) {
            statusNote = 'Excessive movement detected — hold steady';
          } else if (!eyeRes.inContact) {
            statusNote = 'Gaze shifted away — look toward camera';
          } else if (!faceCentered) {
            statusNote = 'Adjust framing — center face in view';
          } else if (smoothedConfidence >= 80) {
            statusNote = 'High confidence — poised and engaged';
          } else if (smoothedConfidence >= 60) {
            statusNote = 'Moderate composure — keep steady focus';
          }

          summaryRef.current.framesAnalyzed += 1;
          summaryRef.current.sumConfidence += smoothedConfidence;
          summaryRef.current.sumEyeContact += smoothedEye;
          summaryRef.current.sumFocus += smoothedFocus;
          summaryRef.current.sumPosture += smoothedPosture;

          return {
            faceDetected: true,
            eyeContact: eyeRes.inContact,
            eyeContactScore: eyeRes.score,
            eyeContactPercent: smoothedEye,
            focusScore: smoothedFocus,
            postureScore: smoothedPosture,
            composureScore: smoothedComposure,
            confidenceScore: smoothedConfidence,
            yawDeg,
            pitchDeg,
            rollDeg,
            excessiveMovement,
            lightingLuminance,
            lightingOk,
            faceCentered,
            statusNote,
          };
        });
      } catch (err) {
        console.warn('[Vision] Frame detection skipped:', err);
      }
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [enabled, videoRef]);

  const getSummary = useCallback((): SessionVisionSummary => {
    const s = summaryRef.current;
    if (s.framesAnalyzed === 0) {
      return { avgConfidence: 0, avgEyeContact: 0, avgFocus: 0, avgPosture: 0, framesAnalyzed: 0 };
    }
    return {
      avgConfidence: Math.round(s.sumConfidence / s.framesAnalyzed),
      avgEyeContact: Math.round(s.sumEyeContact / s.framesAnalyzed),
      avgFocus: Math.round(s.sumFocus / s.framesAnalyzed),
      avgPosture: Math.round(s.sumPosture / s.framesAnalyzed),
      framesAnalyzed: s.framesAnalyzed,
    };
  }, []);

  return {
    faceMetrics,
    systemStatus,
    inferenceLatencyMs,
    faceResult,
    poseResult,
    getSummary,
  };
}

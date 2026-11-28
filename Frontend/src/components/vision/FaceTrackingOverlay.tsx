/**
 * FaceTrackingOverlay.tsx — Real-time MediaPipe Face Mesh Canvas Overlay.
 *
 * Uses @mediapipe/tasks-vision FaceLandmarker canonical FACE_LANDMARKS_TESSELATION
 * so the full triangulated green wireframe mesh + blue landmark nodes + iris rings
 * align pixel-for-pixel over the live video feed (respecting object-cover & mirroring).
 */

import React, { useEffect, useRef, useState } from 'react';
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import type { FaceLandmarkResult, PoseLandmarkResult, NormalizedLandmark } from '../../types/vision';

export interface FaceTrackingOverlayProps {
  faceResult: FaceLandmarkResult | null;
  poseResult?: PoseLandmarkResult | null;
  videoEl: HTMLVideoElement | null;
  mirrored?: boolean;
  compact?: boolean;
}

interface Projection {
  offsetX: number;
  offsetY: number;
  drawW: number;
  drawH: number;
}

function getCoverProjection(
  canvasW: number,
  canvasH: number,
  videoW: number,
  videoH: number
): Projection {
  if (videoW <= 0 || videoH <= 0) {
    return { offsetX: 0, offsetY: 0, drawW: canvasW, drawH: canvasH };
  }
  const videoAspect = videoW / videoH;
  const boxAspect = canvasW / canvasH;
  if (videoAspect > boxAspect) {
    const drawH = canvasH;
    const drawW = canvasH * videoAspect;
    return { offsetX: (canvasW - drawW) / 2, offsetY: 0, drawW, drawH };
  }
  const drawW = canvasW;
  const drawH = canvasW / videoAspect;
  return { offsetX: 0, offsetY: (canvasH - drawH) / 2, drawW, drawH };
}

function projectPoint(lm: NormalizedLandmark, proj: Projection): [number, number] {
  return [proj.offsetX + lm.x * proj.drawW, proj.offsetY + lm.y * proj.drawH];
}

function strokeConnections(
  ctx: CanvasRenderingContext2D,
  lms: NormalizedLandmark[],
  connections: Array<{ start: number; end: number }>,
  proj: Projection,
  strokeStyle: string,
  lineWidth: number
) {
  ctx.beginPath();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  for (let i = 0; i < connections.length; i++) {
    const conn = connections[i];
    const a = lms[conn.start];
    const b = lms[conn.end];
    if (!a || !b) continue;
    const [ax, ay] = projectPoint(a, proj);
    const [bx, by] = projectPoint(b, proj);
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
  }
  ctx.stroke();
}

function drawFaceMesh(
  ctx: CanvasRenderingContext2D,
  lms: NormalizedLandmark[],
  proj: Projection,
  compact: boolean
) {
  // 1. Full 468-landmark triangulated tessellation mesh (vibrant green wireframe)
  strokeConnections(
    ctx,
    lms,
    FaceLandmarker.FACE_LANDMARKS_TESSELATION,
    proj,
    'rgba(0, 255, 68, 0.72)',
    compact ? 0.45 : 0.68
  );

  // 2. Key anatomical contours (eyes, eyebrows, lips, face oval) slightly brighter
  const contourSets = [
    FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
    FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
    FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
    FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW,
    FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW,
    FaceLandmarker.FACE_LANDMARKS_LIPS,
  ];
  contourSets.forEach((set) => {
    strokeConnections(ctx, lms, set, proj, 'rgba(34, 255, 110, 0.92)', compact ? 0.75 : 1.05);
  });

  // 3. Landmark vertex nodes — bright blue dots with crisp center pinpoint
  const dotRadius = compact ? 0.9 : 1.35;
  const maxPts = Math.min(468, lms.length);
  ctx.fillStyle = '#0066FF';
  ctx.beginPath();
  for (let i = 0; i < maxPts; i++) {
    const [x, y] = projectPoint(lms[i], proj);
    ctx.moveTo(x + dotRadius, y);
    ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
  }
  ctx.fill();

  if (!compact) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    for (let i = 0; i < maxPts; i++) {
      const [x, y] = projectPoint(lms[i], proj);
      ctx.moveTo(x + 0.45, y);
      ctx.arc(x, y, 0.45, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

function drawIrisRings(
  ctx: CanvasRenderingContext2D,
  lms: NormalizedLandmark[],
  proj: Projection,
  compact: boolean
) {
  if (lms.length < 478) return;

  const drawEye = (centerIdx: number, startIdx: number) => {
    const c = lms[centerIdx];
    if (!c) return;
    const [cx, cy] = projectPoint(c, proj);
    let r = 0;
    for (let i = startIdx + 1; i < startIdx + 5; i++) {
      const p = lms[i];
      if (!p) continue;
      const [px, py] = projectPoint(p, proj);
      r = Math.max(r, Math.hypot(px - cx, py - cy));
    }
    r = Math.max(r, compact ? 2.5 : 4);

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
    ctx.lineWidth = compact ? 1 : 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.5, r * 0.28), 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
  };

  drawEye(468, 468);
  drawEye(473, 473);
}

export const FaceTrackingOverlay = React.memo(function FaceTrackingOverlay({
  faceResult,
  videoEl,
  mirrored = true,
  compact = false,
}: FaceTrackingOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });

  // Keep canvas bitmap matched to rendered CSS dimensions
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const syncSize = () => {
      const rect = parent.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      setCanvasSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  // Draw landmarks every time detection updates or container resizes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (parent) {
      const rect = parent.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    }

    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx || w <= 0 || h <= 0) return;

    ctx.clearRect(0, 0, w, h);

    if (faceResult && faceResult.landmarks.length > 0) {
      const lms = faceResult.landmarks[0];
      const vw = videoEl?.videoWidth ?? 0;
      const vh = videoEl?.videoHeight ?? 0;
      const proj = getCoverProjection(w, h, vw, vh);
      drawFaceMesh(ctx, lms, proj, compact);
      drawIrisRings(ctx, lms, proj, compact);
    }
  }, [faceResult, videoEl, compact, canvasSize]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`absolute inset-0 w-full h-full pointer-events-none z-10 ${
        mirrored ? '-scale-x-100' : ''
      }`}
    />
  );
});

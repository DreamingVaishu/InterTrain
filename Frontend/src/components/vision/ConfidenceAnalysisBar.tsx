/**
 * ConfidenceAnalysisBar.tsx — Live Confidence Meter & Behavioural Vision Analysis.
 *
 * Displays accurate real-time percentages from MediaPipe face/iris/pose landmarks:
 *  - Confidence Meter (%)
 *  - Eye Contact (%)
 *  - Focus & Framing (%)
 *  - Posture Stability (%)
 */

import React from 'react';
import { Eye, Activity, ShieldCheck, Sun, AlertTriangle } from 'lucide-react';
import type { FaceMetrics, SystemStatus } from '../../types/vision';

interface ConfidenceAnalysisBarProps {
  faceMetrics: FaceMetrics;
  systemStatus: SystemStatus;
  latencyMs?: number;
  cameraEnabled: boolean;
  compact?: boolean;
}

function getScoreColor(score: number) {
  if (score >= 75) return { text: 'text-emerald-600', bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  if (score >= 50) return { text: 'text-amber-600', bar: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700 border-amber-200' };
  return { text: 'text-red-600', bar: 'bg-red-500', badge: 'bg-red-50 text-red-700 border-red-200' };
}

export const ConfidenceAnalysisBar: React.FC<ConfidenceAnalysisBarProps> = ({
  faceMetrics,
  systemStatus,
  latencyMs,
  cameraEnabled,
  compact = false,
}) => {
  const confidence = cameraEnabled ? faceMetrics.confidenceScore : 0;
  const eyePct = cameraEnabled ? faceMetrics.eyeContactPercent : 0;
  const focusPct = cameraEnabled ? faceMetrics.focusScore : 0;
  const posturePct = cameraEnabled ? faceMetrics.postureScore : 0;

  const confTheme = getScoreColor(confidence);
  const confLabel = !cameraEnabled
    ? 'Camera Off'
    : systemStatus === 'initializing'
    ? 'Loading Vision...'
    : !faceMetrics.faceDetected
    ? 'No Face'
    : confidence >= 75
    ? 'High Confidence'
    : confidence >= 50
    ? 'Moderate'
    : 'Low Engagement';

  if (compact) {
    return (
      <div className="bg-[#0E131F] border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              cameraEnabled && faceMetrics.faceDetected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
            }`}
          />
          <span className="text-slate-300 font-semibold">Confidence</span>
          <span className="text-white font-black">{confidence}%</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span>Eye: <strong className="text-slate-200">{eyePct}%</strong></span>
          <span>Focus: <strong className="text-slate-200">{focusPct}%</strong></span>
          <span>Posture: <strong className="text-slate-200">{posturePct}%</strong></span>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 px-4 py-3 shadow-xs flex flex-wrap lg:flex-nowrap items-center justify-between gap-4">
      {/* Left: Primary Confidence Meter with Exact Percentage */}
      <div className="flex items-center gap-3.5 min-w-[210px]">
        <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
          <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48">
            <circle cx="24" cy="24" r="20" fill="none" stroke="#E2E8F0" strokeWidth="4.5" />
            <circle
              cx="24"
              cy="24"
              r="20"
              fill="none"
              stroke={confidence >= 75 ? '#10b981' : confidence >= 50 ? '#f59e0b' : '#ef4444'}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 20}
              strokeDashoffset={2 * Math.PI * 20 * (1 - confidence / 100)}
              className="transition-all duration-300"
            />
          </svg>
          <span className="absolute text-xs font-black text-slate-900">{confidence}%</span>
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-900">Confidence Meter</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${confTheme.badge}`}>
              {confLabel}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 truncate mt-0.5 flex items-center gap-1">
            {faceMetrics.excessiveMovement || (!faceMetrics.lightingOk && cameraEnabled && faceMetrics.faceDetected) ? (
              <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
            ) : (
              <ShieldCheck className="w-3 h-3 text-blue-600 shrink-0" />
            )}
            <span className="truncate">
              {!cameraEnabled
                ? 'Enable camera for live behavioural confidence analysis'
                : systemStatus === 'initializing'
                ? 'Loading MediaPipe face & iris tracking...'
                : systemStatus === 'failed'
                ? 'Vision model unavailable'
                : faceMetrics.statusNote}
            </span>
          </p>
        </div>
      </div>

      {/* Middle: 3 Accurate Live Breakdown Metrics */}
      <div className="flex-1 grid grid-cols-3 gap-3 min-w-[280px]">
        {/* Eye Contact % */}
        <div className="bg-slate-50/90 border border-slate-200/70 rounded-xl px-3 py-2 space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-600 flex items-center gap-1">
              <Eye className="w-3 h-3 text-blue-600" />
              Eye Contact
            </span>
            <span className="font-extrabold text-slate-900">{eyePct}%</span>
          </div>
          <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${getScoreColor(eyePct).bar}`}
              style={{ width: `${eyePct}%` }}
            />
          </div>
        </div>

        {/* Focus & Framing % */}
        <div className="bg-slate-50/90 border border-slate-200/70 rounded-xl px-3 py-2 space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-600 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-indigo-600" />
              Focus Score
            </span>
            <span className="font-extrabold text-slate-900">{focusPct}%</span>
          </div>
          <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${getScoreColor(focusPct).bar}`}
              style={{ width: `${focusPct}%` }}
            />
          </div>
        </div>

        {/* Posture Stability % */}
        <div className="bg-slate-50/90 border border-slate-200/70 rounded-xl px-3 py-2 space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-600 flex items-center gap-1">
              <Activity className="w-3 h-3 text-emerald-600" />
              Stability
            </span>
            <span className="font-extrabold text-slate-900">{posturePct}%</span>
          </div>
          <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${getScoreColor(posturePct).bar}`}
              style={{ width: `${posturePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Right: Lighting & MediaPipe Status */}
      <div className="hidden xl:flex flex-col items-end gap-1 shrink-0 text-[10px] font-semibold">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${
            !cameraEnabled
              ? 'bg-slate-100 text-slate-500 border-slate-200'
              : faceMetrics.lightingOk
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-700 border-amber-200'
          }`}
        >
          <Sun className="w-3 h-3" />
          {!cameraEnabled
            ? 'Lighting —'
            : faceMetrics.lightingOk
            ? `Lighting Good (${faceMetrics.lightingLuminance})`
            : `Lighting Low (${faceMetrics.lightingLuminance})`}
        </span>
        <span className="text-slate-400 font-mono">
          {systemStatus === 'ready'
            ? `MediaPipe Live · ${Math.round(latencyMs || 0)}ms`
            : systemStatus === 'initializing'
            ? 'MediaPipe Loading…'
            : 'MediaPipe Standby'}
        </span>
      </div>
    </div>
  );
};

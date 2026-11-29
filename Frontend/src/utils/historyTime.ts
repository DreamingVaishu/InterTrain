import type { AttemptReview } from '../types';

/**
 * Formats an exact duration in seconds into a readable duration string (e.g. "43s", "4m 18s", "1h 5m").
 */
export function formatElapsedDuration(totalSeconds?: number | null): string {
  if (typeof totalSeconds !== 'number' || !Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return '—';
  }
  const rounded = Math.max(0, Math.round(totalSeconds));
  if (rounded === 0) return '< 1s';
  if (rounded < 60) return `${rounded}s`;

  const hours = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;

  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

/**
 * Computes elapsed seconds from ISO timestamps (started_at -> completed_at).
 */
export function computeDurationSeconds(
  startedAt?: string | null,
  completedAt?: string | null
): number | null {
  if (!startedAt || !completedAt) return null;
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(completedAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }
  return Math.round((endMs - startMs) / 1000);
}

/**
 * Parses a timestamp from either numeric epoch ms, ISO date string, or readable date label.
 */
export function parseHistoryTimestamp(
  attemptOrDate?: Pick<AttemptReview, 'timestamp' | 'date'> | string | null
): number {
  if (!attemptOrDate) return 0;

  if (typeof attemptOrDate === 'object') {
    if (typeof attemptOrDate.timestamp === 'number' && Number.isFinite(attemptOrDate.timestamp) && attemptOrDate.timestamp > 0) {
      return attemptOrDate.timestamp;
    }
    return parseHistoryTimestamp(attemptOrDate.date);
  }

  const raw = attemptOrDate.trim();
  if (!raw) return 0;
  if (/^today$/i.test(raw)) return Date.now();
  if (/^yesterday$/i.test(raw)) return Date.now() - 86_400_000;

  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Formats a timestamp or date string into an accurate local date + time label:
 * e.g. "Today, 6:48 PM", "Yesterday, 9:29 PM", or "28 Nov 2026, 9:29 PM".
 */
export function formatHistoryDateTime(
  timestamp?: number | string | null,
  fallbackDate?: string
): string {
  let ms = 0;
  if (typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0) {
    ms = timestamp;
  } else if (typeof timestamp === 'string' && timestamp.trim()) {
    ms = parseHistoryTimestamp(timestamp);
  } else if (fallbackDate) {
    // Only parse fallback if it isn't a stale static 'Today' label without an epoch timestamp
    if (!/^today$/i.test(fallbackDate.trim())) {
      ms = parseHistoryTimestamp(fallbackDate);
    }
  }

  if (!ms) {
    return fallbackDate?.trim() || 'Recorded';
  }

  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) {
    return fallbackDate?.trim() || 'Recorded';
  }

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / 86_400_000);

  const hasExplicitTime =
    (typeof timestamp === 'number' && timestamp > 0) ||
    (typeof timestamp === 'string' && /T\d{2}:\d{2}|:\d{2}/.test(timestamp)) ||
    (Boolean(fallbackDate) && /:\d{2}/.test(fallbackDate || ''));

  const timePart = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  if (dayDiff === 0) {
    return hasExplicitTime ? `Today, ${timePart}` : 'Today';
  }
  if (dayDiff === 1) {
    return hasExplicitTime ? `Yesterday, ${timePart}` : 'Yesterday';
  }

  const datePart = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return hasExplicitTime ? `${datePart}, ${timePart}` : datePart;
}

/**
 * Formats an exact full local timestamp for hover tooltips.
 */
export function formatExactDateTimeTooltip(
  timestamp?: number | string | null,
  fallbackDate?: string
): string {
  const ms =
    typeof timestamp === 'number' && timestamp > 0
      ? timestamp
      : typeof timestamp === 'string'
      ? parseHistoryTimestamp(timestamp)
      : fallbackDate && !/^today$/i.test(fallbackDate.trim())
      ? parseHistoryTimestamp(fallbackDate)
      : 0;

  if (!ms) return fallbackDate || '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return fallbackDate || '';

  return d.toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

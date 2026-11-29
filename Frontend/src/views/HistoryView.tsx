import React, { useState, useEffect, useMemo } from 'react';
import {
  History,
  Search,
  Calendar,
  Clock,
  ArrowRight,
  Filter,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { HistoryFolder, AttemptReview } from '../types';
import {
  listLiveInterviewSessions,
  type BackendSessionSummary,
} from '../services/liveInterview';
import {
  generateAutoHistoryTitle,
  getCustomHistoryTitlesMap,
  isGenericHistoryTitle,
  resolveAttemptTitle,
} from '../utils/historyTitle';
import {
  computeDurationSeconds,
  formatElapsedDuration,
  formatExactDateTimeTooltip,
  formatHistoryDateTime,
  parseHistoryTimestamp,
} from '../utils/historyTime';

interface HistoryViewProps {
  folders: HistoryFolder[];
  onSelectFolder: (folderId: string, attemptNumber?: number, historyId?: string) => void;
  onSelectBackendSession?: (sectionId: string, historyId: string) => void;
  onStartPractice: () => void;
  onRenameHistoryItem?: (
    id: string,
    newTitle: string,
    folderId?: string,
    attemptNumber?: number,
    sectionId?: string
  ) => void;
}

interface FlattenedAttempt {
  historyId: string;
  folderId: string;
  folderTitle: string;
  backendSectionId?: string;
  displayTitle: string;
  attempt: AttemptReview;
}

export function HistoryView({
  folders,
  onSelectFolder,
  onSelectBackendSession,
  onStartPractice,
  onRenameHistoryItem,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [backendSessions, setBackendSessions] = useState<BackendSessionSummary[]>([]);
  const [customTitlesVersion, setCustomTitlesVersion] = useState(0);

  useEffect(() => {
    let active = true;
    listLiveInterviewSessions()
      .then((data) => {
        if (active && Array.isArray(data)) {
          setBackendSessions(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [folders]);

  useEffect(() => {
    const onRenamed = () => setCustomTitlesVersion((v) => v + 1);
    window.addEventListener('intertrain-history-renamed', onRenamed);
    return () => window.removeEventListener('intertrain-history-renamed', onRenamed);
  }, []);

  // Gather all attempts across local folders + disk-recorded backend sessions
  const allAttempts: FlattenedAttempt[] = useMemo(() => {
    const customTitles = getCustomHistoryTitlesMap();
    const list: FlattenedAttempt[] = [];
    const seenSectionIds = new Set<string>();

    folders.forEach((folder) => {
      folder.attempts.forEach((attempt) => {
        if (attempt.sectionId) {
          seenSectionIds.add(attempt.sectionId);
        }
        const historyId = `attempt-${folder.id}-${attempt.attemptNumber}`;
        list.push({
          historyId,
          folderId: folder.id,
          folderTitle: folder.title,
          displayTitle: resolveAttemptTitle(attempt, folder.id, folder.title, customTitles),
          attempt,
        });
      });
    });

    backendSessions.forEach((sess) => {
      if (!sess.section_id || seenSectionIds.has(sess.section_id)) return;
      const historyId = `sess-${sess.section_id}`;
      const subj = sess.subject || 'Technical Interview';
      const folderId = subj.toLowerCase().includes('devops')
        ? 'devops'
        : subj.toLowerCase().includes('backend')
        ? 'backend'
        : subj.toLowerCase().includes('data')
        ? 'data-manager'
        : subj.toLowerCase().includes('ai')
        ? 'ai-ml'
        : 'ui-ux';

      const rawIso = sess.completed_at || sess.started_at;
      const ts = parseHistoryTimestamp(rawIso);
      const parsedDate = formatHistoryDateTime(ts || rawIso);
      const durationSecs =
        typeof sess.duration_seconds === 'number'
          ? sess.duration_seconds
          : computeDurationSeconds(sess.started_at, sess.completed_at);
      const durationLabel =
        durationSecs !== null ? formatElapsedDuration(durationSecs) : 'In progress';
      const score = typeof sess.overall_score === 'number' ? sess.overall_score : 0;

      const autoTitle =
        sess.session_title && !isGenericHistoryTitle(sess.session_title, subj)
          ? sess.session_title
          : generateAutoHistoryTitle({ role: subj, folderTitle: subj });
      const resolvedTitle = customTitles[historyId]?.trim() || autoTitle;

      list.push({
        historyId,
        folderId,
        folderTitle: subj,
        backendSectionId: sess.section_id,
        displayTitle: resolvedTitle,
        attempt: {
          attemptNumber: 1,
          date: parsedDate,
          timestamp: ts,
          sectionId: sess.section_id,
          duration: durationLabel,
          role: subj,
          title: resolvedTitle,
          questions: [],
          finalSummary:
            sess.status === 'completed'
              ? `Completed ${sess.current_round || 1}-round recorded interview session.`
              : `Recorded live interview session (Round ${sess.current_round || 1} of 5).`,
          tips: [],
          metrics: {
            confidence: score,
            technicalAccuracy: score,
            conciseness: score,
            overallScore: score,
          },
        },
      });
    });

    return list.sort((a, b) => {
      const tsA = parseHistoryTimestamp(a.attempt);
      const tsB = parseHistoryTimestamp(b.attempt);
      if (tsA !== tsB) return tsB - tsA;
      return b.attempt.attemptNumber - a.attempt.attemptNumber;
    });
  }, [folders, backendSessions, customTitlesVersion]);

  // Filtered attempts
  const filteredAttempts = useMemo(() => {
    return allAttempts.filter(({ folderId, folderTitle, displayTitle, attempt }) => {
      if (selectedFilter !== 'all' && folderId !== selectedFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const titleMatch = displayTitle.toLowerCase().includes(q);
        const roleMatch = (attempt.role || '').toLowerCase().includes(q);
        return (
          folderTitle.toLowerCase().includes(q) ||
          titleMatch ||
          roleMatch ||
          attempt.finalSummary.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allAttempts, selectedFilter, searchQuery]);

  // Calculate high-level summary metrics
  const totalAttempts = allAttempts.length;
  const averageScore = totalAttempts > 0
    ? Math.round(
        allAttempts.reduce((acc, curr) => acc + curr.attempt.metrics.overallScore, 0) /
          totalAttempts
      )
    : 0;

  const highestScore = totalAttempts > 0
    ? Math.max(...allAttempts.map((a) => a.attempt.metrics.overallScore))
    : 0;

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 pb-16">
      {/* ── TOP HEADER BAR ── */}
      <header className="sticky top-0 z-20 bg-[#F4F6F9]/90 backdrop-blur-md px-6 lg:px-10 py-4 flex items-center justify-between gap-4 border-b border-slate-200/80">
        <div className="relative flex-1 max-w-2xl">
          <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search interview history by role, topic, or feedback..."
            className="w-full bg-white text-slate-800 placeholder-slate-400 text-sm pl-11 pr-4 py-2.5 rounded-2xl border border-slate-200/90 shadow-xs focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10 transition-all"
          />
        </div>
      </header>

      {/* ── MAIN HISTORY CONTAINER ── */}
      <main className="px-6 lg:px-10 py-8 lg:py-10 space-y-7 max-w-7xl mx-auto">
        {/* Top Header Card */}
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 md:p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="flex items-center gap-2.5 mb-1.5">
                <div className="w-9 h-9 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                  <History className="w-5 h-5" />
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                  Interview History
                </h1>
              </div>
              <p className="text-sm text-slate-500">
                Review past mock interviews, evaluation transcripts, and AI assessment metrics.
              </p>
            </div>

            {/* Quick Summary Badges */}
            <div className="flex items-center gap-3">
              <div className="px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200/80 text-center min-w-[100px]">
                <span className="text-xs font-semibold text-slate-500 block">
                  Total Sessions
                </span>
                <span className="text-xl font-black text-slate-900">
                  {totalAttempts}
                </span>
              </div>

              <div className="px-4 py-3 rounded-2xl bg-blue-50 border border-blue-100 text-center min-w-[100px]">
                <span className="text-xs font-semibold text-blue-600 block">
                  Avg. Score
                </span>
                <span className="text-xl font-black text-blue-700">
                  {averageScore}%
                </span>
              </div>

              <div className="px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-100 text-center min-w-[100px]">
                <span className="text-xs font-semibold text-emerald-600 block">
                  Best Score
                </span>
                <span className="text-xl font-black text-emerald-700">
                  {highestScore}%
                </span>
              </div>
            </div>
          </div>

          {/* Filter Pills Row */}
          <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 mr-2 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              Filter by Track:
            </span>
            <button
              onClick={() => setSelectedFilter('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                selectedFilter === 'all'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All Tracks ({allAttempts.length})
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                onClick={() => setSelectedFilter(folder.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  selectedFilter === folder.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {folder.title} ({folder.attempts.length})
              </button>
            ))}
          </div>
        </div>

        {/* List of Interview Attempts */}
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base font-bold text-slate-800">
              Completed Interview Rounds ({filteredAttempts.length})
            </h2>
          </div>

          {filteredAttempts.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center flex flex-col items-center justify-center gap-4">
              <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                <History className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">No interview history found</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  Complete a live interview or practice session to review your AI evaluations, scores, and performance feedback here.
                </p>
              </div>
              <button
                onClick={onStartPractice}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all cursor-pointer shadow-sm"
              >
                Start Your First Interview
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {filteredAttempts.map(({ historyId, folderId, folderTitle, backendSectionId, displayTitle, attempt }) => {
                const isEditing = editingKey === historyId;

                return (
                  <div
                    key={historyId}
                    className="bg-white rounded-2xl border border-slate-200/90 hover:border-blue-400 shadow-xs hover:shadow-md transition-all p-5 flex flex-col md:flex-row md:items-center justify-between gap-5 group"
                  >
                    {/* Left Info */}
                    <div className="space-y-2 min-w-0 flex-1 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                          {backendSectionId ? 'Recorded Session' : `Attempt #${attempt.attemptNumber}`}
                        </span>
                        <span
                          className="text-xs text-slate-500 flex items-center gap-1 font-medium"
                          title={formatExactDateTimeTooltip(attempt.timestamp, attempt.date)}
                        >
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {formatHistoryDateTime(attempt.timestamp, attempt.date)}
                        </span>
                        {attempt.duration && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="text-xs text-slate-500 flex items-center gap-1 font-medium">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              {attempt.duration}
                            </span>
                          </>
                        )}
                        <span className="text-slate-300">·</span>
                        <span className="text-xs font-semibold text-blue-600">
                          {folderTitle}
                        </span>
                      </div>

                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const trimmed = editTitle.trim();
                            if (trimmed && onRenameHistoryItem) {
                              onRenameHistoryItem(
                                historyId,
                                trimmed,
                                backendSectionId ? undefined : folderId,
                                backendSectionId ? undefined : attempt.attemptNumber,
                                backendSectionId || attempt.sectionId
                              );
                              setCustomTitlesVersion((v) => v + 1);
                            }
                            setEditingKey(null);
                          }}
                          className="flex items-center gap-2 mt-1 w-full"
                        >
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setEditingKey(null);
                            }}
                            autoFocus
                            className="flex-1 min-w-[240px] text-base sm:text-lg font-bold text-slate-900 px-3 py-1.5 rounded-xl border border-blue-500 focus:outline-none ring-2 ring-blue-500/20 bg-white"
                          />
                          <button
                            type="submit"
                            className="p-2 rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer shrink-0"
                            title="Save title (Enter)"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingKey(null)}
                            className="p-2 rounded-xl text-slate-500 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer shrink-0"
                            title="Cancel (Esc)"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-start gap-2.5 group/title">
                          <h3
                            onDoubleClick={() => {
                              if (!onRenameHistoryItem) return;
                              setEditingKey(historyId);
                              setEditTitle(displayTitle);
                            }}
                            className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-snug group-hover:text-blue-600 transition-colors"
                          >
                            {displayTitle}
                          </h3>
                          {onRenameHistoryItem && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingKey(historyId);
                                setEditTitle(displayTitle);
                              }}
                              className="mt-0.5 p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-all cursor-pointer shrink-0"
                              title="Rename interview title"
                              aria-label="Rename interview title"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {attempt.finalSummary}
                      </p>

                      {/* Performance Indicators */}
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500">
                        <span className="flex items-center gap-1">
                          <span className="font-semibold text-slate-700">Confidence:</span> {attempt.metrics.confidence}%
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="flex items-center gap-1">
                          <span className="font-semibold text-slate-700">Tech Accuracy:</span> {attempt.metrics.technicalAccuracy}%
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="flex items-center gap-1">
                          <span className="font-semibold text-slate-700">Conciseness:</span> {attempt.metrics.conciseness}%
                        </span>
                      </div>
                    </div>

                    {/* Right Score & Action */}
                    <div className="flex items-center gap-4 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                      {/* Overall Score Badge */}
                      <div className="text-center px-4 py-2 rounded-xl border bg-slate-50 border-slate-200">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                          Score
                        </span>
                        <span className="text-xl font-black text-slate-900">
                          {attempt.metrics.overallScore}%
                        </span>
                      </div>

                      {/* Review Action */}
                      <button
                        type="button"
                        onClick={() => {
                          if (backendSectionId && onSelectBackendSession) {
                            onSelectBackendSession(backendSectionId, historyId);
                          } else {
                            onSelectFolder(folderId, attempt.attemptNumber, historyId);
                          }
                        }}
                        className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-blue-600 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer group-hover:bg-blue-600"
                      >
                        <span>View Review</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

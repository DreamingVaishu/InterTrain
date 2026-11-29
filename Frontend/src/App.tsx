import { useState, useEffect } from 'react';
import { Menu } from 'lucide-react';
import { NavTab, HistoryFolder, PracticeTrack, QuestionResponse, AttemptReview, InterviewConfig, SpeechAnalytics, VisionAnalytics } from './types';
import { INITIAL_FOLDERS, PRACTICE_TRACKS } from './data/mockData';
import { Sidebar } from './components/Sidebar';
import { HomeView } from './views/HomeView';
import { PracticesView } from './views/PracticesView';
import { AttemptReviewView } from './views/AttemptReviewView';
import { LivePracticeView } from './views/LivePracticeView';
import { InterviewSetupView } from './views/InterviewSetupView';
import { AnalyticsView } from './views/AnalyticsView';
import { BestPracticesView } from './views/BestPracticesView';
import { HistoryView } from './views/HistoryView';
import { SettingsModal } from './components/SettingsModal';
import { ProfileView } from './views/ProfileView';
import LoginPage, { UserAuthData } from './views/auth/LoginPage';
import { generateSessionId, extractSessionIdFromUrl } from './utils/session';
import { getLiveInterviewSection, renameLiveInterviewSection, type InterviewEvaluation } from './services/liveInterview';
import { generateAutoHistoryTitle, getCustomHistoryTitlesMap, isGenericHistoryTitle } from './utils/historyTitle';
import { computeDurationSeconds, formatElapsedDuration, formatHistoryDateTime } from './utils/historyTime';

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserAuthData | null>(() => {
    const saved = localStorage.getItem('intertrain_user');
    if (saved) {
      try {
        const u = JSON.parse(saved);
        if (u && typeof u.name === 'string' && (u.name.includes('(') || u.name === 'Developer')) {
          u.name = 'Developer';
          u.email = 'developer@intertrain.io';
          localStorage.setItem('intertrain_user', JSON.stringify(u));
        }
        return u;
      } catch {
        return null;
      }
    }
    return null;
  });

  // Track the active 19-digit Section/Session ID for backend integration (e.g. 2567837851963606030)
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => extractSessionIdFromUrl());

  // Configuration selected in setup view (camera & mic access)
  const [interviewConfig, setInterviewConfig] = useState<InterviewConfig | null>(null);

  const [currentTab, setCurrentTab] = useState<NavTab>(() => {
    const initialSession = extractSessionIdFromUrl();
    return initialSession ? 'practice-setup' : 'home';
  });
  const [folders, setFolders] = useState<HistoryFolder[]>(() => {
    const customTitles = getCustomHistoryTitlesMap();
    const upgradeFolder = (folder: HistoryFolder): HistoryFolder => {
      const seedFolder = INITIAL_FOLDERS.find((s) => s.id === folder.id);
      return {
        ...folder,
        attempts: folder.attempts.map((att) => {
          const attemptKey = `attempt-${folder.id}-${att.attemptNumber}`;
          if (customTitles[attemptKey]?.trim()) {
            return { ...att, title: customTitles[attemptKey].trim() };
          }
          if (att.title && !isGenericHistoryTitle(att.title, folder.title, att.role)) {
            return att;
          }
          const seedAtt = seedFolder?.attempts.find((sa) => sa.attemptNumber === att.attemptNumber);
          const upgradedTitle =
            seedAtt && !isGenericHistoryTitle(seedAtt.title, folder.title, att.role)
              ? seedAtt.title
              : generateAutoHistoryTitle({
                  role: att.role,
                  folderTitle: folder.title,
                  questions: att.questions,
                  codeProblem: att.codeProblem,
                  language: att.language,
                  finalSummary: att.finalSummary,
                });
          return { ...att, title: upgradedTitle };
        }),
      };
    };

    const saved = localStorage.getItem('intertrain_folders');
    if (saved) {
      try {
        const parsed: HistoryFolder[] = JSON.parse(saved);
        const merged = INITIAL_FOLDERS.map((initF) => {
          const found = parsed.find((p) => p.id === initF.id);
          if (!found) return upgradeFolder(initF);
          if (found.attempts.length < initF.attempts.length) {
            return upgradeFolder(initF);
          }
          return upgradeFolder(found);
        });
        const extraFolders = parsed
          .filter((p) => !INITIAL_FOLDERS.some((initF) => initF.id === p.id))
          .map(upgradeFolder);
        return [...merged, ...extraFolders];
      } catch {
        return INITIAL_FOLDERS;
      }
    }
    return INITIAL_FOLDERS;
  });

  const [selectedFolderId, setSelectedFolderId] = useState<string>('devops');
  const [selectedAttemptNumber, setSelectedAttemptNumber] = useState<number | undefined>(undefined);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [selectedBackendFolder, setSelectedBackendFolder] = useState<HistoryFolder | null>(null);
  const [activeTrack, setActiveTrack] = useState<PracticeTrack>(PRACTICE_TRACKS[0]);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Adjustable sidebar width (persisted in localStorage, default 260px)
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = localStorage.getItem('intertrain_sidebar_width');
    if (saved) {
      const num = parseInt(saved, 10);
      if (!isNaN(num) && num >= 200 && num <= 480) {
        return num;
      }
    }
    return 260;
  });

  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024;
    }
    return true;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleSidebarWidthChange = (newWidth: number) => {
    setSidebarWidth(newWidth);
    localStorage.setItem('intertrain_sidebar_width', newWidth.toString());
  };

  const handleRenameHistoryItem = (
    historyId: string,
    newTitle: string,
    folderId?: string,
    attemptNumber?: number,
    explicitSectionId?: string
  ) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;

    let linkedSectionId =
      explicitSectionId ||
      (historyId.startsWith('sess-') ? historyId.slice(5) : undefined);

    if (!linkedSectionId && folderId && attemptNumber !== undefined) {
      const targetFolder = folders.find((f) => f.id === folderId);
      const targetAttempt = targetFolder?.attempts.find(
        (a) => a.attemptNumber === attemptNumber
      );
      linkedSectionId = targetAttempt?.sectionId;
    }

    // 1. Update folders state (preserve role metadata, only rename title)
    if (folderId && attemptNumber !== undefined) {
      setFolders((prevFolders) =>
        prevFolders.map((folder) => {
          if (folder.id !== folderId) return folder;
          return {
            ...folder,
            attempts: folder.attempts.map((attempt) =>
              attempt.attemptNumber === attemptNumber
                ? { ...attempt, title: trimmed }
                : attempt
            ),
          };
        })
      );
    }

    // 2. Sync open backend review folder if active
    setSelectedBackendFolder((prev) => {
      if (!prev) return prev;
      const matchesBackend =
        (linkedSectionId && prev.id === `backend-${linkedSectionId}`) ||
        prev.attempts.some((a) => a.sectionId && a.sectionId === linkedSectionId);
      if (!matchesBackend) return prev;
      return {
        ...prev,
        attempts: prev.attempts.map((a) => ({ ...a, title: trimmed })),
      };
    });

    // 3. Persist in custom history titles dictionary
    try {
      const currentOverrides = JSON.parse(
        localStorage.getItem('intertrain_custom_history_titles') || '{}'
      );
      currentOverrides[historyId] = trimmed;
      if (linkedSectionId) {
        currentOverrides[`sess-${linkedSectionId}`] = trimmed;
      }
      localStorage.setItem('intertrain_custom_history_titles', JSON.stringify(currentOverrides));
    } catch { }

    // 4. Persist to backend JSON storage when linked to a recorded section
    if (linkedSectionId) {
      void renameLiveInterviewSection(linkedSectionId, trimmed).catch(() => {});
    }

    // 5. Notify mounted views (Sidebar / History) to refresh custom title cache immediately
    window.dispatchEvent(new Event('intertrain-history-renamed'));
  };

  const handleLogin = (userData: UserAuthData) => {
    setCurrentUser(userData);
    localStorage.setItem('intertrain_user', JSON.stringify(userData));
  };

  const handleLogout = () => {
    setCurrentUser(null);
    localStorage.removeItem('intertrain_user');
    setActiveSessionId(null);
    window.history.pushState(null, '', '/');
    setCurrentTab('home');
  };

  // Sync to local storage
  useEffect(() => {
    localStorage.setItem('intertrain_folders', JSON.stringify(folders));
  }, [folders]);

  // Sync browser URL & popstate for /projects/:sessionId
  useEffect(() => {
    const handlePopState = () => {
      const poppedSessionId = extractSessionIdFromUrl();
      if (poppedSessionId) {
        setActiveSessionId(poppedSessionId);
        setCurrentTab((prev) => (prev === 'live-practice' ? 'live-practice' : 'practice-setup'));
      } else {
        setActiveSessionId(null);
        setCurrentTab((prev) => (prev === 'live-practice' || prev === 'practice-setup' ? 'home' : prev));
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Navigate to folder review or specific attempt
  const handleSelectFolder = (folderId: string, attemptNumber?: number, historyId?: string) => {
    setSelectedBackendFolder(null);
    setSelectedFolderId(folderId);
    setSelectedAttemptNumber(attemptNumber);
    setSelectedHistoryId(historyId || (attemptNumber !== undefined ? `attempt-${folderId}-${attemptNumber}` : `folder-${folderId}`));
    setCurrentTab('review');
  };

  // Load a recorded live interview session JSON directly from the backend
  const handleSelectBackendSession = async (sectionId: string, historyId: string) => {
    try {
      const detail = await getLiveInterviewSection(sectionId);
      const ts =
        (detail.completed_at ? Date.parse(detail.completed_at) || 0 : 0) ||
        (detail.started_at ? Date.parse(detail.started_at) || 0 : 0) ||
        Date.now();
      const parsedDate = formatHistoryDateTime(ts, detail.started_at);
      const durationSecs =
        typeof detail.duration_seconds === 'number'
          ? detail.duration_seconds
          : computeDurationSeconds(detail.started_at, detail.completed_at);
      const formattedDuration =
        durationSecs !== null ? formatElapsedDuration(durationSecs) : 'In progress';

      const questions: QuestionResponse[] = (detail.rounds || []).map((entry, idx) => ({
        id: String(entry.round ?? idx + 1),
        question: entry.question || `Round ${idx + 1}`,
        response:
          entry.answer ||
          entry.explanation ||
          (entry.type === 'coding' && detail.code_submission?.code
            ? `Submitted ${detail.code_submission.language || 'code'} solution.`
            : 'No response recorded.'),
        feedback: entry.explanation || 'Recorded live session response.',
        score: detail.final_result?.overall_score ?? 0,
      }));

      const customTitles = getCustomHistoryTitlesMap();
      const autoGeneratedTitle =
        detail.session_title && !isGenericHistoryTitle(detail.session_title, detail.subject)
          ? detail.session_title
          : generateAutoHistoryTitle({
              role: detail.subject,
              folderTitle: detail.subject,
              questions,
              codeProblem: detail.coding_problem || undefined,
              language: detail.code_submission?.language,
              finalSummary: detail.final_result?.summary,
            });
      const resolvedTitle =
        customTitles[historyId]?.trim() ||
        customTitles[`sess-${detail.section_id}`]?.trim() ||
        autoGeneratedTitle;

      const attempt: AttemptReview = {
        attemptNumber: 1,
        date: parsedDate,
        timestamp: ts,
        sectionId: detail.section_id,
        duration: formattedDuration,
        role: detail.subject,
        title: resolvedTitle,
        questions,
        finalSummary:
          detail.final_result?.summary ||
          'Recorded live interview session loaded from backend storage.',
        tips: detail.final_result?.improvements?.length
          ? detail.final_result.improvements
          : ['Review question responses and practice structured technical explanations.'],
        strengths: detail.final_result?.strengths,
        metrics: {
          confidence: detail.final_result?.communication ?? 0,
          technicalAccuracy: detail.final_result?.technical_accuracy ?? 0,
          conciseness: detail.final_result?.conciseness ?? 0,
          overallScore: detail.final_result?.overall_score ?? 0,
        },
        speechAnalytics: detail.speech_analytics || detail.final_result?.speech_analytics,
        visionAnalytics: detail.vision_analytics || detail.final_result?.vision_analytics,
        codeProblem: detail.coding_problem || undefined,
        codeReview: detail.code_review || undefined,
        code: detail.code_submission?.code,
        language: detail.code_submission?.language,
      };

      setSelectedBackendFolder({
        id: `backend-${detail.section_id}`,
        title: detail.subject,
        count: 1,
        description: `Recorded session (${detail.section_id})`,
        attempts: [attempt],
      });
      setSelectedAttemptNumber(1);
      setSelectedHistoryId(historyId);
      setCurrentTab('review');
    } catch (err) {
      console.error('Failed to load backend session:', err);
    }
  };

  // Launch interview setup stage before starting practice
  const handleStartPracticeTrack = (track: PracticeTrack) => {
    setSelectedBackendFolder(null);
    const newSessionId = generateSessionId();
    setActiveTrack(track);
    setActiveSessionId(newSessionId);
    window.history.pushState({ sessionId: newSessionId, trackId: track.id }, '', `/projects/${newSessionId}`);
    setCurrentTab('practice-setup');
  };

  // Start again from review screen with new unique 19-digit section ID in URL
  const handleStartAgain = (folderTitle: string) => {
    setSelectedBackendFolder(null);
    const matchedTrack =
      PRACTICE_TRACKS.find(
        (t) => t.title.toLowerCase().includes(folderTitle.toLowerCase()) ||
          folderTitle.toLowerCase().includes(t.title.toLowerCase())
      ) || PRACTICE_TRACKS[0];

    const newSessionId = generateSessionId();
    setActiveTrack(matchedTrack);
    setActiveSessionId(newSessionId);
    window.history.pushState({ sessionId: newSessionId, trackId: matchedTrack.id }, '', `/projects/${newSessionId}`);
    setCurrentTab('practice-setup');
  };

  // End live practice and generate attempt
  const handleEndLiveSession = (completedSession: {
    track: PracticeTrack;
    duration: string;
    questions: QuestionResponse[];
    code: string;
    language: string;
    sessionId?: string;
    evaluation?: InterviewEvaluation;
    codeProblem?: NonNullable<InterviewEvaluation['coding_problem']>;
    codeReview?: NonNullable<InterviewEvaluation['code_review']>;
    visionSummary?: VisionAnalytics;
    speechSummary?: SpeechAnalytics;
  }) => {
    // Reset section URL when session concludes
    setSelectedBackendFolder(null);
    setActiveSessionId(null);
    window.history.pushState(null, '', '/');

    // Determine matching folder or create/update
    const folderId = completedSession.track.id.includes('devops')
      ? 'devops'
      : completedSession.track.id.includes('ai')
        ? 'ai-ml'
        : completedSession.track.id.includes('data')
          ? 'data-manager'
          : completedSession.track.id.includes('backend')
            ? 'backend'
            : 'ui-ux';

    const existingFolder = folders.find((f) => f.id === folderId);
    const targetTitle = existingFolder?.title || completedSession.track.title;
    const newAttemptNumber = existingFolder ? existingFolder.attempts.length + 1 : 1;

    const visionAnalytics =
      completedSession.visionSummary && completedSession.visionSummary.framesAnalyzed > 0
        ? completedSession.visionSummary
        : completedSession.evaluation?.vision_analytics;
    const speechAnalytics =
      completedSession.speechSummary && completedSession.speechSummary.totalWords > 0
        ? completedSession.speechSummary
        : completedSession.evaluation?.speech_analytics;

    const observedVisionConf =
      visionAnalytics && visionAnalytics.framesAnalyzed > 0
        ? visionAnalytics.avgConfidence
        : undefined;
    const evalComm = completedSession.evaluation?.communication;
    const finalConfidence =
      observedVisionConf !== undefined && evalComm !== undefined
        ? Math.round(observedVisionConf * 0.5 + evalComm * 0.5)
        : evalComm ?? observedVisionConf ?? 0;

    const autoGeneratedTitle =
      completedSession.evaluation?.session_title &&
      !isGenericHistoryTitle(
        completedSession.evaluation.session_title,
        targetTitle,
        completedSession.track.title
      )
        ? completedSession.evaluation.session_title
        : generateAutoHistoryTitle({
            role: completedSession.track.title,
            folderTitle: targetTitle,
            questions: completedSession.questions,
            codeProblem: completedSession.codeProblem,
            language: completedSession.language,
            finalSummary: completedSession.evaluation?.summary,
          });

    const endedTimestamp =
      completedSession.evaluation?.completed_at
        ? Date.parse(completedSession.evaluation.completed_at) || Date.now()
        : Date.now();
    const resolvedDuration =
      typeof completedSession.evaluation?.duration_seconds === 'number'
        ? formatElapsedDuration(completedSession.evaluation.duration_seconds)
        : completedSession.duration;

    const newAttempt: AttemptReview = {
      attemptNumber: newAttemptNumber,
      date: formatHistoryDateTime(endedTimestamp),
      timestamp: endedTimestamp,
      sectionId: completedSession.sessionId,
      duration: resolvedDuration,
      role: completedSession.track.title,
      title: autoGeneratedTitle,
      questions: completedSession.questions,
      finalSummary:
        completedSession.evaluation?.summary ||
        'Session completed. Review your transcript and metrics below.',
      tips:
        completedSession.evaluation?.improvements?.length
          ? completedSession.evaluation.improvements
          : [
            'State concrete execution metrics before walking through architecture.',
            'Keep verbal cadence steady and confident when handling edge cases.',
          ],
      strengths: completedSession.evaluation?.strengths,
      metrics: {
        confidence: finalConfidence,
        technicalAccuracy: completedSession.evaluation?.technical_accuracy ?? 0,
        conciseness: completedSession.evaluation?.conciseness ?? 0,
        overallScore: completedSession.evaluation?.overall_score ?? 0,
      },
      visionAnalytics,
      speechAnalytics,
      codeProblem: completedSession.codeProblem,
      codeReview: completedSession.codeReview,
      code: completedSession.code,
      language: completedSession.language,
    };

    setFolders((prevFolders) => {
      const exists = prevFolders.some((f) => f.id === folderId);
      if (!exists) {
        return [
          ...prevFolders,
          {
            id: folderId,
            title: completedSession.track.title,
            count: 1,
            description: completedSession.track.description,
            attempts: [newAttempt],
          },
        ];
      }
      return prevFolders.map((f) =>
        f.id === folderId
          ? {
              ...f,
              count: f.count + 1,
              attempts: [newAttempt, ...f.attempts],
            }
          : f
      );
    });

    setSelectedFolderId(folderId);
    setSelectedAttemptNumber(newAttemptNumber);
    setSelectedHistoryId(`attempt-${folderId}-${newAttemptNumber}`);
    setCurrentTab('review');
  };

  // Reset demo data
  const handleResetData = () => {
    setFolders(INITIAL_FOLDERS);
    localStorage.removeItem('intertrain_folders');
    localStorage.removeItem('intertrain_custom_history_titles');
  };

  const selectedFolder =
    folders.find((f) => f.id === selectedFolderId) || folders[0];

  // If not authenticated, render the Sign Up / Login page
  if (!currentUser) {
    return <LoginPage onLogin={handleLogin} initialMode="signin" />;
  }

  // If in live practice session, render full screen as in Screenshot 5 & 6
  if (currentTab === 'live-practice') {
    return (
      <LivePracticeView
        track={activeTrack}
        sessionId={activeSessionId || undefined}
        initialCameraOn={interviewConfig?.isCameraEnabled}
        initialMicMuted={interviewConfig ? !interviewConfig.isMicEnabled : false}
        initialVideoDeviceId={interviewConfig?.videoDeviceId}
        initialAudioInputId={interviewConfig?.audioInputDeviceId}
        initialAudioOutputId={interviewConfig?.audioOutputDeviceId}
        userName={currentUser?.name || 'Candidate'}
        onEndSession={handleEndLiveSession}
        onExit={() => {
          setActiveSessionId(null);
          window.history.pushState(null, '', '/');
          setCurrentTab('home');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 flex flex-col font-sans">
      {/* Mobile Top Header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 bg-[#0B0F19] border-b border-slate-800 sticky top-0 z-30 text-white">
        <button
          onClick={() => setIsMobileSidebarOpen(true)}
          className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Open navigation menu"
        >
          <Menu className="w-6 h-6" />
        </button>

        <span className="text-lg font-bold text-white tracking-tight">
          InterTrain
        </span>

        <button
          onClick={() => setCurrentTab('settings')}
          className="w-8 h-8 rounded-full overflow-hidden border border-slate-700"
        >
          <div className="w-full h-full bg-blue-600 flex items-center justify-center text-xs font-bold text-white">
            {currentUser?.name ? currentUser.name.charAt(0).toUpperCase() : 'B'}
          </div>
        </button>
      </header>

      <div className="flex-1 flex">
        {/* Desktop & Mobile Drawer Sidebar */}
        <Sidebar
          currentTab={currentTab}
          onSelectTab={(tab) => {
            if (tab !== 'review') {
              setSelectedBackendFolder(null);
              setSelectedHistoryId(null);
              setSelectedAttemptNumber(undefined);
            }
            setCurrentTab(tab);
          }}
          folders={folders}
          selectedFolderId={currentTab === 'review' ? selectedFolderId : undefined}
          selectedHistoryId={currentTab === 'review' ? selectedHistoryId : null}
          onSelectFolder={handleSelectFolder}
          onSelectBackendSession={handleSelectBackendSession}
          onOpenSettings={() => setIsSettingsOpen(true)}
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          currentUser={currentUser}
          onLogout={handleLogout}
          width={sidebarWidth}
          onWidthChange={handleSidebarWidthChange}
          onRenameHistoryItem={handleRenameHistoryItem}
        />

        {/* Main Content View with adjustable margin offset for resizable sidebar */}
        <main
          style={{
            marginLeft: isDesktop ? `${sidebarWidth}px` : 0,
          }}
          className="flex-1 min-h-screen transition-[margin] duration-75"
        >
          {currentTab === 'home' && (
            <HomeView
              folders={folders}
              onSelectFolder={handleSelectFolder}
              onStartPractice={() => setCurrentTab('practices')}
              onStartMockInterview={() => {
                const targetTrack =
                  PRACTICE_TRACKS.find((t) => t.title.toLowerCase().includes('backend')) ||
                  PRACTICE_TRACKS[0];
                handleStartPracticeTrack(targetTrack);
              }}
              onViewProgress={() => setCurrentTab('analytics')}
              userName={currentUser?.name}
            />
          )}

          {currentTab === 'practices' && (
            <PracticesView
              tracks={PRACTICE_TRACKS}
              onSelectTrack={handleStartPracticeTrack}
              onViewProgress={() => setCurrentTab('analytics')}
              userName={currentUser?.name}
            />
          )}

          {currentTab === 'practice-setup' && (
            <InterviewSetupView
              track={activeTrack}
              sessionId={activeSessionId || generateSessionId()}
              onJoinInterview={(config) => {
                setInterviewConfig(config);
                setCurrentTab('live-practice');
              }}
              onBack={() => {
                setActiveSessionId(null);
                window.history.pushState(null, '', '/');
                setCurrentTab('practices');
              }}
            />
          )}

          {currentTab === 'review' && (
            <AttemptReviewView
              folder={selectedBackendFolder || selectedFolder}
              initialAttemptNumber={selectedAttemptNumber}
              onBack={() => setCurrentTab('home')}
              onStartAgain={handleStartAgain}
              onExploreTopics={() => setCurrentTab('practices')}
              onRenameAttempt={(newTitle, attNumber, secId) => {
                if (selectedBackendFolder) {
                  const targetSid = secId || selectedBackendFolder.attempts[0]?.sectionId;
                  const histId = targetSid ? `sess-${targetSid}` : (selectedHistoryId || '');
                  handleRenameHistoryItem(histId, newTitle, undefined, undefined, targetSid);
                } else {
                  handleRenameHistoryItem(
                    `attempt-${selectedFolder.id}-${attNumber}`,
                    newTitle,
                    selectedFolder.id,
                    attNumber,
                    secId
                  );
                }
              }}
            />
          )}

          {currentTab === 'analytics' && (
            <AnalyticsView
              folders={folders}
              onSelectFolder={handleSelectFolder}
              onStartPractice={() => setCurrentTab('practices')}
              onViewHistory={() => setCurrentTab('history')}
            />
          )}

          {currentTab === 'history' && (
            <HistoryView
              folders={folders}
              onSelectFolder={handleSelectFolder}
              onSelectBackendSession={handleSelectBackendSession}
              onStartPractice={() => setCurrentTab('practices')}
              onRenameHistoryItem={handleRenameHistoryItem}
            />
          )}

          {currentTab === 'best-practices' && (
            <BestPracticesView
              onStartPractice={() => setCurrentTab('practices')}
            />
          )}

          {(currentTab === 'settings' || currentTab === 'profile') && (
            <ProfileView
              userName={currentUser?.name}
              userEmail={currentUser?.email}
              onUpdateUser={(updated) => {
                setCurrentUser((prev) => {
                  const neu = { ...(prev || { isGuest: false }), name: updated.name, email: updated.email };
                  localStorage.setItem('intertrain_user', JSON.stringify(neu));
                  return neu;
                });
              }}
              onStartPractice={() => setCurrentTab('practices')}
              onNavigateTab={(tab) => setCurrentTab(tab)}
              onResetData={handleResetData}
            />
          )}
        </main>
      </div>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onResetData={handleResetData}
      />
    </div>
  );
}

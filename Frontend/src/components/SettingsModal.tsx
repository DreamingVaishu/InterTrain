import { useState, useEffect } from 'react';
import { X, Sliders, RotateCcw } from 'lucide-react';

export interface InterTrainPreferences {
  interviewerStyle: 'rigorous' | 'balanced' | 'supportive';
  enableVoiceSynth: boolean;
  autoStartTimer: boolean;
}

const PREFS_KEY = 'intertrain_preferences';

export function loadPreferences(): InterTrainPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        interviewerStyle: parsed.interviewerStyle || 'rigorous',
        enableVoiceSynth: parsed.enableVoiceSynth !== false,
        autoStartTimer: parsed.autoStartTimer !== false,
      };
    }
  } catch {}
  return { interviewerStyle: 'rigorous', enableVoiceSynth: true, autoStartTimer: true };
}

export function savePreferences(prefs: InterTrainPreferences) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new Event('intertrain-preferences-updated'));
  } catch {}
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResetData: () => void;
}

export function SettingsModal({ isOpen, onClose, onResetData }: SettingsModalProps) {
  const initial = loadPreferences();
  const [interviewerStyle, setInterviewerStyle] = useState<'rigorous' | 'balanced' | 'supportive'>(initial.interviewerStyle);
  const [enableVoiceSynth, setEnableVoiceSynth] = useState(initial.enableVoiceSynth);
  const [autoStartTimer, setAutoStartTimer] = useState(initial.autoStartTimer);
  const [didReset, setDidReset] = useState(false);

  useEffect(() => {
    const syncFromStorage = () => {
      const latest = loadPreferences();
      setInterviewerStyle(latest.interviewerStyle);
      setEnableVoiceSynth(latest.enableVoiceSynth);
      setAutoStartTimer(latest.autoStartTimer);
    };
    if (isOpen) {
      syncFromStorage();
    }
    window.addEventListener('intertrain-preferences-updated', syncFromStorage);
    return () => window.removeEventListener('intertrain-preferences-updated', syncFromStorage);
  }, [isOpen]);

  const updateAndSave = (next: Partial<InterTrainPreferences>) => {
    const merged: InterTrainPreferences = {
      interviewerStyle: next.interviewerStyle ?? interviewerStyle,
      enableVoiceSynth: next.enableVoiceSynth ?? enableVoiceSynth,
      autoStartTimer: next.autoStartTimer ?? autoStartTimer,
    };
    setInterviewerStyle(merged.interviewerStyle);
    setEnableVoiceSynth(merged.enableVoiceSynth);
    setAutoStartTimer(merged.autoStartTimer);
    savePreferences(merged);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-fade-in">
      <div className="w-full max-w-lg bg-[#1a1a1a] text-neutral-100 rounded-3xl border border-neutral-800 shadow-2xl p-6 md:p-8">
        <div className="flex items-center justify-between pb-4 border-b border-neutral-800">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-blue-400" />
            <h3 className="text-xl font-bold text-white">InterTrain Preferences</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-neutral-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-6 py-6 text-sm">
          {/* Interviewer Rigor */}
          <div>
            <label className="block text-xs font-semibold text-neutral-400 uppercase tracking-wider mb-2.5">
              Interviewer Evaluation Rigor
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['supportive', 'balanced', 'rigorous'] as const).map((style) => (
                <button
                  key={style}
                  onClick={() => updateAndSave({ interviewerStyle: style })}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold capitalize transition-all border ${
                    interviewerStyle === style
                      ? 'bg-[#0c3e74] border-blue-500 text-white'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:border-neutral-700'
                  }`}
                >
                  {style}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-neutral-500 mt-2">
              Rigorous mode applies strict grading on filler words, technical depth, and metrics.
            </p>
          </div>

          {/* Audio & Timer Settings */}
          <div className="space-y-3 pt-4 border-t border-neutral-800">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-neutral-300">Speech Synthesis (Read questions aloud)</span>
              <input
                type="checkbox"
                checked={enableVoiceSynth}
                onChange={(e) => updateAndSave({ enableVoiceSynth: e.target.checked })}
                className="w-4 h-4 accent-[#0c3e74] rounded"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-neutral-300">Auto-start interview countdown timer</span>
              <input
                type="checkbox"
                checked={autoStartTimer}
                onChange={(e) => updateAndSave({ autoStartTimer: e.target.checked })}
                className="w-4 h-4 accent-[#0c3e74] rounded"
              />
            </label>
          </div>

          {/* Reset Demo Data */}
          <div className="pt-4 border-t border-neutral-800 flex items-center justify-between">
            <div>
              <p className="text-neutral-300 font-semibold text-xs">Reset Demo History</p>
              <p className="text-[11px] text-neutral-500">Restore default attempts and folders</p>
            </div>
            <button
              onClick={() => {
                onResetData();
                setDidReset(true);
                setTimeout(() => setDidReset(false), 2000);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-300 font-semibold transition-colors flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{didReset ? 'Restored!' : 'Reset'}</span>
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-neutral-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-[#0c3e74] hover:bg-[#0a3360] text-white text-xs font-bold"
          >
            Save & Close
          </button>
        </div>
      </div>
    </div>
  );
}

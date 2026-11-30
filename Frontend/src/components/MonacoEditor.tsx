import { useEffect, useRef, useState } from 'react';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TsWorker from 'monaco-editor/languages/features/typescript/ts.worker.js?worker';

interface MonacoDisposable {
  dispose: () => void;
}

interface MonacoModel {
  dispose: () => void;
}

interface MonacoCodeEditorInstance {
  getValue: () => string;
  setValue: (newValue: string) => void;
  getModel: () => MonacoModel | null;
  onDidChangeModelContent: (listener: () => void) => MonacoDisposable;
  dispose: () => void;
}

interface MonacoApi {
  editor: {
    create: (domElement: HTMLElement, options: Record<string, unknown>) => MonacoCodeEditorInstance;
    setModelLanguage: (model: MonacoModel, languageId: string) => void;
  };
}

declare global {
  interface Window {
    monaco?: MonacoApi;
    MonacoEnvironment?: {
      getWorker?: (workerId: string, label: string) => Worker;
    };
  }
}

interface MonacoEditorProps {
  value: string;
  language: string;
  onChange: (value: string) => void;
}

let monacoLoadPromise: Promise<MonacoApi> | null = null;

function configureMonacoWorkers() {
  if (typeof window === 'undefined') return;
  if (!window.MonacoEnvironment) {
    window.MonacoEnvironment = {
      getWorker(_workerId: string, label: string) {
        if (label === 'typescript' || label === 'javascript') {
          return new TsWorker();
        }
        return new EditorWorker();
      },
    };
  }
}

/**
 * Dynamically imports locally bundled `monaco-editor` (lazy chunked by Vite),
 * eliminating CDN latency, CSP/Tracking-Prevention blocks, and AMD `define()` conflicts.
 */
function ensureMonacoLoaded(): Promise<MonacoApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.monaco?.editor) {
    return Promise.resolve(window.monaco);
  }
  if (!monacoLoadPromise) {
    configureMonacoWorkers();
    monacoLoadPromise = import('monaco-editor')
      .then((mod) => {
        const monaco = mod as unknown as MonacoApi;
        window.monaco = monaco;
        return monaco;
      })
      .catch((err) => {
        monacoLoadPromise = null;
        throw err;
      });
  }
  return monacoLoadPromise;
}

function monacoLanguage(language: string) {
  const map: Record<string, string> = {
    python: 'python',
    javascript: 'javascript',
    typescript: 'typescript',
    java: 'java',
    cpp: 'cpp',
  };
  return map[language] || 'python';
}

export function MonacoEditor({ value, language, onChange }: MonacoEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<MonacoCodeEditorInstance | null>(null);
  const changeRef = useRef(onChange);
  const valueRef = useRef(value);
  const languageRef = useRef(language);
  const suppressChangeRef = useRef(false);
  const [isLoading, setIsLoading] = useState(!window.monaco?.editor);
  const [fallbackActive, setFallbackActive] = useState(false);

  changeRef.current = onChange;
  valueRef.current = value;
  languageRef.current = language;

  useEffect(() => {
    let disposed = false;

    const mountEditor = async () => {
      try {
        const monaco = await ensureMonacoLoaded();
        if (disposed || !containerRef.current) return;

        const instance = monaco.editor.create(containerRef.current, {
          value: valueRef.current,
          language: monacoLanguage(languageRef.current),
          theme: 'vs-dark',
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize: 13,
          lineNumbers: 'on',
          tabSize: 4,
          padding: { top: 12, bottom: 12 },
          scrollBeyondLastLine: false,
          wordWrap: 'on',
        });

        editorRef.current = instance;
        instance.onDidChangeModelContent(() => {
          if (suppressChangeRef.current) return;
          changeRef.current(instance.getValue());
        });
        setIsLoading(false);
        setFallbackActive(false);
      } catch (err) {
        if (!disposed) {
          console.warn('Monaco unavailable, falling back to plain code editor:', err);
          setIsLoading(false);
          setFallbackActive(true);
        }
      }
    };

    void mountEditor();

    return () => {
      disposed = true;
      const model = editorRef.current?.getModel();
      editorRef.current?.dispose();
      model?.dispose();
      editorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = editorRef.current;
    if (!instance) return;
    if (instance.getValue() !== value) {
      suppressChangeRef.current = true;
      try {
        instance.setValue(value);
      } finally {
        suppressChangeRef.current = false;
      }
    }
  }, [value]);

  useEffect(() => {
    const instance = editorRef.current;
    const monaco = window.monaco;
    if (!instance || !monaco) return;
    const model = instance.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, monacoLanguage(language));
    }
  }, [language]);

  if (fallbackActive) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        placeholder="Write your solution here..."
        className="w-full h-full resize-none bg-[#0B0F19] text-slate-100 font-mono text-[13px] leading-relaxed p-4 focus:outline-none select-text"
      />
    );
  }

  return (
    <div className="relative w-full h-full select-text">
      {isLoading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0B0F19] text-xs font-mono text-slate-400">
          Loading code editor...
        </div>
      )}
      <div ref={containerRef} className="w-full h-full select-text" />
    </div>
  );
}

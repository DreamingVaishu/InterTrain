import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    require?: any;
    monaco?: any;
  }
}

interface MonacoEditorProps {
  value: string;
  language: string;
  onChange: (value: string) => void;
}

const MONACO_VS_URL = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs';
const MONACO_LOADER_URL = `${MONACO_VS_URL}/loader.js`;

let monacoLoadPromise: Promise<any> | null = null;

/**
 * Loads Monaco lazily on demand so AMD `window.define` never leaks globally
 * onto non-editor routes where MediaPipe UMD WASM loaders run.
 */
function ensureMonacoLoaded(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.monaco?.editor) {
    return Promise.resolve(window.monaco);
  }
  if (monacoLoadPromise) {
    return monacoLoadPromise;
  }

  monacoLoadPromise = new Promise((resolve, reject) => {
    const loadMain = () => {
      try {
        if (!window.require) {
          reject(new Error('Monaco AMD loader unavailable'));
          return;
        }
        window.require.config({ paths: { vs: MONACO_VS_URL } });
        window.require(
          ['vs/editor/editor.main'],
          () => {
            if (window.monaco?.editor) {
              resolve(window.monaco);
            } else {
              reject(new Error('Monaco editor failed to initialize'));
            }
          },
          (err: unknown) => {
            reject(err instanceof Error ? err : new Error('Failed to load Monaco editor'));
          }
        );
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to configure Monaco'));
      }
    };

    if (window.require && typeof window.require.config === 'function') {
      loadMain();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>('script[data-monaco-loader="true"]');
    if (existing) {
      existing.addEventListener('load', loadMain, { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Monaco loader script')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = MONACO_LOADER_URL;
    script.async = true;
    script.dataset.monacoLoader = 'true';
    script.addEventListener('load', loadMain, { once: true });
    script.addEventListener('error', () => reject(new Error('Failed to fetch Monaco loader script')), {
      once: true,
    });
    document.head.appendChild(script);
  }).catch((err) => {
    monacoLoadPromise = null;
    throw err;
  });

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
  const editorRef = useRef<any>(null);
  const changeRef = useRef(onChange);
  const valueRef = useRef(value);
  const languageRef = useRef(language);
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

        editorRef.current = monaco.editor.create(containerRef.current, {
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

        editorRef.current.onDidChangeModelContent(() => {
          changeRef.current(editorRef.current.getValue());
        });
        setFallbackActive(false);
      } catch (err) {
        if (!disposed) {
          console.warn('Monaco unavailable, falling back to plain code editor:', err);
          setFallbackActive(true);
        }
      }
    };

    void mountEditor();

    return () => {
      disposed = true;
      editorRef.current?.dispose();
      editorRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!editorRef.current) return;
    const current = editorRef.current.getValue();
    if (current !== value) {
      editorRef.current.setValue(value);
    }
  }, [value]);

  useEffect(() => {
    if (!editorRef.current || !window.monaco) return;
    const model = editorRef.current.getModel();
    if (model) {
      window.monaco.editor.setModelLanguage(model, monacoLanguage(language));
    }
  }, [language]);

  if (fallbackActive) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        placeholder="Write your solution here..."
        className="w-full h-full resize-none bg-[#0B0F19] text-slate-100 font-mono text-[13px] leading-relaxed p-4 focus:outline-none"
      />
    );
  }

  return <div ref={containerRef} className="w-full h-full" />;
}

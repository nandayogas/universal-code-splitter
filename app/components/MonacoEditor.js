'use client';
import dynamic from 'next/dynamic';
import { useRef } from 'react';

// Monaco hanya dimuat di browser (ssr: false) agar build server tidak terpengaruh.
const Monaco = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => <div className="mono-loading">Memuat editor…</div>,
});

const BY_EXT = {
  html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', py: 'python', json: 'json', md: 'markdown',
  sql: 'sql', xml: 'xml', yaml: 'yaml', yml: 'yaml', sh: 'shell', go: 'go',
  rs: 'rust', java: 'java', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cs: 'csharp',
  php: 'php', rb: 'ruby',
};

// Bahasa Monaco dari nama file (untuk tab editor hasil).
export function monacoLangForFile(path) {
  const i = (path || '').lastIndexOf('.');
  return BY_EXT[i > 0 ? path.slice(i + 1).toLowerCase() : ''] || 'plaintext';
}

// Bahasa Monaco dari label deteksi (mis. "HTML", "JavaScript", "Plain text").
export function monacoLangForLabel(label) {
  const l = (label || '').toLowerCase();
  if (l.includes('html')) return 'html';
  if (l.includes('typescript') || l === 'tsx') return 'typescript';
  if (l.includes('javascript') || l === 'jsx') return 'javascript';
  if (l.includes('css')) return 'css';
  if (l.includes('python')) return 'python';
  if (l.includes('json')) return 'json';
  return 'plaintext';
}

// Tema gelap sesuai palet Obsidian Green. Warna sintaks tanpa biru atau ungu.
function defineTheme(monaco) {
  monaco.editor.defineTheme('ucs', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '5E6D62', fontStyle: 'italic' },
      { token: 'keyword', foreground: '8BFF45' },
      { token: 'string', foreground: 'E5C15B' },
      { token: 'number', foreground: 'A8E26B' },
      { token: 'type', foreground: '6FD3A8' },
      { token: 'tag', foreground: '8BFF45' },
      { token: 'attribute.name', foreground: 'A8E26B' },
      { token: 'attribute.value', foreground: 'E5C15B' },
      { token: 'delimiter', foreground: '94A399' },
    ],
    colors: {
      'editor.background': '#080B09',
      'editor.foreground': '#F2F5F0',
      'editorLineNumber.foreground': '#5E6D62',
      'editorLineNumber.activeForeground': '#8BFF45',
      'editor.lineHighlightBackground': '#111713',
      'editor.selectionBackground': '#183D20',
      'editor.inactiveSelectionBackground': '#183D2080',
      'editorCursor.foreground': '#8BFF45',
      'editorGutter.background': '#0C110E',
      'editorWidget.background': '#111713',
      'editorWidget.border': '#1E2B21',
      'editorIndentGuide.background1': '#1E2B21',
      'editorBracketMatch.border': '#8BFF45',
      'scrollbarSlider.background': '#1E2B2180',
      'minimap.background': '#080B09',
    },
  });
}

// Editor Monaco. Ctrl+S (atau Cmd+S) memanggil onSave.
export default function CodeMonaco({ value, onChange, language = 'plaintext', onSave, onCursor, className = '', ariaLabel }) {
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const cursorRef = useRef(onCursor);
  cursorRef.current = onCursor;

  return (
    <div className={'editor-shell mono ' + className}>
      <Monaco
        height="100%"
        language={language}
        value={value}
        theme="ucs"
        beforeMount={defineTheme}
        onMount={(editor, monaco) => {
          editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current?.());
          editor.onDidChangeCursorPosition((e) => cursorRef.current?.(e.position.lineNumber, e.position.column));
        }}
        onChange={(v) => onChange(v ?? '')}
        options={{
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
          lineNumbers: 'on',
          folding: true,
          tabSize: 2,
          insertSpaces: true,
          autoIndent: 'full',
          formatOnPaste: false,
          wordWrap: 'off',
          scrollBeyondLastLine: false,
          smoothScrolling: true,
          bracketPairColorization: { enabled: true },
          renderLineHighlight: 'line',
          padding: { top: 12, bottom: 12 },
          ariaLabel,
        }}
      />
    </div>
  );
}

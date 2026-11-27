'use client';
import { useMemo, useRef } from 'react';

// Textarea dengan nomor baris. Nomor baris ikut bergulir bersama teks.
export default function CodeEditor({ value, onChange, onKeyDown, placeholder, className = '', ariaLabel }) {
  const gutterRef = useRef(null);
  const count = Math.max(1, value.split('\n').length);
  const numbers = useMemo(
    () => Array.from({ length: count }, (_, i) => i + 1).join('\n'),
    [count]
  );

  return (
    <div className={'editor-shell ' + className}>
      <div className="gutter" ref={gutterRef} aria-hidden="true">{numbers}</div>
      <textarea
        className="code"
        aria-label={ariaLabel}
        value={value}
        placeholder={placeholder}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onScroll={(e) => {
          if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
        }}
        spellCheck={false}
        wrap="off"
        autoCapitalize="off"
        autoCorrect="off"
      />
    </div>
  );
}

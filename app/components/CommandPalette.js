'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icons.js';

// Palet perintah (Ctrl+K). Hanya menjalankan aksi yang sudah ada di aplikasi.
export default function CommandPalette({ open, onClose, commands }) {
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef(null);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return commands
      .filter((c) => !t || (c.label + ' ' + (c.hint || '')).toLowerCase().includes(t))
      .slice(0, 50);
  }, [q, commands]);

  useEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => { setIdx(0); }, [q]);

  if (!open) return null;

  function run(c) {
    onClose();
    c.run();
  }

  function onKey(e) {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, list.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && list[idx]) { e.preventDefault(); run(list[idx]); }
  }

  return (
    <div className="backdrop palette-backdrop" onClick={onClose}>
      <div className="palette" role="dialog" aria-label="Cari" onClick={(e) => e.stopPropagation()}>
        <div className="palette-input">
          <Icon name="search" size={16} />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Cari proyek, menu, atau aksi…"
            aria-label="Cari"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" role="listbox">
          {list.length === 0 && <div className="muted palette-empty">Tidak ada hasil.</div>}
          {list.map((c, i) => (
            <button
              key={c.key}
              role="option"
              aria-selected={i === idx}
              className={'palette-item' + (i === idx ? ' on' : '')}
              onMouseEnter={() => setIdx(i)}
              onClick={() => run(c)}
            >
              <span className="pi-group">{c.group}</span>
              <span className="pi-label grow">{c.label}</span>
              {c.hint && <span className="dim pi-hint">{c.hint}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

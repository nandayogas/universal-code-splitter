'use client';

import { useEffect, useState } from 'react';

// Konstanta ini harus sama dengan lib/workspace-settings.js. Server tetap memvalidasi ulang.
const PANEL_LABELS = {
  editor: 'Code Editor', explorer: 'File Explorer', preview: 'Live Preview', terminal: 'Terminal',
  build: 'Build Console', structure: 'Project Structure', search: 'Global Search', output: 'Output Panel', dna: 'CODE DNA',
};
const LAYOUTS = { split: 'Terbagi dua', stack: 'Bertumpuk', focus: 'Fokus (satu panel)' };
const FONTS = { mono: 'Monospace', sans: 'Sans-serif' };
const PRESETS = [
  { key: 'focus', name: 'Fokus Kode' },
  { key: 'split', name: 'Kode dan Pratinjau' },
  { key: 'full', name: 'Lengkap' },
];
const DEFAULT_SETTINGS = {
  panels: { editor: true, explorer: true, preview: true, terminal: false, build: false, structure: false, search: false, output: false, dna: false },
  layout: 'split', accent: '#22c55e', font: 'mono', fontSize: 13, editorSpacing: 4,
};
const PRESET_SETTINGS = {
  focus: { ...DEFAULT_SETTINGS, layout: 'focus', panels: { ...DEFAULT_SETTINGS.panels, preview: false } },
  split: DEFAULT_SETTINGS,
  full: { ...DEFAULT_SETTINGS, panels: Object.fromEntries(Object.keys(PANEL_LABELS).map((p) => [p, true])) },
};

async function api(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Permintaan gagal.');
    err.code = data.code;
    throw err;
  }
  return data;
}

// Workspace Designer (PRO). Data disimpan di server per akun. Pengaturan di sini hanya berlaku untuk pratinjau ini
// dan belum mengubah tampilan workspace utama.
export default function WorkspaceDesignerPanel({ user, membership, onLogin }) {
  const isPro = membership?.plan === 'PRO';
  const [list, setList] = useState(null);
  const [limit, setLimit] = useState(10);
  const [selId, setSelId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!user || !isPro) return;
    api('/api/workspaces')
      .then((d) => { setList(d.workspaces); setLimit(d.limit); })
      .catch((e) => setError(e.message));
  }, [user, isPro]);

  if (!user) {
    return (
      <div className="card">
        <div className="row">
          <span className="muted">Masuk untuk membuat workspace sendiri.</span>
          <span className="grow" />
          <button className="btn sm" onClick={onLogin}>Masuk</button>
        </div>
      </div>
    );
  }
  if (!isPro) {
    return (
      <div className="card">
        <div className="row">
          <span className="muted">Custom Workspace Designer tersedia untuk paket PRO.</span>
          <span className="grow" />
          <a className="btn sm" href="#upgrade">Lihat paket</a>
        </div>
      </div>
    );
  }

  const selected = list?.find((w) => w.id === selId) || null;

  function select(w) {
    setSelId(w.id);
    setDraft({ name: w.name, settings: structuredClone(w.settings) });
    setError('');
    setNotice('');
  }

  async function run(key, fn, okText) {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      await fn();
      if (okText) setNotice(okText);
    } catch (e) {
      setError(e.code === 'LIMIT_REACHED' || e.code === 'PRO_REQUIRED' ? e.message : 'Gagal: ' + e.message);
    } finally {
      setBusy('');
    }
  }

  const reload = async () => {
    const d = await api('/api/workspaces');
    setList(d.workspaces);
    return d.workspaces;
  };

  const createFromPreset = (p) => run('create', async () => {
    const d = await api('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name: p.name, settings: PRESET_SETTINGS[p.key] }),
    });
    const rows = await reload();
    const w = rows.find((x) => x.id === d.workspace.id);
    if (w) select(w);
  }, 'Workspace dibuat dari preset.');

  const save = () => run('save', async () => {
    const d = await api('/api/workspaces/' + selId, {
      method: 'PATCH',
      body: JSON.stringify({ name: draft.name, settings: draft.settings }),
    });
    await reload();
    setDraft({ name: d.workspace.name, settings: structuredClone(d.workspace.settings) });
  }, 'Perubahan disimpan.');

  const duplicate = () => run('dup', async () => {
    const d = await api('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name: draft.name + ' (salinan)', settings: draft.settings }),
    });
    const rows = await reload();
    const w = rows.find((x) => x.id === d.workspace.id);
    if (w) select(w);
  }, 'Workspace diduplikat.');

  const remove = () => {
    if (!window.confirm('Hapus workspace "' + draft.name + '"? Tindakan ini tidak bisa dibatalkan.')) return;
    run('del', async () => {
      await api('/api/workspaces/' + selId, { method: 'DELETE' });
      await reload();
      setSelId(null);
      setDraft(null);
    }, 'Workspace dihapus.');
  };

  const restore = () => setDraft((d) => ({ ...d, settings: structuredClone(DEFAULT_SETTINGS) }));

  const setPanel = (key, on) => setDraft((d) => ({ ...d, settings: { ...d.settings, panels: { ...d.settings.panels, [key]: on } } }));
  const setField = (key, val) => setDraft((d) => ({ ...d, settings: { ...d.settings, [key]: val } }));

  const shownPanels = draft ? Object.keys(PANEL_LABELS).filter((k) => draft.settings.panels[k]) : [];

  return (
    <div className="wsd">
      <div className="card">
        <div className="section-head"><h3>Preset baru</h3></div>
        <div className="row">
          {PRESETS.map((p) => (
            <button key={p.key} className="btn sm" disabled={!!busy || (list && list.length >= limit)} onClick={() => createFromPreset(p)}>
              {p.name}
            </button>
          ))}
        </div>
        <p className="hint">{list ? `${list.length} dari ${limit} workspace dipakai.` : 'Memuat workspace…'}</p>
      </div>

      {list && list.length > 0 && (
        <div className="card">
          <div className="section-head"><h3>Workspace saya</h3></div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {list.map((w) => (
              <button key={w.id} className={'btn sm' + (w.id === selId ? '' : ' ghost')} onClick={() => select(w)}>{w.name}</button>
            ))}
          </div>
        </div>
      )}

      {draft && (
        <div className="card" style={{ borderColor: draft.settings.accent }}>
          <div className="section-head"><h3>Pengaturan</h3></div>

          <label className="muted" style={{ display: 'block', marginBottom: 8 }}>
            Nama
            <input className="input" maxLength={60} value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
          </label>

          <div className="muted" style={{ marginBottom: 6 }}>Panel yang tampil</div>
          <div className="wsd-panels">
            {Object.entries(PANEL_LABELS).map(([k, label]) => (
              <label key={k} className="wsd-check">
                <input type="checkbox" checked={draft.settings.panels[k]} onChange={(e) => setPanel(k, e.target.checked)} />
                {label}
              </label>
            ))}
          </div>

          <div className="wsd-grid">
            <label className="muted">Tata letak
              <select className="input" value={draft.settings.layout} onChange={(e) => setField('layout', e.target.value)}>
                {Object.entries(LAYOUTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="muted">Font
              <select className="input" value={draft.settings.font} onChange={(e) => setField('font', e.target.value)}>
                {Object.entries(FONTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="muted">Warna aksen
              <input type="color" value={draft.settings.accent} onChange={(e) => setField('accent', e.target.value)} />
            </label>
            <label className="muted">Ukuran font ({draft.settings.fontSize}px)
              <input type="range" min={11} max={20} value={draft.settings.fontSize} onChange={(e) => setField('fontSize', Number(e.target.value))} />
            </label>
            <label className="muted">Jarak baris editor ({draft.settings.editorSpacing})
              <input type="range" min={0} max={12} value={draft.settings.editorSpacing} onChange={(e) => setField('editorSpacing', Number(e.target.value))} />
            </label>
          </div>

          <div
            className="wsd-preview"
            style={{
              fontFamily: draft.settings.font === 'mono' ? 'ui-monospace, Menlo, Consolas, monospace' : 'system-ui, sans-serif',
              fontSize: draft.settings.fontSize,
              borderColor: draft.settings.accent,
            }}
          >
            <div style={{ color: draft.settings.accent, marginBottom: draft.settings.editorSpacing }}>// pratinjau pengaturan</div>
            <div style={{ marginBottom: draft.settings.editorSpacing }}>const hasil = pisahkan(kode);</div>
            <div className="muted" style={{ fontSize: 12, fontFamily: 'inherit' }}>
              Panel: {shownPanels.map((k) => PANEL_LABELS[k]).join(', ') || '(tidak ada)'}
            </div>
          </div>

          <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            <button className="btn" onClick={save} disabled={!!busy}>{busy === 'save' ? 'Menyimpan…' : 'Simpan'}</button>
            <button className="btn ghost sm" onClick={restore} disabled={!!busy}>Pulihkan default</button>
            <button className="btn ghost sm" onClick={duplicate} disabled={!!busy || (list && list.length >= limit)}>Duplikat</button>
            <span className="grow" />
            <button className="btn sm danger" onClick={remove} disabled={!!busy}>Hapus</button>
          </div>
        </div>
      )}

      {notice && <div className="card ok" role="status">{notice}</div>}
      {error && <div className="card warn" role="alert">{error}</div>}
      {!selected && list && list.length === 0 && (
        <div className="card muted">Belum ada workspace. Pilih preset di atas untuk mulai.</div>
      )}
    </div>
  );
}

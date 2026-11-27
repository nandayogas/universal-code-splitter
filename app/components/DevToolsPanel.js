'use client';

import { useEffect, useState } from 'react';

// Developer Tools (PRO): Code Diff Studio dan Global Code Search.
export default function DevToolsPanel({ user, membership, onLogin }) {
  const isPro = membership?.plan === 'PRO';
  const [tab, setTab] = useState('diff');
  const [error, setError] = useState('');

  // Diff
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [diff, setDiff] = useState(null);

  // Cari
  const [projects, setProjects] = useState([]);
  const [pid, setPid] = useState('');
  const [query, setQuery] = useState('');
  const [regex, setRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !isPro) return;
    (async () => {
      try {
        const r = await fetch('/api/projects');
        const d = await r.json().catch(() => ({}));
        if (r.ok) setProjects(d.projects || []);
      } catch {
        setError('Daftar proyek tidak bisa dimuat.');
      }
    })();
  }, [user?.id, isPro]);

  if (!user) {
    return (
      <div className="card">
        <div className="row">
          <span className="muted">Masuk untuk memakai Developer Tools.</span>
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
          <span className="muted">Developer Tools tersedia untuk paket PRO.</span>
          <span className="grow" />
          <a className="btn sm" href="#upgrade">Lihat paket</a>
        </div>
      </div>
    );
  }

  async function runDiff() {
    setError('');
    setDiff(null);
    try {
      const r = await fetch('/api/dev-tools/diff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ a, b }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setError(d.error || 'Diff gagal.');
      setDiff(d);
    } catch {
      setError('Tidak bisa terhubung ke server. Coba lagi.');
    }
  }

  async function runSearch() {
    if (!pid) return setError('Pilih proyek dulu.');
    setBusy(true);
    setError('');
    setFound(null);
    try {
      const r = await fetch('/api/dev-tools/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: Number(pid), query, regex, caseSensitive }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setError(d.error || 'Pencarian gagal.');
      setFound(d);
    } catch {
      setError('Tidak bisa terhubung ke server. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dna-root">
      <div className="card">
        <div className="seg dna-tabs" role="group" aria-label="Alat pengembang">
          <button className={tab === 'diff' ? 'on' : ''} onClick={() => setTab('diff')}>Code Diff</button>
          <button className={tab === 'search' ? 'on' : ''} onClick={() => setTab('search')}>Cari di proyek</button>
        </div>
        {error && <p className="err">{error}</p>}
      </div>

      {tab === 'diff' && (
        <>
          <div className="card">
            <div className="cmp">
              <div>
                <div className="field-label">Versi lama</div>
                <textarea className="field" rows={10} spellCheck={false} value={a} onChange={(e) => setA(e.target.value)} />
              </div>
              <div>
                <div className="field-label">Versi baru</div>
                <textarea className="field" rows={10} spellCheck={false} value={b} onChange={(e) => setB(e.target.value)} />
              </div>
            </div>
            <div className="row">
              <button className="btn primary" onClick={runDiff}>Bandingkan</button>
            </div>
          </div>
          {diff && (
            <div className="card">
              <div className="msg">+{diff.stats.added} baris ditambah · −{diff.stats.removed} dihapus · {diff.stats.same} sama</div>
              <pre>
                {diff.ops.map((o, i) => (
                  <div key={i} style={{ color: o.type === 'add' ? 'var(--ok)' : o.type === 'del' ? 'var(--err)' : 'inherit' }}>
                    {o.type === 'add' ? '+ ' : o.type === 'del' ? '- ' : '  '}{o.text}
                  </div>
                ))}
              </pre>
            </div>
          )}
        </>
      )}

      {tab === 'search' && (
        <>
          <div className="card">
            <div className="row" style={{ marginTop: 0 }}>
              <select className="field" value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Pilih proyek" style={{ maxWidth: 320 }}>
                <option value="">{projects.length ? 'Pilih proyek…' : 'Belum ada proyek tersimpan'}</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.mode})</option>)}
              </select>
            </div>
            <div className="row">
              <input className="field grow" placeholder="Kata kunci" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Kata kunci" />
              <button className="btn primary" onClick={runSearch} disabled={busy || !query}>{busy ? 'Mencari…' : 'Cari'}</button>
            </div>
            <div className="row muted">
              <label><input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} /> Regex</label>
              <label><input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} /> Peka huruf besar</label>
            </div>
          </div>
          {found && (
            <div className="card">
              <div className="msg">
                {found.matches.length} hasil di {found.filesSearched} file{found.truncated ? ' (dipotong, ubah kata kunci untuk hasil lebih sedikit)' : ''}
              </div>
              {found.matches.map((m, i) => (
                <div className="check" key={i}>
                  <span className="tag INFO">{m.path}:{m.line}:{m.column}</span> <code>{m.text}</code>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

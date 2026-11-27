'use client';

import { useEffect, useMemo, useState } from 'react';
import { impactOf, tracePath } from '../../lib/code-dna.js';

const TABS = { ringkasan: 'Ringkasan', graf: 'Graf', dampak: 'Dampak', deadcode: 'Dead code', arsitektur: 'Arsitektur', blueprint: 'Blueprint' };
const GRAPH_MAX = 60;
const COL_W = 180;
const ROW_H = 46;
const NODE_W = 156;
const NODE_H = 32;

// Susunan graf berlapis: kolom = kedalaman dari entry (perkiraan), baris = urutan dalam kolom.
// File yang tidak terjangkau dari entry ditaruh di kolom paling kanan.
function layoutGraph(result) {
  const depth = new Map();
  for (const j of result.journey) if (!depth.has(j.path)) depth.set(j.path, j.depth);
  const last = depth.size ? Math.max(...depth.values()) + 1 : 0;
  const all = result.nodes.map((n) => n.path);
  const shown = all.slice(0, GRAPH_MAX);
  const shownSet = new Set(shown);
  const cols = new Map();
  for (const p of shown) {
    const d = depth.has(p) ? depth.get(p) : last;
    if (!cols.has(d)) cols.set(d, []);
    cols.get(d).push(p);
  }
  const pos = new Map();
  for (const [d, list] of cols) {
    list.forEach((p, i) => pos.set(p, { x: 20 + d * COL_W, y: 20 + i * ROW_H }));
  }
  const width = 20 + (last + 1) * COL_W + NODE_W;
  const height = 40 + Math.max(1, ...[...cols.values()].map((l) => l.length)) * ROW_H;
  const edges = result.edges.filter((e) => shownSet.has(e.from) && shownSet.has(e.to));
  const entries = new Set(result.entries);
  const orphans = new Set(result.orphans);
  return { pos, edges, width, height, entries, orphans, total: all.length };
}

function label(path) {
  return path.length > 24 ? '…' + path.slice(-23) : path;
}

export default function CodeDnaPanel({ user, membership, onLogin }) {
  const isPro = membership?.plan === 'PRO';
  const [projects, setProjects] = useState([]);
  const [pid, setPid] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('ringkasan');
  const [sel, setSel] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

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

  async function analyze() {
    if (!pid) {
      setError('Pilih proyek dulu.');
      return;
    }
    setBusy('analyze');
    setError('');
    setData(null);
    try {
      const r = await fetch('/api/code-dna', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: Number(pid) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || 'Analisis gagal.');
        return;
      }
      setData(d);
      const first = d.result.nodes[0]?.path || '';
      setSel(first);
      setFrom(d.result.entries[0] || first);
      setTo(first);
      setTab('ringkasan');
    } catch {
      setError('Tidak bisa terhubung ke server. Coba lagi.');
    } finally {
      setBusy('');
    }
  }

  const result = data?.result || null;
  const graph = useMemo(() => (result ? layoutGraph(result) : null), [result]);
  const impact = useMemo(() => (result && sel ? impactOf(result, sel) : null), [result, sel]);
  const trace = useMemo(() => (result && from && to ? tracePath(result, from, to) : null), [result, from, to]);

  function downloadBlueprint() {
    if (!data?.blueprint) return;
    const url = URL.createObjectURL(new Blob([data.blueprint], { type: 'text/markdown' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = (data.name || 'blueprint').replace(/[^\w.-]+/g, '-') + '-blueprint.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  if (!user) {
    return (
      <div className="card">
        <div className="row">
          <span className="muted">Masuk untuk memakai CODE DNA.</span>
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
          <span className="muted">CODE DNA tersedia untuk paket PRO.</span>
          <span className="grow" />
          <a className="btn sm" href="#upgrade">Lihat paket</a>
        </div>
      </div>
    );
  }

  const files = result ? result.nodes.map((n) => n.path) : [];

  return (
    <div className="dna-root">
      <div className="card">
        <div className="row" style={{ marginTop: 0 }}>
          <select className="field" value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Pilih proyek" style={{ maxWidth: 320 }}>
            <option value="">{projects.length ? 'Pilih proyek…' : 'Belum ada proyek tersimpan'}</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.mode})</option>)}
          </select>
          <button className="btn primary" onClick={analyze} disabled={busy === 'analyze' || !pid}>
            {busy === 'analyze' ? 'Menganalisis…' : 'Analisis'}
          </button>
          {result && (
            <span className="msg">Skor {result.health.score}/100</span>
          )}
        </div>
        <p className="hint">
          Analisis membaca berkas proyek yang tersimpan di server dan menghitung hubungan impor. Hasilnya perkiraan dari kode statis,
          bukan alur runtime. Proyek perlu disimpan dulu di Project Saya atau App Builder.
        </p>
        {error && <p className="err" style={{ marginTop: 8 }}>{error}</p>}
      </div>

      {busy === 'analyze' && <div className="card"><div className="empty">Membaca dan menganalisis berkas…</div></div>}

      {!result && busy !== 'analyze' && !error && (
        <div className="card"><div className="empty">Pilih proyek lalu tekan Analisis untuk melihat DNA proyek.</div></div>
      )}

      {result && (
        <>
          <div className="card">
            <div className="seg dna-tabs" role="group" aria-label="Bagian CODE DNA">
              {Object.entries(TABS).map(([k, label_]) => (
                <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label_}</button>
              ))}
            </div>
          </div>

          {tab === 'ringkasan' && (
            <div className="card">
              <div className="dna-stats">
                <div className="dna-stat"><b>{result.summary.files}</b><small>Berkas</small></div>
                <div className="dna-stat"><b>{result.summary.analyzed}</b><small>Dianalisis</small></div>
                <div className="dna-stat"><b>{result.summary.edges}</b><small>Hubungan</small></div>
                <div className="dna-stat"><b>{result.summary.lines}</b><small>Baris</small></div>
                <div className="dna-stat"><b>{result.externals.length}</b><small>Dependency eksternal</small></div>
                <div className="dna-stat"><b>{result.entries.length}</b><small>Entry point</small></div>
              </div>
              <div className="msg" style={{ marginTop: 12 }}>Skor kesehatan: {result.health.score}/100</div>
              <p className="hint">{result.health.method}</p>
              <div className="checks">
                {result.health.breakdown.map((b) => (
                  <div className="check" key={b.key}>
                    <span>{b.label}: {b.count} temuan</span>
                    <span className="grow" />
                    <span className={b.penalty ? 'err' : 'ok'}>−{b.penalty}</span>
                  </div>
                ))}
              </div>
              <div className="msg" style={{ marginTop: 12 }}>Entry point</div>
              {result.entries.length ? result.entries.map((e) => <div key={e} className="hint">{e}</div>) : <div className="empty">Tidak ditemukan entry yang jelas.</div>}
              {result.notes.length > 0 && (
                <>
                  <div className="msg" style={{ marginTop: 12 }}>Catatan</div>
                  {result.notes.slice(0, 20).map((n, i) => <div key={i} className="hint">{n}</div>)}
                </>
              )}
            </div>
          )}

          {tab === 'graf' && graph && (
            <div className="card">
              <div className="msg">Graf impor. Kolom = kedalaman dari entry (perkiraan). Klik file untuk memilihnya di tab Dampak.</div>
              <p className="hint">
                Menampilkan {Math.min(GRAPH_MAX, graph.total)} dari {graph.total} berkas. Zoom, pan, dan seret node belum tersedia.
              </p>
              <div className="dna-graph">
                <svg width={graph.width} height={graph.height} role="img" aria-label="Graf hubungan file">
                  {graph.edges.map((e, i) => {
                    const a = graph.pos.get(e.from);
                    const b = graph.pos.get(e.to);
                    if (!a || !b) return null;
                    return <line key={i} className="dna-edge" x1={a.x + NODE_W} y1={a.y + NODE_H / 2} x2={b.x} y2={b.y + NODE_H / 2} />;
                  })}
                  {[...graph.pos.entries()].map(([p, c]) => {
                    const cls = 'dna-node' + (graph.entries.has(p) ? ' dna-entry' : '') + (graph.orphans.has(p) ? ' dna-orphan' : '') + (sel === p ? ' dna-sel' : '');
                    return (
                      <g key={p} className={cls} onClick={() => { setSel(p); setTab('dampak'); }} style={{ cursor: 'pointer' }}>
                        <rect x={c.x} y={c.y} width={NODE_W} height={NODE_H} rx={8} />
                        <text x={c.x + 10} y={c.y + 21}>{label(p)}</text>
                        <title>{p}</title>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="hint">Hijau: entry. Merah: file yatim. Garis: hubungan impor atau referensi.</div>
            </div>
          )}

          {tab === 'dampak' && (
            <div className="card">
              <div className="ab-field">
                <span className="field-label">File yang diubah</span>
                <select className="field" value={sel} onChange={(e) => setSel(e.target.value)}>
                  {files.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </div>
              {impact && (
                <>
                  <div className="msg" style={{ marginTop: 12 }}>File yang terdampak: {impact.affected.length}</div>
                  {impact.affected.length === 0 && <div className="empty">Tidak ada file yang mengimpor file ini.</div>}
                  {impact.affected.map((a) => <div key={a.path} className="hint">{'  '.repeat(a.depth - 1)}• {a.path} (kedalaman {a.depth})</div>)}
                  <div className="msg" style={{ marginTop: 12 }}>Area yang perlu diuji ulang (kedalaman 1–2)</div>
                  {impact.retest.length ? impact.retest.map((p) => <div key={p} className="hint">{p}</div>) : <div className="hint">Tidak ada.</div>}
                  <div className="msg" style={{ marginTop: 12 }}>File ini mengimpor</div>
                  {impact.outgoing.length ? impact.outgoing.map((o, i) => <div key={i} className="hint">{o.to} ({o.kind}, baris {o.line})</div>) : <div className="hint">Tidak ada impor lokal.</div>}
                </>
              )}
              <div className="msg" style={{ marginTop: 16 }}>Jalur impor (trace)</div>
              <div className="row" style={{ marginTop: 6 }}>
                <select className="field" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Dari">
                  {files.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
                <select className="field" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Ke">
                  {files.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </div>
              {trace === null && <div className="hint">Tidak ada jalur impor dari {from} ke {to}.</div>}
              {trace && trace.length === 0 && <div className="hint">Pilih dua file yang berbeda.</div>}
              {trace && trace.map((s, i) => <div key={i} className="hint">{s.from} → {s.to} ({s.kind}, baris {s.line})</div>)}
            </div>
          )}

          {tab === 'deadcode' && (
            <div className="card">
              <div className="msg">Import tidak terpakai (perkiraan): {result.unusedImports.length}</div>
              {result.unusedImports.length === 0 && <div className="empty">Tidak ditemukan.</div>}
              {result.unusedImports.slice(0, 200).map((u, i) => <div key={i} className="hint">{u.file}:{u.line} · {u.name} dari {u.from}</div>)}
              <div className="msg" style={{ marginTop: 12 }}>Fungsi dan komponen tidak terpakai (perkiraan): {result.unusedFunctions.length}</div>
              {result.unusedFunctions.length === 0 && <div className="empty">Tidak ditemukan.</div>}
              {result.unusedFunctions.slice(0, 200).map((u, i) => <div key={i} className="hint">{u.file}:{u.line} · {u.component ? 'komponen' : 'fungsi'} {u.name}</div>)}
              <div className="msg" style={{ marginTop: 12 }}>File yatim: {result.orphans.length}</div>
              {result.orphans.length === 0 && <div className="empty">Tidak ditemukan.</div>}
              {result.orphans.map((p) => <div key={p} className="hint">{p}</div>)}
              <div className="msg" style={{ marginTop: 12 }}>Dependency dideklarasi tapi tidak dipakai: {result.unusedDeps.length}</div>
              {result.unusedDeps.map((d) => <div key={d} className="hint">{d}</div>)}
              <p className="hint">Perkiraan: nama yang sama di berkas lain dihitung sebagai terpakai, jadi temuan bisa kurang lengkap.</p>
            </div>
          )}

          {tab === 'arsitektur' && (
            <div className="card">
              <div className="msg">Dependency sirkular: {result.cycles.length}</div>
              {result.cycles.length === 0 && <div className="empty">Tidak ditemukan.</div>}
              {result.cycles.map((c, i) => <div key={i} className="hint">{c.join(' ↔ ')}</div>)}
              <div className="msg" style={{ marginTop: 12 }}>Referensi rusak: {result.broken.length}</div>
              {result.broken.length === 0 && <div className="empty">Tidak ditemukan.</div>}
              {result.broken.slice(0, 200).map((b, i) => <div key={i} className="hint">{b.file}:{b.line} · {b.detail}</div>)}
              <div className="msg" style={{ marginTop: 12 }}>File kompleks: {result.complex.length}</div>
              {result.complex.length === 0 && <div className="empty">Tidak ditemukan.</div>}
              {result.complex.map((c) => <div key={c.file} className="hint">{c.file}: {c.reasons.join(', ')}</div>)}
              <div className="msg" style={{ marginTop: 12 }}>Dependency eksternal</div>
              {result.externals.length === 0 && <div className="empty">Tidak ada.</div>}
              {result.externals.map((x) => (
                <div key={x.pkg} className="hint">{x.pkg}{x.declared ? '' : ' (belum dideklarasi di package.json)'} · dipakai di {x.files.length} berkas</div>
              ))}
              <div className="msg" style={{ marginTop: 12 }}>Blok kode duplikat (jendela 6 baris): {result.duplicateGroups}</div>
              {result.duplicates.length === 0 && <div className="empty">Tidak ditemukan.</div>}
              {result.duplicates.slice(0, 20).map((d, i) => (
                <div key={i} className="hint">{d.count}× · {d.locations.map((l) => `${l.file}:${l.line}`).join(', ')}</div>
              ))}
            </div>
          )}

          {tab === 'blueprint' && (
            <div className="card">
              <div className="row" style={{ marginTop: 0 }}>
                <span className="msg">Blueprint dibuat dari hasil analisis</span>
                <span className="grow" />
                <button className="btn sm primary" onClick={downloadBlueprint}>Unduh Markdown</button>
              </div>
              <textarea className="ab-editor" readOnly spellCheck={false} value={data.blueprint} aria-label="Isi blueprint" />
            </div>
          )}
        </>
      )}
    </div>
  );
}

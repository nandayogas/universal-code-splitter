'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tracePath } from '../../lib/code-dna.js';
import { buildExplorerModel, relationsOf, filterModel, forceLayout, folderTree, exportMap, NODE_KINDS } from '../../lib/project-explorer.js';

const W = 900;
const H = 600;
const NODE_R = 9;
const KIND_LABEL = { entry: 'Entry', orphan: 'Yatim', broken: 'Referensi rusak', normal: 'Biasa' };
const MIN_K = 0.2;
const MAX_K = 4;

function short(p) {
  const base = p.split('/').pop();
  return base.length > 22 ? base.slice(0, 21) + '…' : base;
}

function download(name, content, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function Tree({ node, onPick, sel, depth = 0 }) {
  const [open, setOpen] = useState(depth < 1);
  return (
    <div>
      {node.name && (
        <button className="pe-folder" style={{ paddingLeft: depth * 14 }} onClick={() => setOpen(!open)}>
          {open ? '▾' : '▸'} {node.name}/ <small>{node.fileCount}</small>
        </button>
      )}
      {(open || !node.name) && (
        <>
          {node.folders.map((f) => <Tree key={f.path} node={f} onPick={onPick} sel={sel} depth={depth + (node.name ? 1 : 0)} />)}
          {node.files.map((f) => (
            <button key={f.path} className={'pe-file' + (sel === f.path ? ' on' : '')} style={{ paddingLeft: (depth + (node.name ? 1 : 0)) * 14 + 6 }} onClick={() => onPick(f.path)}>
              {short(f.path)} <small className={'pe-k pe-k-' + f.kind}>{f.kind === 'normal' ? '' : KIND_LABEL[f.kind]}</small>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

export default function ProjectExplorerPanel({ user, membership, onLogin }) {
  const isPro = membership?.plan === 'PRO';
  const [projects, setProjects] = useState([]);
  const [pid, setPid] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const [tab, setTab] = useState('graf');
  const [query, setQuery] = useState('');
  const [kinds, setKinds] = useState([]);
  const [langs, setLangs] = useState([]);
  const [edgeKinds, setEdgeKinds] = useState([]);
  const [folder, setFolder] = useState('');
  const [hideIsolated, setHideIsolated] = useState(false);
  const [focusOn, setFocusOn] = useState(false);
  const [hops, setHops] = useState(1);
  const [sel, setSel] = useState('');
  const [traceTo, setTraceTo] = useState('');
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [moved, setMoved] = useState(() => new Map());
  const [layoutKey, setLayoutKey] = useState(0);

  const svgRef = useRef(null);
  const gesture = useRef(null);
  const pointers = useRef(new Map());
  const viewRef = useRef(view);
  viewRef.current = view;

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

  async function load() {
    if (!pid) { setError('Pilih proyek dulu.'); return; }
    setBusy(true);
    setError('');
    setData(null);
    try {
      const r = await fetch('/api/project-explorer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: Number(pid) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'Analisis gagal.'); return; }
      setData(d);
      setSel(''); setTraceTo(''); setQuery(''); setKinds([]); setLangs([]); setEdgeKinds([]); setFolder('');
      setFocusOn(false); setHideIsolated(false); setMoved(new Map()); setTab('graf');
    } catch {
      setError('Tidak bisa terhubung ke server. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  const result = data?.result || null;
  const model = useMemo(() => (result ? buildExplorerModel(result) : null), [result]);
  const shown = useMemo(
    () => filterModel(model, { query, kinds, langs, edgeKinds, folder, hideIsolated, focus: focusOn && sel ? sel : null, hops }),
    [model, query, kinds, langs, edgeKinds, folder, hideIsolated, focusOn, sel, hops],
  );
  const baseLayout = useMemo(
    () => forceLayout(shown.nodes, shown.edges, { width: W, height: H }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown.nodes.map((n) => n.path).join('|'), shown.edges.length, layoutKey],
  );
  const posOf = useCallback((p) => moved.get(p) || baseLayout.get(p), [moved, baseLayout]);
  const rel = useMemo(() => (model && sel ? relationsOf(model, sel) : null), [model, sel]);
  const trace = useMemo(() => (result && sel && traceTo && sel !== traceTo ? tracePath(result, sel, traceTo) : undefined), [result, sel, traceTo]);
  const traceEdges = useMemo(() => new Set((trace || []).map((s) => s.from + '>' + s.to)), [trace]);
  const tree = useMemo(() => (model ? folderTree(model.nodes) : null), [model]);
  const linked = useMemo(() => {
    const s = new Set();
    if (rel) { for (const i of rel.imports) s.add(i.path); for (const i of rel.importedBy) s.add(i.path); }
    return s;
  }, [rel]);

  const fit = useCallback(() => {
    const el = svgRef.current;
    if (!el || !shown.nodes.length) { setView({ x: 0, y: 0, k: 1 }); return; }
    const r = el.getBoundingClientRect();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of shown.nodes) {
      const p = posOf(n.path);
      if (!p) continue;
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
    const bw = Math.max(1, x1 - x0 + 160);
    const bh = Math.max(1, y1 - y0 + 80);
    const k = Math.max(MIN_K, Math.min(MAX_K, Math.min(r.width / bw, r.height / bh)));
    setView({ k, x: r.width / 2 - ((x0 + x1) / 2) * k, y: r.height / 2 - ((y0 + y1) / 2) * k });
  }, [shown.nodes, posOf]);

  // Pas layar setiap kali himpunan node berubah (analisis baru, filter, fokus).
  const nodeSig = shown.nodes.map((n) => n.path).join('|');
  useEffect(() => { if (tab === 'graf' && result) fit(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [nodeSig, layoutKey, tab, result]);

  function zoomAt(factor, cx, cy) {
    const v = viewRef.current;
    const k = Math.max(MIN_K, Math.min(MAX_K, v.k * factor));
    const f = k / v.k;
    setView({ k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f });
  }
  function zoomCenter(factor) {
    const r = svgRef.current?.getBoundingClientRect();
    if (r) zoomAt(factor, r.width / 2, r.height / 2);
  }

  useEffect(() => {
    const el = svgRef.current;
    if (!el || tab !== 'graf') return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [tab, result]);

  function local(e) {
    const r = svgRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onPointerDown(e) {
    const svg = svgRef.current;
    svg.setPointerCapture?.(e.pointerId);
    const pt = local(e);
    pointers.current.set(e.pointerId, pt);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, k0: viewRef.current.k };
      return;
    }
    const nodeEl = e.target.closest?.('[data-node]');
    if (nodeEl) {
      const path = nodeEl.getAttribute('data-node');
      const p = posOf(path);
      const v = viewRef.current;
      gesture.current = { type: 'node', path, start: pt, off: { x: (pt.x - v.x) / v.k - p.x, y: (pt.y - v.y) / v.k - p.y }, dragged: false };
    } else {
      gesture.current = { type: 'pan', start: pt, v0: viewRef.current, dragged: false };
    }
  }
  function onPointerMove(e) {
    if (!pointers.current.has(e.pointerId)) return;
    const pt = local(e);
    pointers.current.set(e.pointerId, pt);
    const g = gesture.current;
    if (!g) return;
    if (g.type === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const k = Math.max(MIN_K, Math.min(MAX_K, g.k0 * (d / g.d0)));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const v = viewRef.current;
      const f = k / v.k;
      setView({ k, x: mid.x - (mid.x - v.x) * f, y: mid.y - (mid.y - v.y) * f });
      return;
    }
    if (Math.hypot(pt.x - g.start?.x, pt.y - g.start?.y) > 4) g.dragged = true;
    if (g.type === 'pan' && g.dragged) {
      setView({ ...g.v0, x: g.v0.x + (pt.x - g.start.x), y: g.v0.y + (pt.y - g.start.y) });
    } else if (g.type === 'node' && g.dragged) {
      const v = viewRef.current;
      const nx = (pt.x - v.x) / v.k - g.off.x;
      const ny = (pt.y - v.y) / v.k - g.off.y;
      setMoved((m) => new Map(m).set(g.path, { x: nx, y: ny }));
    }
  }
  function onPointerUp(e) {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size < 2 && g?.type === 'pinch') { gesture.current = null; return; }
    if (g && !g.dragged && g.type === 'node') setSel(g.path);
    if (g && !g.dragged && g.type === 'pan') setSel('');
    if (pointers.current.size === 0) gesture.current = null;
  }

  function toggle(list, setList, v) {
    setList(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  }

  function doExport(format) {
    const out = exportMap(model, format, { name: data.name, view: shown });
    if (!out.ok) { setError(out.error); return; }
    download((data.name || 'proyek').replace(/[^\w.-]+/g, '-') + '-peta.' + out.ext, out.content, out.mime);
  }

  if (!user) {
    return (
      <div className="card"><div className="row">
        <span className="muted">Masuk untuk memakai Project Explorer.</span><span className="grow" />
        <button className="btn sm" onClick={onLogin}>Masuk</button>
      </div></div>
    );
  }
  if (!isPro) {
    return (
      <div className="card"><div className="row">
        <span className="muted">Project Explorer tersedia untuk paket PRO.</span><span className="grow" />
        <a className="btn sm" href="#upgrade">Lihat paket</a>
      </div></div>
    );
  }

  const files = model ? model.nodes.map((n) => n.path) : [];

  return (
    <div className="dna-root">
      <div className="card">
        <div className="row" style={{ marginTop: 0 }}>
          <select className="field" value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Pilih proyek" style={{ maxWidth: 320 }}>
            <option value="">{projects.length ? 'Pilih proyek…' : 'Belum ada proyek tersimpan'}</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.mode})</option>)}
          </select>
          <button className="btn primary" onClick={load} disabled={busy || !pid}>{busy ? 'Memuat…' : 'Jelajahi'}</button>
        </div>
        <p className="hint">
          Graf dibangun dari analisis statis CODE DNA: setiap titik adalah berkas proyek, setiap garis adalah impor atau referensi yang terbaca.
          Impor dinamis dengan variabel dan alur runtime tidak terlihat. Bahasa tanpa parser tidak punya garis.
        </p>
        {error && <p className="err" style={{ marginTop: 8 }}>{error}</p>}
      </div>

      {busy && <div className="card"><div className="empty">Membaca dan menganalisis berkas…</div></div>}
      {!model && !busy && !error && <div className="card"><div className="empty">Pilih proyek lalu tekan Jelajahi.</div></div>}

      {model && (
        <>
          <div className="card">
            <div className="seg dna-tabs" role="group" aria-label="Tampilan Project Explorer">
              {[['graf', 'Graf'], ['folder', 'Folder'], ['masalah', 'Temuan']].map(([k, l]) => (
                <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
              ))}
            </div>
            <div className="row pe-filters">
              <input className="field" placeholder="Cari file…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Cari file" style={{ maxWidth: 220 }} />
              <select className="field" value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Filter folder" style={{ maxWidth: 200 }}>
                <option value="">Semua folder</option>
                {model.folders.filter((f) => f !== '.').map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
              <label className="pe-check"><input type="checkbox" checked={hideIsolated} onChange={(e) => setHideIsolated(e.target.checked)} /> Sembunyikan tanpa hubungan</label>
            </div>
            <div className="pe-chips" aria-label="Filter jenis file">
              {NODE_KINDS.map((k) => (
                <button key={k} className={'pe-chip pe-k-' + k + (kinds.includes(k) ? ' on' : '')} onClick={() => toggle(kinds, setKinds, k)}>{KIND_LABEL[k]}</button>
              ))}
              {model.langs.map((l) => (
                <button key={l} className={'pe-chip' + (langs.includes(l) ? ' on' : '')} onClick={() => toggle(langs, setLangs, l)}>{l}</button>
              ))}
            </div>
            {model.edgeKinds.length > 0 && (
              <div className="pe-chips" aria-label="Filter jenis hubungan">
                <small className="muted">Hubungan:</small>
                {model.edgeKinds.map((k) => (
                  <button key={k} className={'pe-chip' + (edgeKinds.includes(k) ? ' on' : '')} onClick={() => toggle(edgeKinds, setEdgeKinds, k)}>{k}</button>
                ))}
              </div>
            )}
            <div className="hint">
              Menampilkan {shown.nodes.length} dari {model.nodes.length} berkas, {shown.edges.length} dari {model.edges.length} hubungan.
              {shown.truncated && ` Dibatasi ke ${shown.nodes.length} berkas paling terhubung; persempit filter untuk melihat sisanya.`}
            </div>
          </div>

          {tab === 'graf' && (
            <div className="pe-grid">
              <div className="card pe-canvas-card">
                <div className="row pe-tools" style={{ marginTop: 0 }}>
                  <button className="btn sm" onClick={() => zoomCenter(1.25)} aria-label="Perbesar">＋</button>
                  <button className="btn sm" onClick={() => zoomCenter(1 / 1.25)} aria-label="Perkecil">−</button>
                  <button className="btn sm" onClick={fit}>Pas layar</button>
                  <button className="btn sm" onClick={() => { setMoved(new Map()); setLayoutKey((n) => n + 1); }}>Susun ulang</button>
                  <span className="grow" />
                  <small className="muted">Zoom {Math.round(view.k * 100)}%</small>
                </div>
                {shown.nodes.length === 0 ? (
                  <div className="empty">Tidak ada berkas yang cocok dengan filter.</div>
                ) : (
                  <svg
                    ref={svgRef}
                    className="pe-svg"
                    role="img"
                    aria-label="Graf hubungan file"
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                  >
                    <defs>
                      <marker id="pe-arrow" viewBox="0 0 10 10" refX="16" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M0 0L10 5L0 10z" className="pe-arrow" />
                      </marker>
                    </defs>
                    <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                      {shown.edges.map((e, i) => {
                        const a = posOf(e.from);
                        const b = posOf(e.to);
                        if (!a || !b) return null;
                        const onTrace = traceEdges.has(e.from + '>' + e.to);
                        const hot = sel && (e.from === sel || e.to === sel);
                        return (
                          <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} markerEnd="url(#pe-arrow)"
                            className={'pe-edge' + (hot ? ' hot' : '') + (onTrace ? ' trace' : '')} strokeWidth={(onTrace ? 3 : hot ? 2 : 1.2) / Math.sqrt(view.k)} />
                        );
                      })}
                      {shown.nodes.map((n) => {
                        const p = posOf(n.path);
                        if (!p) return null;
                        const dim = sel && n.path !== sel && !linked.has(n.path);
                        return (
                          <g key={n.path} data-node={n.path} transform={`translate(${p.x} ${p.y})`}
                            className={'pe-node pe-k-' + n.kind + (sel === n.path ? ' sel' : '') + (dim ? ' dim' : '') + (n.inCycle ? ' cyc' : '')}>
                            <circle r={NODE_R + Math.min(8, Math.sqrt(n.inDeg) * 2.5)} />
                            <text y={-NODE_R - 6} textAnchor="middle">{short(n.path)}</text>
                            <title>{n.path}</title>
                          </g>
                        );
                      })}
                    </g>
                  </svg>
                )}
                <div className="hint">
                  Seret latar untuk pan, roda mouse atau dua jari untuk zoom, seret titik untuk memindahkan. Di layar sentuh, tombol ＋ − dan Pas layar tersedia.
                  Hijau: entry. Kuning: yatim. Merah: punya referensi rusak. Garis putus pada titik: ikut dependency sirkular.
                </div>
              </div>

              <div className="card pe-side">
                {!rel && <div className="empty">Klik sebuah titik untuk melihat hubungannya, atau pilih file di bawah.</div>}
                <select className="field" value={sel} onChange={(e) => setSel(e.target.value)} aria-label="Pilih file">
                  <option value="">Pilih file…</option>
                  {files.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
                {rel && (
                  <>
                    <div className="msg" style={{ marginTop: 10 }}>{rel.node.path}</div>
                    <div className="hint">{rel.node.lang} · {rel.node.lines} baris · {KIND_LABEL[rel.node.kind]}{rel.node.inCycle ? ' · sirkular' : ''}</div>
                    {rel.node.exports.length > 0 && <div className="hint">Ekspor: {rel.node.exports.slice(0, 12).join(', ')}</div>}
                    <div className="msg" style={{ marginTop: 10 }}>Mengimpor ({rel.imports.length})</div>
                    {rel.imports.length === 0 && <div className="hint">Tidak ada.</div>}
                    {rel.imports.slice(0, 40).map((x, i) => <button key={i} className="pe-link" onClick={() => setSel(x.path)}>{x.path} <small>{x.kind}, baris {x.line}</small></button>)}
                    <div className="msg" style={{ marginTop: 10 }}>Diimpor oleh ({rel.importedBy.length})</div>
                    {rel.importedBy.length === 0 && <div className="hint">Tidak ada.</div>}
                    {rel.importedBy.slice(0, 40).map((x, i) => <button key={i} className="pe-link" onClick={() => setSel(x.path)}>{x.path} <small>{x.kind}, baris {x.line}</small></button>)}
                    {rel.broken.length > 0 && (
                      <>
                        <div className="msg err" style={{ marginTop: 10 }}>Referensi rusak ({rel.broken.length})</div>
                        {rel.broken.map((b, i) => <div key={i} className="hint">baris {b.line}: {b.detail}</div>)}
                      </>
                    )}
                    <div className="row" style={{ marginTop: 10 }}>
                      <label className="pe-check"><input type="checkbox" checked={focusOn} onChange={(e) => setFocusOn(e.target.checked)} /> Fokus tetangga</label>
                      <select className="field" value={hops} onChange={(e) => setHops(Number(e.target.value))} aria-label="Jarak fokus" style={{ maxWidth: 110 }}>
                        {[1, 2, 3].map((h) => <option key={h} value={h}>{h} langkah</option>)}
                      </select>
                    </div>
                    <div className="msg" style={{ marginTop: 10 }}>Jalur impor ke…</div>
                    <select className="field" value={traceTo} onChange={(e) => setTraceTo(e.target.value)} aria-label="Tujuan jalur">
                      <option value="">Pilih tujuan…</option>
                      {files.filter((f) => f !== sel).map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                    {trace === null && <div className="hint">Tidak ada jalur impor dari {sel} ke {traceTo}.</div>}
                    {trace && trace.map((s, i) => <div key={i} className="hint">{s.from} → {s.to} ({s.kind}, baris {s.line})</div>)}
                  </>
                )}
                <div className="msg" style={{ marginTop: 14 }}>Ekspor peta (sesuai filter)</div>
                <div className="row" style={{ marginTop: 6 }}>
                  <button className="btn sm" onClick={() => doExport('json')}>JSON</button>
                  <button className="btn sm" onClick={() => doExport('mermaid')}>Mermaid</button>
                  <button className="btn sm" onClick={() => doExport('markdown')}>Markdown</button>
                </div>
              </div>
            </div>
          )}

          {tab === 'folder' && tree && (
            <div className="card">
              <div className="msg">Struktur folder ({model.nodes.length} berkas)</div>
              <div className="pe-tree"><Tree node={tree} sel={sel} onPick={(p) => { setSel(p); setTab('graf'); }} /></div>
              <div className="hint">Klik berkas untuk membukanya di graf.</div>
            </div>
          )}

          {tab === 'masalah' && (
            <div className="card">
              <div className="msg">Referensi rusak: {model.brokenRefs.length}</div>
              {model.brokenRefs.length === 0 && <div className="empty">Tidak ditemukan.</div>}
              {model.brokenRefs.slice(0, 200).map((b, i) => <button key={i} className="pe-link" onClick={() => { setSel(b.file); setTab('graf'); }}>{b.file}:{b.line} <small>{b.detail}</small></button>)}
              <div className="msg" style={{ marginTop: 12 }}>File yatim: {model.nodes.filter((n) => n.kind === 'orphan').length}</div>
              {model.nodes.filter((n) => n.kind === 'orphan').map((n) => <button key={n.path} className="pe-link" onClick={() => { setSel(n.path); setTab('graf'); }}>{n.path}</button>)}
              <div className="msg" style={{ marginTop: 12 }}>Dependency sirkular: {model.cycles.length}</div>
              {model.cycles.length === 0 && <div className="empty">Tidak ditemukan.</div>}
              {model.cycles.map((c, i) => <div key={i} className="hint">{c.join(' ↔ ')}</div>)}
              <p className="hint">Entry dan file yatim bergantung pada heuristik CODE DNA; file yang dipakai lewat impor dinamis atau konfigurasi bisa tampak yatim.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

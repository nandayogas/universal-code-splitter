'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PROPS, TYPES, TEMPLATES, LIMITS, BLUEPRINT_FILE, THEME_DEFAULT, templateBlueprint, createNode, findNode,
  updateProps, removeNode, insertNode, moveNode, moveNodeTo, placeAt, cloneWithNewIds, countNodes, normalizeBlueprint,
} from '../../lib/app-builder.js';
import { prepareImport } from '../../lib/app-builder-import.js';
import { buildPreview } from '../../lib/splitter.js';
import { buildZip } from '../../lib/zip.js';
import { readZip } from '../../lib/unzip.js';

const VIEWPORTS = { desktop: '100%', tablet: '768px', mobile: '375px' };
const VIEW_LABEL = { desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile' };
const MODE_LABEL = { visual: 'Visual', code: 'Code', hybrid: 'Hybrid' };
const CONFIRM_OVERWRITE = 'Kode sudah diedit manual. Membuat ulang dari desain akan menimpa edit kode. Lanjutkan?';
const CONFIRM_IMPORT = 'Impor akan mengganti desain dan kode yang sedang dikerjakan. Lanjutkan?';
const MIME_TYPE = 'application/x-ab-type';
const MIME_NODE = 'application/x-ab-node';

function hasDragKind(e, mime) {
  return Array.from(e.dataTransfer?.types || []).includes(mime);
}

// Posisi jatuh relatif terhadap baris: tepi atas = sebelum, tepi bawah = sesudah,
// tengah = di dalam (hanya untuk container). Non-container dibagi dua di tengah.
function dropWhere(e, container) {
  const r = e.currentTarget.getBoundingClientRect();
  const y = (e.clientY - r.top) / Math.max(r.height, 1);
  if (y < 0.25) return 'before';
  if (y > 0.75) return 'after';
  if (container) return 'inside';
  return y < 0.5 ? 'before' : 'after';
}

// Mencari id induk sebuah node. null = root, undefined = tidak ditemukan.
function parentIdOf(list, id, parent = null) {
  for (const n of list) {
    if (n.id === id) return parent;
    if (n.children) {
      const r = parentIdOf(n.children, id, n.id);
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

function labelOf(n) {
  const p = n.props || {};
  const hint = p.text ?? p.placeholder ?? p.alt ?? '';
  return TYPES[n.type].label + (hint ? ' · ' + String(hint).slice(0, 24) : '');
}

// Panel App Builder (PRO). Semua pembuatan file dan build dilakukan di server (/api/app-builder/*).
// Panel ini menyimpan blueprint dan kode di state, lalu mengirimkannya untuk diperiksa ulang.
export default function AppBuilderPanel({ user, membership, onLogin }) {
  const isPro = membership?.plan === 'PRO';
  const [bp, setBp] = useState(() => templateBlueprint('blank'));
  const [files, setFiles] = useState([]);
  const [codeDirty, setCodeDirty] = useState(false);
  const [mode, setMode] = useState('visual');
  const [sel, setSel] = useState(null);
  const [vp, setVp] = useState('desktop');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [report, setReport] = useState(null);
  const [log, setLog] = useState([]);
  const [projectId, setProjectId] = useState(null);
  const [projectName, setProjectName] = useState('');
  const [saved, setSaved] = useState([]);
  const [dragOver, setDragOver] = useState(null);
  const [importInfo, setImportInfo] = useState(null);
  const reqRef = useRef(0);
  const timerRef = useRef(null);
  const importRef = useRef(null);
  const eff = bp.imported ? 'code' : mode; // proyek impor hanya punya mode Code

  const preview = useMemo(() => (files.length ? buildPreview(new Map(files)) : null), [files]);
  const selNode = sel ? findNode(bp.components, sel) : null;
  const total = countNodes(bp.components);

  useEffect(() => {
    if (!user || !isPro) return;
    regenerate(bp);
    loadSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isPro]);

  // Membuat ulang file dari blueprint lewat server. Ditunda sebentar agar ketikan tidak memicu banyak permintaan.
  function regenerate(next) {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => generateNow(next), 250);
  }

  async function generateNow(next) {
    if (next.imported) return; // proyek impor tidak dibuat ulang dari desain
    const id = ++reqRef.current;
    try {
      const r = await fetch('/api/app-builder/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blueprint: next }),
      });
      const d = await r.json().catch(() => ({}));
      if (id !== reqRef.current) return; // permintaan lama, abaikan
      if (!r.ok) {
        setError([d.error, ...(d.errors || [])].filter(Boolean).join(' '));
        return;
      }
      setFiles(d.files);
      setError('');
    } catch {
      if (id === reqRef.current) setError('Tidak bisa terhubung ke server. Coba lagi.');
    }
  }

  // Satu-satunya jalur untuk mengubah blueprint. Melindungi edit kode manual dari tertimpa tanpa sepengetahuan pengguna.
  function commit(next) {
    if (bp.imported) {
      setError('Proyek impor hanya bisa diedit di mode Code.');
      return false;
    }
    if (codeDirty && !window.confirm(CONFIRM_OVERWRITE)) return false;
    setBp(next);
    setCodeDirty(false);
    setNotice('');
    regenerate(next);
    return true;
  }

  function loadTemplate(key) {
    if (!window.confirm('Ganti desain dengan templat "' + TEMPLATES[key].label + '"?')) return;
    const next = templateBlueprint(key);
    setProjectId(null);
    setProjectName('');
    setSel(null);
    setImportInfo(null);
    if (bp.imported) setMode('visual');
    if (codeDirty) setCodeDirty(false);
    setBp(next);
    setCodeDirty(false);
    regenerate(next);
  }

  function addComponent(type) {
    if (total >= LIMITS.maxNodes) {
      setError(`Batas ${LIMITS.maxNodes} komponen tercapai.`);
      return;
    }
    const node = createNode(type);
    const parent = selNode && TYPES[selNode.type].container ? selNode.id : null;
    if (commit({ ...bp, components: insertNode(bp.components, parent, node) })) setSel(node.id);
  }

  function setProp(key, value) {
    if (!sel) return;
    commit({ ...bp, components: updateProps(bp.components, sel, key, value) });
  }

  function moveSel(dir) {
    if (!sel) return;
    commit({ ...bp, components: moveNode(bp.components, sel, dir) });
  }

  function duplicateSel() {
    if (!selNode) return;
    if (total + countNodes([selNode]) > LIMITS.maxNodes) {
      setError(`Batas ${LIMITS.maxNodes} komponen tercapai.`);
      return;
    }
    const pid = parentIdOf(bp.components, sel);
    const copy = cloneWithNewIds(selNode);
    if (commit({ ...bp, components: insertNode(bp.components, pid ?? null, copy) })) setSel(copy.id);
  }

  // Drag-and-drop desktop. Di layar sentuh tetap dipakai tombol naik/turun di bawah pohon.
  function applyPlacement(result, okText, newId) {
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    if (commit({ ...bp, components: result.list })) {
      setError('');
      setNotice(okText);
      if (newId) setSel(newId);
    }
  }

  function placeDropped(e, targetId, where) {
    const type = e.dataTransfer.getData(MIME_TYPE);
    const nodeId = e.dataTransfer.getData(MIME_NODE);
    if (type && TYPES[type]) {
      const node = createNode(type);
      applyPlacement(placeAt(bp.components, node, targetId, where), TYPES[type].label + ' ditambahkan.', node.id);
    } else if (nodeId) {
      applyPlacement(moveNodeTo(bp.components, nodeId, targetId, where), 'Komponen dipindahkan.');
    }
  }

  function onRowDragOver(e, n) {
    if (!hasDragKind(e, MIME_TYPE) && !hasDragKind(e, MIME_NODE)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = hasDragKind(e, MIME_TYPE) ? 'copy' : 'move';
    setDragOver({ id: n.id, where: dropWhere(e, TYPES[n.type].container) });
  }

  function onRowDrop(e, n) {
    e.preventDefault();
    e.stopPropagation();
    const where = dropWhere(e, TYPES[n.type].container);
    setDragOver(null);
    placeDropped(e, n.id, where);
  }

  function onTreeDragOver(e) {
    if (!hasDragKind(e, MIME_TYPE) && !hasDragKind(e, MIME_NODE)) return;
    e.preventDefault();
    setDragOver({ id: null, where: 'root' });
  }

  function onTreeDrop(e) {
    e.preventDefault();
    setDragOver(null);
    placeDropped(e, null, 'after');
  }

  function deleteSel() {
    if (!sel) return;
    if (commit({ ...bp, components: removeNode(bp.components, sel) })) setSel(null);
  }

  function editFile(path, content) {
    setFiles((fs) => fs.map(([p, c]) => (p === path ? [p, content] : [p, c])));
    setCodeDirty(true);
    setNotice('Kode diedit manual. Desain visual tidak ikut berubah dari kode.');
  }

  async function runBuild() {
    setBusy('build');
    setError('');
    try {
      const r = await fetch('/api/app-builder/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(codeDirty || bp.imported ? { blueprint: bp, files } : { blueprint: bp }),
      });
      const d = await r.json().catch(() => ({}));
      setLog(d.log || []);
      if (!r.ok) {
        setReport(null);
        setError(d.error || 'Build gagal.');
      } else {
        setReport(d.report);
      }
    } catch {
      setError('Tidak bisa terhubung ke server. Coba lagi.');
    } finally {
      setBusy('');
    }
  }

  function payloadFiles() {
    return [...files.filter(([p]) => p !== BLUEPRINT_FILE), [BLUEPRINT_FILE, JSON.stringify(bp, null, 2)]];
  }

  // Impor ZIP: berkas dibaca dan diperiksa di browser, lalu menjadi proyek kode saja.
  async function importZip(file) {
    if (!file) return;
    if ((bp.components.length || codeDirty || files.length) && !window.confirm(CONFIRM_IMPORT)) {
      if (importRef.current) importRef.current.value = '';
      return;
    }
    setBusy('import');
    setError('');
    try {
      const { entries } = await readZip(await file.arrayBuffer());
      const res = prepareImport(entries);
      if (!res.ok) {
        setError(res.errors.join(' '));
        return;
      }
      const name = file.name.replace(/\.zip$/i, '').replace(/[^\w .-]+/g, '-').trim().slice(0, LIMITS.maxName) || 'Proyek Impor';
      setBp({ name, theme: { ...THEME_DEFAULT }, components: [], imported: true });
      setFiles(res.files);
      setCodeDirty(false);
      setProjectId(null);
      setProjectName('');
      setSel(null);
      setMode('code');
      setReport(null);
      setLog([]);
      setImportInfo({ skipped: res.skipped, warnings: res.warnings });
      setNotice(`Diimpor ${res.files.length} berkas.`);
    } catch (err) {
      setError(err?.message || 'Gagal membaca berkas ZIP.');
    } finally {
      setBusy('');
      if (importRef.current) importRef.current.value = '';
    }
  }

  async function saveProject() {
    const name = (projectName || window.prompt('Nama proyek:', bp.name) || '').trim();
    if (!name) return;
    setBusy('save');
    setError('');
    try {
      const body = JSON.stringify({ name, mode: 'app-builder', notes: [], files: payloadFiles(), original: payloadFiles() });
      const url = projectId ? '/api/projects/' + projectId : '/api/projects';
      const r = await fetch(url, { method: projectId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: projectId ? JSON.stringify({ notes: [], files: payloadFiles() }) : body });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || 'Gagal menyimpan.');
        return;
      }
      if (!projectId) {
        setProjectId(d.project.id);
        setProjectName(name);
      }
      setNotice('Proyek App Builder tersimpan.');
      loadSaved();
    } catch {
      setError('Tidak bisa terhubung ke server. Coba lagi.');
    } finally {
      setBusy('');
    }
  }

  async function loadSaved() {
    try {
      const r = await fetch('/api/projects');
      const d = await r.json().catch(() => ({}));
      if (r.ok) setSaved((d.projects || []).filter((p) => p.mode === 'app-builder'));
    } catch {
      /* daftar kosong jika gagal dimuat */
    }
  }

  async function openSaved(id) {
    if (codeDirty && !window.confirm(CONFIRM_OVERWRITE)) return;
    setBusy('open');
    setError('');
    try {
      const r = await fetch('/api/projects/' + id);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || 'Gagal membuka proyek.');
        return;
      }
      const p = d.project;
      const entry = (p.files || []).find(([path]) => path === BLUEPRINT_FILE);
      let raw = null;
      try { raw = entry ? JSON.parse(entry[1]) : null; } catch { raw = null; }
      const norm = normalizeBlueprint(raw);
      if (!norm.ok) {
        setError('Blueprint proyek ini rusak: ' + norm.errors.join('; '));
        return;
      }
      setBp(norm.blueprint);
      if (norm.blueprint.imported) setMode('code');
      setImportInfo(null);
      setFiles((p.files || []).filter(([path]) => path !== BLUEPRINT_FILE));
      setCodeDirty(false);
      setProjectId(p.id);
      setProjectName(p.name);
      setSel(null);
      setNotice('Dibuka: ' + p.name);
    } catch {
      setError('Tidak bisa terhubung ke server. Coba lagi.');
    } finally {
      setBusy('');
    }
  }

  function downloadZip() {
    if (!files.length) return;
    const entries = payloadFiles().map(([name, content]) => ({ name, data: new TextEncoder().encode(content) }));
    const bytes = buildZip(entries);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = (bp.name.replace(/[^\w.-]+/g, '-') || 'app') + '.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ---------- tampilan ----------

  if (!user) {
    return (
      <div className="card">
        <div className="row">
          <span className="muted">Masuk untuk memakai App Builder.</span>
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
          <span className="muted">App Builder tersedia untuk paket PRO.</span>
          <span className="grow" />
          <a className="btn sm" href="#upgrade">Lihat paket</a>
        </div>
      </div>
    );
  }

  function renderTree(list, depth) {
    return list.map((n) => (
      <div key={n.id}>
        <button
          className={'ab-node' + (sel === n.id ? ' ab-on' : '') + (dragOver && dragOver.id === n.id ? ' ab-drop-' + dragOver.where : '')}
          style={{ paddingLeft: 10 + depth * 14 }}
          onClick={() => setSel(n.id)}
          draggable
          onDragStart={(e) => { e.dataTransfer.setData(MIME_NODE, n.id); e.dataTransfer.effectAllowed = 'move'; }}
          onDragEnd={() => setDragOver(null)}
          onDragOver={(e) => onRowDragOver(e, n)}
          onDragLeave={() => setDragOver(null)}
          onDrop={(e) => onRowDrop(e, n)}
        >
          {labelOf(n)}
        </button>
        {n.children && n.children.length > 0 && renderTree(n.children, depth + 1)}
      </div>
    ));
  }

  function renderField(key) {
    const spec = PROPS[key];
    const value = selNode?.props?.[key];
    const reset = (
      <button className="btn sm ghost" onClick={() => setProp(key, undefined)} aria-label={'Atur ulang ' + spec.label}>Atur ulang</button>
    );
    let input;
    if (spec.kind === 'text') {
      input = <input className="field" maxLength={spec.max} value={value ?? ''} onChange={(e) => setProp(key, e.target.value)} />;
    } else if (spec.kind === 'url') {
      input = <input className="field" type="url" placeholder="https://" value={value ?? ''} onChange={(e) => setProp(key, e.target.value)} />;
    } else if (spec.kind === 'color') {
      input = <input className="field" type="color" value={value ?? '#000000'} onChange={(e) => setProp(key, e.target.value)} />;
    } else if (spec.kind === 'num') {
      input = (
        <input
          className="field"
          type="number"
          min={spec.min}
          max={spec.max}
          value={value ?? ''}
          onChange={(e) => {
            if (e.target.value === '') return;
            const v = Math.min(spec.max, Math.max(spec.min, Math.round(Number(e.target.value))));
            setProp(key, Number.isFinite(v) ? v : spec.min);
          }}
        />
      );
    } else {
      input = (
        <select className="field" value={value ?? spec.options[0]} onChange={(e) => setProp(key, e.target.value)}>
          {spec.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    }
    return (
      <div className="ab-field" key={key}>
        <div className="row" style={{ marginTop: 0 }}>
          <span className="field-label">{spec.label}</span>
          <span className="grow" />
          {value !== undefined && reset}
        </div>
        {input}
      </div>
    );
  }

  const designPanel = (
    <div className="card ab-design">
      <div className="msg">Palet komponen</div>
      <div className="ab-palette">
        {Object.entries(TYPES).map(([type, spec]) => (
          <button
            key={type}
            className="btn sm ab-drag"
            draggable
            onDragStart={(e) => { e.dataTransfer.setData(MIME_TYPE, type); e.dataTransfer.effectAllowed = 'copy'; }}
            onClick={() => addComponent(type)}
            aria-label={'Tambah ' + spec.label}
          >
            + {spec.label}
          </button>
        ))}
      </div>
      <p className="hint">
        {selNode && TYPES[selNode.type].container
          ? 'Tombol palet akan memasukkan komponen ke dalam ' + TYPES[selNode.type].label + ' yang dipilih. '
          : 'Tombol palet menambahkan komponen di akhir halaman. '}
        Di desktop, seret komponen ke struktur: tepi atas atau bawah baris untuk menaruh sebelum atau sesudahnya,
        tengah container untuk memasukkannya ke dalam. Di layar sentuh gunakan tombol Naik dan Turun.
      </p>

      <div className="msg" style={{ marginTop: 12 }}>Struktur ({total}/{LIMITS.maxNodes})</div>
      <div
        className="ab-tree"
        onDragOver={onTreeDragOver}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(null); }}
        onDrop={onTreeDrop}
      >
        {bp.components.length === 0
          ? <div className="empty">Belum ada komponen. Tambahkan dari palet.</div>
          : renderTree(bp.components, 0)}
      </div>

      {selNode && (
        <div className="ab-selbar">
          <button className="btn sm" onClick={() => moveSel(-1)} aria-label="Naikkan">↑ Naik</button>
          <button className="btn sm" onClick={() => moveSel(1)} aria-label="Turunkan">↓ Turun</button>
          <button className="btn sm" onClick={duplicateSel}>Duplikat</button>
          <button className="btn sm danger" onClick={deleteSel}>Hapus</button>
        </div>
      )}

      <div className="msg" style={{ marginTop: 12 }}>
        {selNode ? 'Properti: ' + TYPES[selNode.type].label : 'Pilih komponen dari struktur untuk mengubah propertinya.'}
      </div>
      {selNode && TYPES[selNode.type].props.map((k) => renderField(k))}

      <div className="msg" style={{ marginTop: 12 }}>Halaman</div>
      <div className="ab-field">
        <span className="field-label">Nama aplikasi</span>
        <input className="field" maxLength={LIMITS.maxName} value={bp.name} onChange={(e) => commit({ ...bp, name: e.target.value })} />
      </div>
    </div>
  );

  const codePanel = (
    <div className="card ab-code">
      <div className="msg">Kode hasil generate. Edit di sini bersifat manual.</div>
      {files.length === 0 && <div className="empty">Belum ada kode. Ubah desain untuk membuat kode.</div>}
      {importInfo && importInfo.warnings.map((w) => <p key={w} className="hint">{w}</p>)}
      {importInfo && importInfo.skipped.length > 0 && (
        <details className="ab-skipped">
          <summary className="hint">{importInfo.skipped.length} berkas dilewati</summary>
          {importInfo.skipped.map((s) => <div key={s} className="hint">{s}</div>)}
        </details>
      )}
      {files.map(([path, content]) => (
        <div key={path} className="ab-file">
          <div className="msg">{path}</div>
          <textarea
            className="ab-editor"
            spellCheck={false}
            value={content}
            onChange={(e) => editFile(path, e.target.value)}
            aria-label={'Isi ' + path}
          />
        </div>
      ))}
      {codeDirty && !bp.imported && (
        <div className="row">
          <span className="msg">Kode sudah diedit manual.</span>
          <span className="grow" />
          <button className="btn sm" onClick={() => { setCodeDirty(false); setNotice(''); regenerate(bp); }}>
            Buat ulang dari desain
          </button>
        </div>
      )}
    </div>
  );

  const previewPanel = (
    <div className={'card ab-preview' + (eff === 'hybrid' ? ' ab-full' : '')}>
      <div className="row" style={{ marginTop: 0 }}>
        <div className="seg" role="group" aria-label="Ukuran pratinjau">
          {Object.keys(VIEWPORTS).map((k) => (
            <button key={k} className={vp === k ? 'on' : ''} onClick={() => setVp(k)}>{VIEW_LABEL[k]}</button>
          ))}
        </div>
        <span className="grow" />
        {!bp.imported && <button className="btn sm" onClick={() => generateNow(bp)}>Muat ulang</button>}
      </div>
      {preview
        ? <iframe title="Pratinjau aplikasi" sandbox="" className="ab-frame" style={{ width: VIEWPORTS[vp] }} srcDoc={preview} />
        : <div className="empty">Pratinjau muncul setelah ada komponen.</div>}

      <div className="msg" style={{ marginTop: 12 }}>Build dan konsol</div>
      <div className="row" style={{ marginTop: 6 }}>
        <button className="btn primary" onClick={runBuild} disabled={busy === 'build'}>
          {busy === 'build' ? 'Membangun…' : 'Build aplikasi'}
        </button>
        <button className="btn" onClick={saveProject} disabled={busy === 'save'}>
          {projectId ? 'Simpan perubahan' : 'Simpan proyek'}
        </button>
        <button className="btn" onClick={downloadZip} disabled={!files.length}>Unduh ZIP</button>
      </div>
      {log.length > 0 && (
        <div className="ab-console">
          {log.map((l, i) => <div key={i} className={'ab-log ab-' + l.level}>{l.text}</div>)}
        </div>
      )}
      {report && (
        <div className="checks" style={{ marginTop: 8 }}>
          {report.checks.map((c, i) => (
            <div className="check" key={i}>
              <span className={'ab-lvl ab-' + c.lvl}>{c.lvl}</span>
              <span>{c.m}</span>
            </div>
          ))}
        </div>
      )}
      <p className="hint">
        Build ini membuat dan memeriksa aplikasi web statis (HTML dan CSS). Belum ada bundler React atau Next.js,
        jadi pratinjau tidak menjalankan kode JavaScript dari komponen.
      </p>
    </div>
  );

  return (
    <div className="ab-root">
      <div className="card">
        <div className="row" style={{ marginTop: 0 }}>
          <div className="seg" role="group" aria-label="Mode kerja">
            {Object.keys(bp.imported ? { code: 1 } : MODE_LABEL).map((k) => (
              <button key={k} className={eff === k ? 'on' : ''} onClick={() => setMode(k)}>{MODE_LABEL[k]}</button>
            ))}
          </div>
          <span className="grow" />
          <span className="msg">{projectName ? 'Proyek: ' + projectName : 'Proyek baru (belum disimpan)'}</span>
        </div>
        <div className="row">
          {Object.entries(TEMPLATES).map(([key, t]) => (
            <button key={key} className="btn sm" onClick={() => loadTemplate(key)}>Templat: {t.label}</button>
          ))}
          <button className="btn sm" onClick={() => importRef.current?.click()} disabled={busy === 'import'}>
            {busy === 'import' ? 'Membaca ZIP…' : 'Impor ZIP'}
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".zip,application/zip"
            hidden
            aria-label="Pilih berkas ZIP untuk diimpor"
            onChange={(e) => importZip(e.target.files?.[0])}
          />
        </div>
        {bp.imported && (
          <p className="hint" style={{ marginTop: 8 }}>
            Proyek impor: hanya mode Code. Desain visual tidak dibuat dari kode yang sudah ada.
            Build di sini memeriksa berkas statis (HTML dan CSS).
          </p>
        )}
        {saved.length > 0 && (
          <div className="ab-saved">
            <div className="msg">Proyek App Builder tersimpan</div>
            {saved.map((p) => (
              <button key={p.id} className="btn sm" onClick={() => openSaved(p.id)} disabled={busy === 'open'}>
                {p.name}
              </button>
            ))}
          </div>
        )}
        {notice && <p className="ok" style={{ marginTop: 8 }}>{notice}</p>}
        {error && <p className="err" style={{ marginTop: 8 }}>{error}</p>}
      </div>

      <div className={'ab-grid ab-' + mode}>
        {eff !== 'code' && designPanel}
        {eff !== 'visual' && codePanel}
        {previewPanel}
      </div>
    </div>
  );
}

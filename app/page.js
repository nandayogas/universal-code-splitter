'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_BYTES,
  EXT,
  detectLanguage,
  splitProject,
  checkIntegrity,
  analyzeText,
  validateProject,
  buildPreview,
  supportFor,
} from '../lib/splitter.js';
import { buildZip } from '../lib/zip.js';
import { readZip } from '../lib/unzip.js';
import TopNav from './components/TopNav.js';
import CodeMonaco, { monacoLangForFile, monacoLangForLabel } from './components/MonacoEditor.js';
import StatCards from './components/StatCards.js';
import RecentProjects from './components/RecentProjects.js';
import Explorer from './components/Explorer.js';
import ProjectCards from './components/ProjectCards.js';
import GithubPush from './components/GithubPush.js';
import Sidebar, { NAV } from './components/Sidebar.js';
import { GithubMark } from './components/Brand.js';
import CommandPalette from './components/CommandPalette.js';

const enc = new TextEncoder();

const SAMPLE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Counter demo</title>
<style>
body{font-family:sans-serif;background:#f4f6fb;display:grid;place-items:center;height:100vh;margin:0}
button{padding:10px 18px;font-size:16px;border-radius:8px;border:0;background:#4f7cff;color:#fff}
p{font-size:28px}
</style>
</head>
<body>
<h1>Counter demo</h1>
<p id="count">0</p>
<button id="inc">Add one</button>
<script>
let n = 0;
document.getElementById('inc').addEventListener('click', () => {
  n += 1;
  document.getElementById('count').textContent = n;
});
</script>
</body>
</html>
`;

function pasteMap(text, lang) {
  if (!text.trim()) return new Map();
  if (text.length > MAX_BYTES) throw new Error('Input melebihi batas 2 MB.');
  let name;
  if (lang === 'html') name = 'index.html';
  else if (lang) name = 'source.' + lang;
  else name = detectLanguage('', text) === 'HTML' ? 'index.html' : 'source.txt';
  return new Map([[name, text]]);
}

async function readUploads(list) {
  const m = new Map();
  const skipped = [];
  let total = 0;
  const isBinary = (u8) => u8.subarray(0, 8192).includes(0);
  for (const f of list) {
    total += f.size;
    if (total > MAX_BYTES) throw new Error('Total unggahan melebihi 2 MB.');
    const buf = new Uint8Array(await f.arrayBuffer());
    if (/\.zip$/i.test(f.name)) {
      const { entries } = await readZip(buf);
      for (const [zp, data] of entries) {
        if (m.has(zp)) throw new Error('Path duplikat: ' + zp);
        if (isBinary(data)) {
          skipped.push(zp + ': berkas biner (gambar, font, dan sejenisnya), tidak dibaca.');
          continue;
        }
        m.set(zp, new TextDecoder().decode(data));
      }
      continue;
    }
    const p = (f.webkitRelativePath || f.name).replace(/\\/g, '/');
    if (m.has(p)) throw new Error('Path duplikat: ' + p);
    if (isBinary(buf)) {
      skipped.push(p + ': berkas biner, tidak dibaca.');
      continue;
    }
    m.set(p, new TextDecoder().decode(buf));
  }
  return { map: m, skipped };
}

function download(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function fmtSize(n) {
  return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
}

async function api(path, opts = {}) {
  const r = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json' },
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Permintaan gagal.');
  return d;
}

const GH_MESSAGES = {
  connected: 'GitHub berhasil terhubung.',
  denied: 'Otorisasi GitHub dibatalkan.',
  bad_state: 'Sesi otorisasi tidak valid. Coba hubungkan ulang.',
  login_required: 'Masuk ke aplikasi dulu, lalu hubungkan GitHub.',
  not_configured: 'GitHub belum diatur di server.',
  exchange_failed: 'Pertukaran token GitHub gagal. Periksa Client ID dan Client Secret.',
  profile_failed: 'Gagal membaca profil GitHub.',
  error: 'Terjadi kesalahan saat menghubungkan GitHub.',
};

const ACTIVITY_LABEL = {
  split: 'SPLIT', download: 'UNDUH', project: 'PROYEK', save: 'SIMPAN',
  rename: 'NAMA', duplicate: 'SALIN', delete: 'HAPUS', github_push: 'GITHUB',
};

const INPUT_LANG = { html: 'html', css: 'css', js: 'javascript', ts: 'typescript', py: 'python', txt: 'plaintext' };

const VIEWPORTS = {
  desktop: { label: 'Desktop', width: '100%' },
  tablet: { label: 'Tablet', width: '768px' },
  mobile: { label: 'Mobile', width: '390px' },
};

export default function Home() {
  const [src, setSrc] = useState('');
  const [lang, setLang] = useState('');
  const [uploads, setUploads] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [result, setResult] = useState(null);
  const [active, setActive] = useState(null);
  const [openTabs, setOpenTabs] = useState([]);
  const [draft, setDraft] = useState('');
  const [tab, setTab] = useState('analysis');
  const [viewport, setViewport] = useState('desktop');
  const [previewKey, setPreviewKey] = useState(0);
  const [msg, setMsg] = useState({ text: '', error: false });
  const [logs, setLogs] = useState([]);
  const fileRef = useRef(null);
  const zipRef = useRef(null);

  // Status server, akun, dan proyek
  const [online, setOnline] = useState(null);
  const [user, setUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authErr, setAuthErr] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [projects, setProjects] = useState([]);
  const [gh, setGh] = useState({ configured: null, connected: false, login: null });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [activeNav, setActiveNav] = useState('beranda');
  const [pq, setPq] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [sortBy, setSortBy] = useState('new');
  const [activity, setActivity] = useState([]);
  const [stats, setStats] = useState(null);

  const validation = useMemo(() => (result ? validateProject(result) : []), [result]);
  const preview = useMemo(() => (result ? buildPreview(result.files) : null), [result]);
  const detected = useMemo(() => (src.trim() ? detectLanguage('', src) : ''), [src]);
  const inputLang = lang ? INPUT_LANG[lang] || 'plaintext' : monacoLangForLabel(detected);
  const modes = useMemo(() => [...new Set(projects.map((p) => p.mode))].sort(), [projects]);
  const visibleProjects = useMemo(() => {
    const t = pq.trim().toLowerCase();
    const list = projects.filter(
      (p) => (!t || p.name.toLowerCase().includes(t)) && (!modeFilter || p.mode === modeFilter)
    );
    return list.slice().sort(
      sortBy === 'name'
        ? (a, b) => a.name.localeCompare(b.name)
        : (a, b) => new Date(b.updated_at) - new Date(a.updated_at)
    );
  }, [projects, pq, modeFilter, sortBy]);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch('/api/auth/me');
        setOnline(r.ok);
        const d = await r.json().catch(() => ({}));
        if (d.user) {
          setUser(d.user);
          loadList();
          loadGh();
          loadActivity();
          loadStats();
        }
      } catch {
        setOnline(false);
      }
    })();

    // Hasil dari /api/github/callback dikembalikan sebagai ?github=...
    const param = new URLSearchParams(window.location.search).get('github');
    if (param) {
      say(GH_MESSAGES[param] || 'Status GitHub: ' + param, param !== 'connected');
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  useEffect(() => {
    try { setCollapsed(localStorage.getItem('ucs-sb-collapsed') === '1'); } catch { /* abaikan */ }
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function say(text, error = false) {
    setMsg({ text, error });
    if (text) {
      const t = new Date().toLocaleTimeString('id-ID', { hour12: false });
      setLogs((l) => [...l.slice(-199), { t, text, error }]);
    }
  }

  // Gabungkan isi editor yang belum disimpan ke salinan file.
  function currentFiles() {
    const m = new Map(result.files);
    if (active !== null && draft !== m.get(active)) m.set(active, draft);
    return m;
  }

  function sizeOf(p) {
    if (!result) return '';
    return fmtSize(enc.encode(result.files.get(p) ?? '').length);
  }

  async function analyze() {
    try {
      const { map: origMap, skipped } = uploads.length
        ? await readUploads(uploads)
        : { map: pasteMap(src, lang), skipped: [] };
      if (!origMap.size) throw new Error('Belum ada kode. Tempel kode atau pilih file.');
      const sp = splitProject(origMap);
      const r = {
        origMap,
        mode: sp.mode,
        notes: [...sp.notes, ...skipped],
        files: sp.files,
        snapshot: new Map(sp.files),
        integrity: checkIntegrity(origMap, sp.files, sp.mode),
        analysis: analyzeText(origMap),
        projectId: null,
        name: '',
      };
      const first = sp.files.has('index.html') ? 'index.html' : [...sp.files.keys()][0];
      setResult(r);
      setActive(first);
      setOpenTabs([first]);
      setDraft(sp.files.get(first));
      setTab('analysis');
      say(`Selesai: ${sp.files.size} file, mode ${sp.mode}.`);
      record('split', `Analisis & split: ${sp.files.size} file (${sp.mode})`, { files: sp.files.size, mode: sp.mode });
      scrollToWorkspace();
    } catch (e) {
      say(e.message, true);
    }
  }

  function scrollToWorkspace() {
    setTimeout(() => document.getElementById('hasil')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  // Pindah ke file lain dan simpan dulu isi editor yang sedang aktif.
  function switchTo(p) {
    if (!result) return;
    const files = currentFiles();
    if (files.get(active) !== result.files.get(active)) setResult({ ...result, files });
    setActive(p);
    setDraft(files.get(p));
  }

  function openFile(p) {
    if (!result) return;
    setOpenTabs((t) => (t.includes(p) ? t : [...t, p]));
    switchTo(p);
  }

  function closeTab(p) {
    const rest = openTabs.filter((x) => x !== p);
    setOpenTabs(rest);
    if (p !== active) return;
    if (rest.length) {
      switchTo(rest[rest.length - 1]);
    } else {
      setActive(null);
      setDraft('');
    }
  }

  function saveFile() {
    if (!result || active === null) return;
    const files = new Map(result.files);
    files.set(active, draft);
    setResult({ ...result, files });
    say('Tersimpan: ' + active);
  }

  function revertFile() {
    if (!result || active === null) return;
    const original = result.snapshot.get(active);
    const files = new Map(result.files);
    files.set(active, original);
    setResult({ ...result, files });
    setDraft(original);
    say('Dikembalikan: ' + active);
  }

  function clearInput() {
    setSrc('');
    setUploads([]);
    if (fileRef.current) fileRef.current.value = '';
    if (zipRef.current) zipRef.current.value = '';
  }

  function loadSample() {
    setSrc(SAMPLE);
    setUploads([]);
    say('Contoh HTML dimuat.');
  }

  function reset() {
    clearInput();
    setResult(null);
    setActive(null);
    setOpenTabs([]);
    setDraft('');
    setMsg({ text: '', error: false });
    say('Ruang kerja dibersihkan.');
  }

  function reportText() {
    const lines = [
      'UNIVERSAL CODE SPLITTER STUDIO: LAPORAN',
      'Mode: ' + result.mode,
      'Bahasa utama: ' + result.analysis.primary,
      'Baris: ' + result.analysis.lines,
      'Karakter: ' + result.analysis.chars,
      '',
      'VALIDASI',
    ];
    for (const c of validation) lines.push('[' + c.lvl + '] ' + c.m);
    return lines.join('\n');
  }

  function downloadZip() {
    if (!result) return;
    const entries = [];
    for (const [p, c] of currentFiles()) entries.push({ name: p, data: enc.encode(c) });
    for (const [p, c] of result.origMap) entries.push({ name: '_original/' + p, data: enc.encode(c) });
    entries.push({ name: 'REPORT.txt', data: enc.encode(reportText()) });
    const name = (window.prompt('Nama file ZIP:', 'hasil-split') || '').trim();
    if (!name) return;
    download(buildZip(entries), name.replace(/[^\w.-]+/g, '-') + '.zip', 'application/zip');
    say('ZIP diunduh: ' + name + '.zip');
    record('download', 'ZIP diunduh: ' + name + '.zip', { files: entries.length });
  }

  function downloadOriginal() {
    if (!result) return;
    if (result.origMap.size === 1) {
      const [n, t] = [...result.origMap][0];
      download(enc.encode(t), n.split('/').pop(), 'text/plain');
      record('download', 'Berkas asli diunduh: ' + n.split('/').pop(), { files: 1 });
      return;
    }
    const entries = [...result.origMap].map(([p, c]) => ({ name: p, data: enc.encode(c) }));
    download(buildZip(entries), 'original.zip', 'application/zip');
    record('download', 'Berkas asli diunduh (ZIP)', { files: entries.length });
  }

  function openPreviewTab() {
    const html = preview ?? fallback;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) setUploads([...e.dataTransfer.files]);
  }

  async function loadStats() {
    try {
      const d = await api('/api/dashboard');
      setStats(d);
    } catch {
      setStats(null);
    }
  }

  // ---- Riwayat aktivitas ----
  async function loadActivity() {
    try {
      const d = await api('/api/activity?limit=50');
      setActivity(d.activity);
    } catch {
      /* abaikan: daftar tetap seperti sebelumnya */
    }
  }

  // Hanya untuk aksi browser (analisis dan unduhan). Aksi server dicatat oleh server.
  function record(type, title, detail = {}) {
    if (!user) return;
    api('/api/activity', { method: 'POST', body: JSON.stringify({ type, title, detail }) })
      .then(loadActivity)
      .catch(() => {});
  }

  // ---- Navigasi ----
  function isMobile() {
    return window.matchMedia('(max-width: 899px)').matches;
  }

  function toggleSidebar() {
    if (isMobile()) {
      setSidebarOpen((o) => !o);
      return;
    }
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem('ucs-sb-collapsed', next ? '1' : '0'); } catch { /* abaikan */ }
  }

  function navigate(item) {
    setActiveNav(item.id);
    setSidebarOpen(false);
    setProfileOpen(false);
    if (item.target === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setTimeout(
      () => document.getElementById(item.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      60
    );
  }

  const navItem = (id) => NAV.find((n) => n.id === id);

  const commands = [
    ...NAV.map((n) => ({ key: 'nav:' + n.id, group: 'Menu', label: n.label, run: () => navigate(n) })),
    ...projects.map((p) => ({ key: 'proj:' + p.id, group: 'Proyek', label: p.name, hint: p.mode, run: () => openProject(p.id) })),
    ...(src.trim() || uploads.length
      ? [{ key: 'act:analyze', group: 'Aksi', label: 'Analisis & split', hint: 'dari kode di editor', run: () => analyze() }]
      : []),
    { key: 'act:sample', group: 'Aksi', label: 'Import Example', run: () => loadSample() },
    { key: 'act:clear', group: 'Aksi', label: 'Clear Workspace', run: () => reset() },
    ...(result ? [{ key: 'act:zip', group: 'Aksi', label: 'Unduh ZIP', run: () => downloadZip() }] : []),
    ...(user ? [{ key: 'act:logout', group: 'Akun', label: 'Keluar', run: () => logout() }] : []),
  ];

  // ---- Akun ----
  function openAuth(mode = 'login') {
    setAuthMode(mode);
    setAuthErr('');
    setAuthOpen(true);
  }

  async function submitAuth(e) {
    e.preventDefault();
    setAuthErr('');
    try {
      const d = await api('/api/auth/' + authMode, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setUser(d.user);
      setPassword('');
      setAuthOpen(false);
      say('Berhasil masuk sebagai ' + d.user.email);
      loadList();
      loadGh();
      loadActivity();
      loadStats();
    } catch (err) {
      setAuthErr(err.message);
    }
  }

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    setProjects([]);
    setActivity([]);
    setStats(null);
    setGh({ configured: gh.configured, connected: false, login: null });
    say('Anda sudah keluar.');
  }

  async function loadList() {
    try {
      const d = await api('/api/projects');
      setProjects(d.projects);
      loadStats();
    } catch (err) {
      say(err.message, true);
    }
  }

  async function loadGh() {
    try {
      const d = await api('/api/github/status');
      setGh({ configured: d.configured, connected: d.connected, login: d.login });
    } catch {
      /* abaikan: status tampil sebagai belum terhubung */
    }
  }

  async function disconnectGh() {
    if (!window.confirm('Putuskan koneksi GitHub? Izin akan dicabut dari sisi GitHub.')) return;
    try {
      await api('/api/github/disconnect', { method: 'POST' });
      setGh((g) => ({ ...g, connected: false, login: null }));
      say('Koneksi GitHub diputus.');
    } catch (err) {
      say(err.message, true);
    }
  }

  function payload() {
    const cur = currentFiles();
    return {
      mode: result.mode,
      notes: result.notes,
      files: [...cur],
      original: [...result.origMap],
    };
  }

  async function saveNew() {
    if (!result) return;
    const name = (window.prompt('Nama proyek:', 'proyek-baru') || '').trim();
    if (!name) return;
    try {
      const files = currentFiles();
      const d = await api('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ name, ...payload() }),
      });
      setResult({ ...result, files, projectId: d.project.id, name });
      say('Proyek disimpan: ' + name);
      loadList();
    } catch (err) {
      say(err.message, true);
    }
  }

  async function saveExisting() {
    if (!result || !result.projectId) return;
    try {
      const files = currentFiles();
      await api('/api/projects/' + result.projectId, {
        method: 'PUT',
        body: JSON.stringify(payload()),
      });
      setResult({ ...result, files });
      say('Perubahan proyek disimpan.');
      loadList();
    } catch (err) {
      say(err.message, true);
    }
  }

  async function openProject(id) {
    try {
      const d = await api('/api/projects/' + id);
      const p = d.project;
      const origMap = new Map(p.original);
      const files = new Map(p.files);
      const first = files.has('index.html') ? 'index.html' : [...files.keys()][0];
      setResult({
        origMap,
        mode: p.mode,
        notes: p.notes || [],
        files,
        snapshot: new Map(files),
        integrity: checkIntegrity(origMap, files, p.mode),
        analysis: analyzeText(origMap),
        projectId: p.id,
        name: p.name,
      });
      setActive(first);
      setOpenTabs([first]);
      setDraft(files.get(first));
      setTab('analysis');
      say('Proyek dibuka: ' + p.name);
      scrollToWorkspace();
    } catch (err) {
      say(err.message, true);
    }
  }

  async function renameProject(id, current) {
    const name = (window.prompt('Nama baru proyek:', current) || '').trim();
    if (!name || name === current) return;
    try {
      await api('/api/projects/' + id, { method: 'PATCH', body: JSON.stringify({ name }) });
      if (result && result.projectId === id) setResult({ ...result, name });
      say('Nama proyek diganti: ' + name);
      loadList();
    } catch (err) {
      say(err.message, true);
    }
  }

  async function duplicateProject(id) {
    try {
      const d = await api('/api/projects/' + id + '/duplicate', { method: 'POST' });
      say('Proyek diduplikasi: ' + d.project.name);
      loadList();
    } catch (err) {
      say(err.message, true);
    }
  }

  async function deleteProject(id, name) {
    if (!window.confirm('Hapus proyek "' + name + '"? Tindakan ini tidak bisa dibatalkan.')) return;
    try {
      await api('/api/projects/' + id, { method: 'DELETE' });
      if (result && result.projectId === id) setResult({ ...result, projectId: null });
      say('Proyek dihapus.');
      loadList();
    } catch (err) {
      say(err.message, true);
    }
  }

  const fallback = '<p style="font:14px sans-serif;padding:16px">Tidak ada titik masuk HTML di proyek ini.</p>';
  const counts = validation.reduce((a, c) => ({ ...a, [c.lvl]: (a[c.lvl] || 0) + 1 }), {});

  return (
    <>
      <div className={'app-shell' + (collapsed ? ' collapsed' : '') + (sidebarOpen ? ' drawer-open' : '')}>
        <Sidebar
          collapsed={collapsed}
          active={activeNav}
          user={user}
          online={online}
          onNavigate={navigate}
          onClose={() => setSidebarOpen(false)}
          onToggleCollapse={toggleSidebar}
        />
        <div className="sb-backdrop" onClick={() => setSidebarOpen(false)} />

        <div className="app-main">
          <TopNav
            online={online}
            user={user}
            gh={gh}
            onToggleSidebar={toggleSidebar}
            onOpenPalette={() => setPaletteOpen(true)}
            onOpenAuth={() => openAuth('login')}
            profileOpen={profileOpen}
            setProfileOpen={setProfileOpen}
            onGoSettings={() => navigate(navItem('pengaturan'))}
            onLogout={logout}
          />

          <main className="wrap">
        <section className="hero" id="top">
          <div className="hero-art" aria-hidden="true"><span className="glyph">{'</>'}</span></div>
          <div className="hero-grid">
            <div className="hero-copy">
              <span className="eyebrow">Selamat datang di</span>
              <h1>Universal <span>Code Splitter</span></h1>
              <p>Transform kode kompleks menjadi modular projects dengan cepat dan mudah.</p>
              <div className="hero-actions">
                <button className="btn primary" onClick={() => navigate(navItem('workspace'))}>Mulai Sekarang</button>
                <button className="btn" onClick={() => navigate(navItem('bantuan'))}>Lihat Dokumentasi</button>
              </div>
            </div>
            <StatCards stats={stats} online={online} user={user} />
          </div>
        </section>

        <section className="section" id="proyek-terbaru">
          <div className="section-head">
            <h2>Proyek Terbaru</h2>
            {user && <button className="btn sm ghost" onClick={() => navigate(navItem('proyek'))}>Lihat semua</button>}
          </div>
          {user ? (
            <RecentProjects projects={projects} onOpen={openProject} />
          ) : (
            <div className="empty">Masuk untuk melihat proyek terbaru Anda.</div>
          )}
        </section>

        <section className="section" id="editor" style={{ marginTop: 8 }}>
          <div className="card input-card">
            <div className="input-bar">
              <select className="select" aria-label="Bahasa" value={lang} onChange={(e) => setLang(e.target.value)}>
                <option value="">Deteksi otomatis</option>
                <option value="html">HTML</option>
                <option value="css">CSS</option>
                <option value="js">JavaScript</option>
                <option value="ts">TypeScript</option>
                <option value="py">Python</option>
                <option value="txt">Teks biasa</option>
              </select>
              <span className="detected">
                {lang ? <>Dipilih: <b>{lang.toUpperCase()}</b></> : detected ? <>Terdeteksi: <b>{detected}</b></> : 'Tempel kode untuk deteksi'}
              </span>
              <span className="grow" />
              <button className="btn sm" onClick={() => fileRef.current?.click()}>Pilih file</button>
              <button className="btn sm" onClick={() => zipRef.current?.click()}>Unggah ZIP</button>
              <button className="btn sm ghost" onClick={clearInput}>Kosongkan input</button>
              <input ref={fileRef} type="file" multiple hidden onChange={(e) => setUploads([...e.target.files])} />
              <input ref={zipRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => setUploads([...e.target.files])} />
            </div>

            <div
              className={'dropzone' + (dragOver ? ' over' : '')}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
            >
              {uploads.length > 0 ? (
                <div className="card" style={{ marginBottom: 10, padding: 12 }}>
                  <span className="muted">{uploads.length} berkas dipilih. Berkas ini menggantikan teks tempel.</span>
                  <div className="row" style={{ marginTop: 8 }}>
                    {uploads.slice(0, 8).map((f) => (
                      <span key={f.name + f.size} className="ext" style={{ padding: '3px 6px' }}>{f.name}</span>
                    ))}
                    {uploads.length > 8 && <span className="dim">+{uploads.length - 8} lagi</span>}
                  </div>
                </div>
              ) : null}
              {!src && (
                <p className="hint" style={{ marginTop: 0, marginBottom: 8 }}>
                  Tempel kode di sini, atau seret berkas ke area ini. Untuk memisahkan beberapa file, tambahkan penanda seperti <code>// FILE: src/app.js</code>.
                </p>
              )}
              <CodeMonaco
                value={src}
                ariaLabel="Kode sumber"
                language={inputLang}
                onChange={(v) => {
                  setSrc(v);
                  if (uploads.length) setUploads([]);
                }}
              />
            </div>

            <div className="editor-foot">
              <span>{src.length.toLocaleString('id-ID')} karakter</span>
              <span>Batas total 2 MB</span>
            </div>

            <div className="input-actions">
              <button className="btn primary" onClick={analyze}>ANALYZE &amp; SPLIT</button>
              <button className="btn" onClick={loadSample}>Import Example</button>
              <button className="btn ghost" onClick={reset}>Clear Workspace</button>
            </div>
          </div>

          {msg.text && <div className={'toast ' + (msg.error ? 'err' : '')}>{msg.text}</div>}
        </section>

        {result && (
          <section className="section" id="hasil">
            <div className="section-head">
              <h2>Ruang hasil{result.name ? ': ' + result.name : ''}</h2>
              <span className="muted">
                {result.files.size} file hasil · mode {result.mode}
              </span>
            </div>

            <div className="workspace">
              <details className="panel" open>
                <summary>Penjelajah <span className="count">{result.files.size}</span></summary>
                <div className="panel-body">
                  <Explorer files={result.files} active={active} onOpen={openFile} sizeOf={sizeOf} />
                  {user && (
                    <div className="row" style={{ marginTop: 12 }}>
                      {result.projectId ? (
                        <button className="btn primary sm" onClick={saveExisting}>Simpan perubahan</button>
                      ) : (
                        <button className="btn primary sm" onClick={saveNew}>Simpan sebagai proyek</button>
                      )}
                      {result.projectId && <button className="btn sm" onClick={saveNew}>Simpan sebagai baru</button>}
                    </div>
                  )}
                  <div className="row" style={{ marginTop: 8 }}>
                    <button className="btn primary sm" onClick={downloadZip}>Unduh ZIP</button>
                    <button className="btn sm" onClick={downloadOriginal}>Unduh asli</button>
                  </div>
                </div>
              </details>

              <details className="panel" open>
                <summary>Editor</summary>
                <div>
                  <div className="tabbar">
                    {openTabs.map((p) => (
                      <div key={p} className={'tab' + (p === active ? ' on' : '')}>
                        <button className="tabname" onClick={() => switchTo(p)} title={p}>{p}</button>
                        <button className="x" aria-label={'Tutup ' + p} onClick={() => closeTab(p)}>×</button>
                      </div>
                    ))}
                  </div>
                  <div className="editor-toolbar">
                    <span className="path" title={active ?? ''}>{active ?? 'Tidak ada file dipilih'}</span>
                    <span className="grow" />
                    {active !== null && (
                      <>
                        <button className="btn sm" onClick={saveFile}>Simpan file</button>
                        <button className="btn sm" onClick={revertFile}>Kembalikan</button>
                      </>
                    )}
                  </div>
                  {active !== null ? (
                    <div style={{ padding: 12 }}>
                      <CodeMonaco
                        className="tall"
                        ariaLabel={'Editor ' + active}
                        value={draft}
                        language={monacoLangForFile(active)}
                        onChange={setDraft}
                        onSave={saveFile}
                      />
                    </div>
                  ) : (
                    <div className="empty" style={{ margin: 12 }}>Pilih file dari penjelajah untuk mulai mengedit.</div>
                  )}
                  <div className="editor-foot">
                    <span>{draft.split('\n').length} baris</span>
                    <span>Ctrl+S untuk menyimpan file</span>
                  </div>
                </div>
              </details>

              <details className="panel" open>
                <summary>Analisis &amp; validasi</summary>
                <div className="panel-body">
                  <div className="seg">
                    {[
                      ['analysis', 'Analisis'],
                      ['validation', 'Validasi'],
                      ['compare', 'Bandingkan'],
                      ['preview', 'Pratinjau'],
                      ['languages', 'Bahasa'],
                    ].map(([k, label]) => (
                      <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
                    ))}
                  </div>

                  {tab === 'analysis' && (
                    <div>
                      <table>
                        <tbody>
                          {[
                            ['Mode', result.mode],
                            ['File asli', result.origMap.size],
                            ['File hasil', result.files.size],
                            ['Bahasa utama', result.analysis.primary],
                            ['Baris (asli)', result.analysis.lines],
                            ['Karakter (asli)', result.analysis.chars],
                            ['Deklarasi terdeteksi', result.analysis.declared],
                            ['Deklarasi duplikat', result.analysis.dupes.join(', ') || 'tidak ada'],
                          ].map(([k, v]) => (
                            <tr key={k}><th>{k}</th><td>{String(v)}</td></tr>
                          ))}
                        </tbody>
                      </table>
                      <h3 style={{ margin: '16px 0 6px', fontSize: 12, color: 'var(--muted)', fontWeight: 500 }}>Struktur yang disarankan</h3>
                      <table>
                        <tbody>
                          {[...result.files.keys()].sort().map((p) => {
                            const l = detectLanguage(p, result.files.get(p));
                            return (
                              <tr key={p}>
                                <td>{p}</td>
                                <td>{l}</td>
                                <td className="muted">{supportFor(l)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {tab === 'validation' && (
                    <div>
                      <div className="row" style={{ marginBottom: 8 }}>
                        <span className="lvl PASSED">{counts.PASSED || 0} lulus</span>
                        <span className="lvl WARNING">{counts.WARNING || 0} peringatan</span>
                        <span className="lvl ERROR">{counts.ERROR || 0} error</span>
                      </div>
                      <div className="checks">
                        {validation.map((c, i) => (
                          <div className="check" key={i}>
                            <span className={'lvl ' + c.lvl}>{c.lvl}</span>
                            <span>{c.m}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {tab === 'compare' && (
                    <div className="cmp">
                      <div>
                        <div className="muted" style={{ fontSize: 12 }}>Asli (salinan tidak berubah)</div>
                        <pre>{[...result.origMap].map(([n, t]) => '==== ' + n + ' ====\n' + t).join('\n\n')}</pre>
                      </div>
                      <div>
                        <div className="muted" style={{ fontSize: 12 }}>Hasil</div>
                        <pre>{[...result.files].map(([n, t]) => '==== ' + n + ' ====\n' + t).join('\n\n')}</pre>
                      </div>
                    </div>
                  )}

                  {tab === 'preview' && (
                    <div>
                      <div className="vp">
                        {Object.entries(VIEWPORTS).map(([k, v]) => (
                          <button key={k} className={'btn sm' + (viewport === k ? ' primary' : '')} onClick={() => setViewport(k)}>
                            {v.label}
                          </button>
                        ))}
                        <span className="grow" />
                        <button className="btn sm" onClick={() => setPreviewKey((k) => k + 1)}>Muat ulang</button>
                        <button className="btn sm" onClick={openPreviewTab}>Buka di tab baru</button>
                      </div>
                      <div className="frame-wrap">
                        <iframe
                          key={previewKey}
                          title="Pratinjau"
                          sandbox="allow-scripts"
                          srcDoc={preview ?? fallback}
                          style={{ width: VIEWPORTS[viewport].width }}
                        />
                      </div>
                      <p className="hint">
                        Tekan Simpan file setelah mengedit agar perubahan tampil di pratinjau.
                        CSS dan JS lokal sudah disisipkan. Gambar dan aset lain mungkin tidak tampil.
                      </p>
                    </div>
                  )}

                  {tab === 'languages' && (
                    <table>
                      <tbody>
                        {Object.values(EXT).filter((v, i, a) => a.indexOf(v) === i).sort().map((l) => (
                          <tr key={l}><td>{l}</td><td className="muted">{supportFor(l)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </details>

              <details className="panel full" open>
                <summary>GitHub</summary>
                <div className="panel-body">
                  {gh.connected ? (
                    <GithubPush
                      getFiles={() => [...currentFiles()]}
                      onNotice={(t) => { say(t); loadStats(); }}
                    />
                  ) : (
                    <div className="empty">
                      {user
                        ? <>Hubungkan GitHub dulu dari navigasi atas, lalu unggah hasil ke repositori Anda.</>
                        : <>Masuk dan hubungkan GitHub untuk mengunggah hasil ke repositori Anda.</>}
                    </div>
                  )}
                </div>
              </details>

              <details className="panel full" open>
                <summary>
                  Log proses <span className="count">{logs.length}</span>
                </summary>
                <div className="panel-body">
                  {logs.length === 0 ? (
                    <span className="muted">Belum ada aktivitas.</span>
                  ) : (
                    <div className="logs">
                      {logs.slice().reverse().map((l, i) => (
                        <div key={i} className={l.error ? 'e' : ''}>
                          <span className="t">{l.t}</span>
                          {l.text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </details>
            </div>
          </section>
        )}

        <section className="section" id="proyek">
          <div className="section-head">
            <h2>Proyek Saya</h2>
            {user && <span className="muted">{projects.length} proyek</span>}
          </div>
          {!user ? (
            <div className="empty">
              Masuk untuk menyimpan dan membuka proyek Anda.{' '}
              <button className="btn sm primary" style={{ marginLeft: 8 }} onClick={() => openAuth('login')}>Masuk</button>
            </div>
          ) : (
            <>
              <div className="proj-tools">
                <input className="field" placeholder="Cari nama proyek…" aria-label="Cari proyek" value={pq} onChange={(e) => setPq(e.target.value)} />
                <select className="field" aria-label="Filter mode" value={modeFilter} onChange={(e) => setModeFilter(e.target.value)}>
                  <option value="">Semua mode</option>
                  {modes.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <select className="field" aria-label="Urutkan" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                  <option value="new">Terbaru</option>
                  <option value="name">Nama A–Z</option>
                </select>
              </div>
              <ProjectCards
                projects={visibleProjects}
                hasFilter={Boolean(pq.trim() || modeFilter)}
                onOpen={openProject}
                onRename={renameProject}
                onDuplicate={duplicateProject}
                onDelete={deleteProject}
              />
            </>
          )}
        </section>

        <section className="section" id="aktivitas">
          <div className="section-head">
            <h2>Riwayat Aktivitas</h2>
            {user && <button className="btn sm" onClick={loadActivity}>Muat ulang</button>}
          </div>
          {!user ? (
            <div className="empty">Masuk untuk melihat riwayat aktivitas Anda.</div>
          ) : activity.length === 0 ? (
            <div className="empty">Belum ada aktivitas. Analisis, unduhan, dan perubahan proyek akan muncul di sini.</div>
          ) : (
            <div className="card activity">
              {activity.map((a) => (
                <div className="act" key={a.id}>
                  <span className={'act-type t-' + a.type}>{ACTIVITY_LABEL[a.type] || a.type.toUpperCase()}</span>
                  <div className="act-body">
                    <span>{a.title}</span>
                    <span className="dim act-time">{new Date(a.created_at).toLocaleString('id-ID')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="section" id="github">
          <div className="section-head">
            <h2>Integrasi GitHub</h2>
          </div>
          <div className="card">
            {gh.configured === false ? (
              <span className="muted">GitHub belum diatur di server.</span>
            ) : !user ? (
              <div className="row">
                <span className="muted">Masuk ke aplikasi dulu, lalu hubungkan GitHub.</span>
                <span className="grow" />
                <button className="btn sm" onClick={() => openAuth('login')}>Masuk</button>
              </div>
            ) : gh.connected ? (
              <div className="row">
                <span className="ok">Terhubung sebagai <b>@{gh.login}</b></span>
                <span className="grow" />
                <button className="btn sm danger" onClick={disconnectGh}>Putuskan</button>
              </div>
            ) : (
              <div className="row">
                <span className="muted">Belum terhubung.</span>
                <span className="grow" />
                <a className="btn sm gh" href="/api/github/connect"><GithubMark size={14} />Hubungkan GitHub</a>
              </div>
            )}
            <p className="hint">Setelah analisis, panel push ke GitHub muncul di ruang hasil.</p>
          </div>
        </section>

        <section className="section" id="pengaturan">
          <div className="section-head">
            <h2>Pengaturan</h2>
          </div>
          <div className="card">
            {user ? (
              <>
                <table>
                  <tbody>
                    <tr><th>Email</th><td>{user.email}</td></tr>
                    <tr><th>GitHub</th><td>{gh.connected ? '@' + gh.login : 'Belum terhubung'}</td></tr>
                    <tr><th>Status server</th><td>{online === null ? 'Memeriksa…' : online ? 'Online' : 'Offline'}</td></tr>
                  </tbody>
                </table>
                <div className="row" style={{ marginTop: 12 }}>
                  <button className="btn danger" onClick={logout}>Keluar</button>
                </div>
              </>
            ) : (
              <span className="muted">Masuk untuk melihat pengaturan akun.</span>
            )}
          </div>
        </section>

        <section className="section" id="panduan">
          <div className="section-head">
            <h2>Panduan singkat</h2>
          </div>
          <div className="steps">
            <div className="step">
              <div className="n">01</div>
              <h3>Masukkan kode</h3>
              <p>Tempel kode, pilih beberapa berkas, atau unggah ZIP. Batas total 2 MB.</p>
            </div>
            <div className="step">
              <div className="n">02</div>
              <h3>Analisis dan pisahkan</h3>
              <p>Hasil pemisahan muncul di ruang kerja. Salinan asli tidak pernah diubah.</p>
            </div>
            <div className="step">
              <div className="n">03</div>
              <h3>Periksa dan unduh</h3>
              <p>Edit file, cek validasi dan pratinjau, lalu unduh ZIP atau simpan sebagai proyek.</p>
            </div>
          </div>
        </section>
          </main>
        </div>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />

      {authOpen && (
        <div
          className="backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Masuk"
          onClick={() => setAuthOpen(false)}
          onKeyDown={(e) => { if (e.key === 'Escape') setAuthOpen(false); }}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{authMode === 'login' ? 'Masuk' : 'Buat akun'}</h2>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Akun menyimpan proyek Anda dan menjadi dasar untuk menghubungkan GitHub.
            </p>
            <div className="seg-auth" style={{ marginTop: 14 }}>
              <button type="button" className={authMode === 'login' ? 'on' : ''} onClick={() => { setAuthMode('login'); setAuthErr(''); }}>Masuk</button>
              <button type="button" className={authMode === 'register' ? 'on' : ''} onClick={() => { setAuthMode('register'); setAuthErr(''); }}>Daftar</button>
            </div>
            <form onSubmit={submitAuth}>
              <input className="field" type="email" required autoFocus placeholder="Email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <input className="field" type="password" required minLength={8} placeholder="Password (min. 8 karakter)" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
              {authErr && <div className="err" style={{ fontSize: 13 }}>{authErr}</div>}
              <button className="btn primary" type="submit" style={{ width: '100%' }}>
                {authMode === 'login' ? 'Masuk' : 'Buat akun'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

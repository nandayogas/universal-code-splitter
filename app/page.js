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

export default function Home() {
  const [src, setSrc] = useState('');
  const [lang, setLang] = useState('');
  const [uploads, setUploads] = useState([]);
  const [result, setResult] = useState(null);
  const [active, setActive] = useState(null);
  const [draft, setDraft] = useState('');
  const [tab, setTab] = useState('analysis');
  const [msg, setMsg] = useState({ text: '', error: false });
  const fileRef = useRef(null);

  // Akun dan proyek
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [projects, setProjects] = useState([]);

  const validation = useMemo(() => (result ? validateProject(result) : []), [result]);
  const preview = useMemo(() => (result ? buildPreview(result.files) : null), [result]);

  useEffect(() => {
    (async () => {
      try {
        const d = await api('/api/auth/me');
        if (d.user) {
          setUser(d.user);
          loadList();
        }
      } catch {
        /* abaikan: mode tamu */
      }
    })();
  }, []);

  function say(text, error = false) {
    setMsg({ text, error });
  }

  // Gabungkan isi editor yang belum disimpan ke salinan file.
  function currentFiles() {
    const m = new Map(result.files);
    if (active !== null && draft !== m.get(active)) m.set(active, draft);
    return m;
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
      setDraft(sp.files.get(first));
      setTab('analysis');
      say(`Selesai: ${sp.files.size} file, mode ${sp.mode}.`);
    } catch (e) {
      say(e.message, true);
    }
  }

  function openFile(p) {
    if (!result) return;
    const files = currentFiles();
    if (files.get(active) !== result.files.get(active)) setResult({ ...result, files });
    setActive(p);
    setDraft(files.get(p));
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

  function reset() {
    setSrc('');
    setUploads([]);
    setResult(null);
    setActive(null);
    setDraft('');
    say('');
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
  }

  function downloadOriginal() {
    if (!result) return;
    if (result.origMap.size === 1) {
      const [n, t] = [...result.origMap][0];
      download(enc.encode(t), n.split('/').pop(), 'text/plain');
      return;
    }
    const entries = [...result.origMap].map(([p, c]) => ({ name: p, data: enc.encode(c) }));
    download(buildZip(entries), 'original.zip', 'application/zip');
  }

  function onDrop(e) {
    e.preventDefault();
    setUploads([...e.dataTransfer.files]);
  }

  // ---- Akun ----
  async function submitAuth(e) {
    e.preventDefault();
    try {
      const d = await api('/api/auth/' + authMode, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setUser(d.user);
      setPassword('');
      say('Berhasil masuk sebagai ' + d.user.email);
      loadList();
    } catch (err) {
      say(err.message, true);
    }
  }

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    setProjects([]);
    say('Anda sudah keluar.');
  }

  async function loadList() {
    try {
      const d = await api('/api/projects');
      setProjects(d.projects);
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
      setDraft(files.get(first));
      setTab('analysis');
      say('Proyek dibuka: ' + p.name);
    } catch (err) {
      say(err.message, true);
    }
  }

  async function deleteProject(id, name) {
    if (!window.confirm('Hapus proyek "' + name + '"?')) return;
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

  return (
    <main className="wrap">
      <h1>UNIVERSAL CODE SPLITTER STUDIO</h1>
      <p className="msg">Pisahkan kode, periksa hasilnya, pratinjau, simpan proyek, dan unduh ZIP.</p>

      <section className="card">
        <div className="row" style={{ marginTop: 0 }}>
          <span className="msg">
            {user ? 'Masuk sebagai ' + user.email : 'Mode tamu: masuk untuk menyimpan proyek'}
          </span>
          <span style={{ flex: 1 }} />
          {user && <button onClick={logout}>Keluar</button>}
        </div>

        {!user && (
          <form onSubmit={submitAuth} className="authform">
            <div className="row" style={{ marginTop: 8 }}>
              <button type="button" className={authMode === 'login' ? 'primary' : ''} onClick={() => setAuthMode('login')}>Masuk</button>
              <button type="button" className={authMode === 'register' ? 'primary' : ''} onClick={() => setAuthMode('register')}>Daftar</button>
            </div>
            <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <input type="password" required minLength={8} placeholder="Password (min. 8 karakter)" value={password} onChange={(e) => setPassword(e.target.value)} />
            <div className="row">
              <button className="primary" type="submit">{authMode === 'login' ? 'Masuk' : 'Buat akun'}</button>
            </div>
          </form>
        )}

        {user && (
          <>
            <h3>Proyek saya</h3>
            {projects.length === 0 && <p className="msg">Belum ada proyek tersimpan.</p>}
            {projects.map((p) => (
              <div className="prow" key={p.id}>
                <button onClick={() => openProject(p.id)}>{p.name}</button>
                <span className="msg">{new Date(p.updated_at).toLocaleString('id-ID')}</span>
                <button onClick={() => deleteProject(p.id, p.name)}>Hapus</button>
              </div>
            ))}
          </>
        )}
      </section>

      <section className="card">
        <div className="row" style={{ marginTop: 0 }}>
          <span className="msg">Kode</span>
          <select value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="">Deteksi otomatis</option>
            <option value="html">HTML</option>
            <option value="css">CSS</option>
            <option value="js">JavaScript</option>
            <option value="ts">TypeScript</option>
            <option value="py">Python</option>
            <option value="txt">Teks biasa</option>
          </select>
        </div>
        <textarea
          rows={10}
          spellCheck={false}
          value={src}
          placeholder="Tempel kode di sini. Untuk memisahkan ke beberapa file, tambahkan baris penanda seperti: // FILE: src/app.js"
          onChange={(e) => {
            setSrc(e.target.value);
            if (uploads.length) setUploads([]);
          }}
        />
        <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
          <button type="button" onClick={() => fileRef.current?.click()}>Pilih file</button>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => setUploads([...e.target.files])} />
          {uploads.length > 0 && <div className="msg">{uploads.length} file dipilih (menggantikan teks tempel)</div>}
        </div>
        <div className="row">
          <button className="primary" onClick={analyze}>Analisis dan pisahkan</button>
          <button onClick={() => { setSrc(SAMPLE); setUploads([]); }}>Muat contoh HTML</button>
          <button onClick={reset}>Bersihkan</button>
        </div>
        {msg.text && <p className={msg.error ? 'err' : 'msg'}>{msg.text}</p>}
      </section>

      {result && (
        <section className="results">
          <aside className="card">
            <div className="msg">Proyek hasil{result.name ? ': ' + result.name : ''}</div>
            <div className="filelist">
              {[...result.files.keys()].sort().map((p) => (
                <button
                  key={p}
                  className={'file' + (p === active ? ' active' : '')}
                  onClick={() => openFile(p)}
                >
                  {p}
                  <span className="size">{fmtSize(enc.encode(result.files.get(p)).length)}</span>
                </button>
              ))}
            </div>
            {user && (
              <div className="row">
                {result.projectId ? (
                  <button className="primary" onClick={saveExisting}>Simpan perubahan</button>
                ) : (
                  <button className="primary" onClick={saveNew}>Simpan sebagai proyek</button>
                )}
                {result.projectId && <button onClick={saveNew}>Simpan sebagai baru</button>}
              </div>
            )}
            <div className="row">
              <button className="primary" onClick={downloadZip}>Unduh ZIP</button>
              <button onClick={downloadOriginal}>Unduh asli</button>
            </div>
          </aside>

          <div className="card">
            <div className="row" style={{ marginTop: 0 }}>
              <span className="msg">{active}</span>
              <span style={{ flex: 1 }} />
              <button onClick={saveFile}>Simpan file</button>
              <button onClick={revertFile}>Kembalikan</button>
            </div>
            <textarea
              className="editor"
              spellCheck={false}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault();
                  saveFile();
                }
              }}
            />
          </div>

          <aside className="card">
            <div className="tabs">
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
                <h3>Struktur yang disarankan</h3>
                <table>
                  <tbody>
                    {[...result.files.keys()].sort().map((p) => {
                      const l = detectLanguage(p, result.files.get(p));
                      return (
                        <tr key={p}>
                          <td>{p}</td>
                          <td>{l}</td>
                          <td>{supportFor(l)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'validation' && (
              <div>
                {validation.map((c, i) => (
                  <div className="check" key={i}>
                    <span className={'tag ' + c.lvl}>{c.lvl}</span> {c.m}
                  </div>
                ))}
              </div>
            )}

            {tab === 'compare' && (
              <div className="cmp">
                <div>
                  <div className="msg">Asli (salinan tidak berubah)</div>
                  <pre>{[...result.origMap].map(([n, t]) => '==== ' + n + ' ====\n' + t).join('\n\n')}</pre>
                </div>
                <div>
                  <div className="msg">Hasil</div>
                  <pre>{[...result.files].map(([n, t]) => '==== ' + n + ' ====\n' + t).join('\n\n')}</pre>
                </div>
              </div>
            )}

            {tab === 'preview' && (
              <div>
                <iframe title="Pratinjau" sandbox="allow-scripts" srcDoc={preview ?? fallback} />
                <p className="msg">
                  Tekan Simpan file dulu setelah mengedit agar perubahan tampil di pratinjau.
                  CSS dan JS lokal sudah disisipkan. Gambar dan aset lain mungkin tidak tampil.
                </p>
              </div>
            )}

            {tab === 'languages' && (
              <table>
                <tbody>
                  {Object.values(EXT).filter((v, i, a) => a.indexOf(v) === i).sort().map((l) => (
                    <tr key={l}><td>{l}</td><td>{supportFor(l)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </aside>
        </section>
      )}
    </main>
  );
}

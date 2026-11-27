'use client';

import { useState } from 'react';

// Web Crawler Studio (PRO). Hanya untuk situs milik sendiri atau yang boleh diakses.
function download(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const STOP_LABEL = {
  selesai: 'Selesai',
  'batas jumlah halaman tercapai': 'Berhenti: batas halaman tercapai',
  'anggaran waktu habis': 'Berhenti: waktu habis',
  'dihentikan pengguna': 'Dihentikan',
};

function csvEscape(v) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export default function CrawlerPanel({ user, membership, onLogin }) {
  const isPro = membership?.plan === 'PRO';
  const [url, setUrl] = useState('');
  const [maxPages, setMaxPages] = useState(10);
  const [maxDepth, setMaxDepth] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [confirmed, setConfirmed] = useState(false);

  if (!user) {
    return (
      <div className="card">
        <div className="row">
          <span className="muted">Masuk untuk memakai Web Crawler Studio.</span>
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
          <span className="muted">Web Crawler Studio tersedia untuk paket PRO.</span>
          <span className="grow" />
          <a className="btn sm" href="#upgrade">Lihat paket</a>
        </div>
      </div>
    );
  }

  async function run() {
    if (!confirmed) {
      setError('Centang dulu bahwa kamu memiliki situs ini atau mendapat izin untuk mengaksesnya.');
      return;
    }
    setBusy(true);
    setError('');
    setData(null);
    try {
      const r = await fetch('/api/crawler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), maxPages: Number(maxPages), maxDepth: Number(maxDepth) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || 'Penjelajahan gagal.');
        return;
      }
      setData(d.result);
    } catch {
      setError('Tidak bisa terhubung ke server. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  const res = data;
  const stop = res ? STOP_LABEL[res.stopped] || res.stopped : '';

  return (
    <div className="dna-root">
      <div className="card">
        <div className="field-label">URL awal (http atau https)</div>
        <div className="row" style={{ marginTop: 0 }}>
          <input className="field grow" type="url" placeholder="https://contoh.com" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="URL awal" />
        </div>
        <div className="row">
          <label className="muted">Maks halaman
            <select className="field" value={maxPages} onChange={(e) => setMaxPages(e.target.value)} style={{ marginLeft: 6 }}>
              {[10, 20, 30].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="muted">Kedalaman
            <select className="field" value={maxDepth} onChange={(e) => setMaxDepth(e.target.value)} style={{ marginLeft: 6 }}>
              {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <label className="row muted" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>Saya memiliki situs ini atau mendapat izin untuk menjelajahinya. Crawler mematuhi robots.txt dan membatasi kecepatan permintaan.</span>
        </label>
        <div className="row">
          <button className="btn primary" onClick={run} disabled={busy || !url.trim()}>{busy ? 'Menjelajah…' : 'Mulai jelajahi'}</button>
          <span className="muted">Batas 8 detik per penjelajahan. Ulangi setelah 60 detik.</span>
        </div>
        {error && <p className="err">{error}</p>}
      </div>

      {res && (
        <>
          <div className="dna-stats">
            <div className="dna-stat"><b>{res.pages.length}</b><small>Halaman</small></div>
            <div className="dna-stat"><b>{res.brokenLinks.length}</b><small>Tautan rusak</small></div>
            <div className="dna-stat"><b>{res.externalLinks.length}</b><small>Tautan eksternal</small></div>
            <div className="dna-stat"><b>{res.uncheckedLinks}</b><small>Belum diperiksa</small></div>
          </div>

          <div className="card">
            <div className="msg">{stop} · {Math.round(res.elapsedMs)} ms · robots.txt {res.robotsFound ? 'ditemukan' : 'tidak ada'} · jeda {res.crawlDelayMs} ms</div>
            <div className="row">
              <button className="btn sm" onClick={() => {
                const cols = ['url', 'depth', 'status', 'title', 'description', 'links', 'images', 'missingAlt'];
                const lines = [cols.join(','), ...res.pages.map((p) => cols.map((c) => csvEscape(p[c])).join(','))];
                download(lines.join('\n'), 'crawl-halaman.csv', 'text/csv');
              }}>Unduh CSV halaman</button>
              <button className="btn sm" onClick={() => download(JSON.stringify(res, null, 2), 'crawl-hasil.json', 'application/json')}>Unduh JSON lengkap</button>
            </div>
          </div>

          <div className="card" style={{ overflowX: 'auto' }}>
            <h3>Halaman</h3>
            <table>
              <tbody>
                {res.pages.map((p) => (
                  <tr key={p.url}>
                    <td>
                      <div>{p.url}</div>
                      <small className="muted">{p.title || p.note || p.error || '(tanpa judul)'}</small>
                    </td>
                    <td>{p.status}</td>
                    <td>d{p.depth}</td>
                    <td>{p.missingAlt ? `${p.missingAlt} gambar tanpa alt` : ''}{p.h1Count === 0 ? ' · tanpa H1' : ''}{p.h1Count > 1 ? ` · ${p.h1Count} H1` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {res.brokenLinks.length > 0 && (
            <div className="card">
              <h3>Tautan rusak</h3>
              {res.brokenLinks.map((b, i) => (
                <div className="check" key={i}><span className="tag ERROR">{b.status}</span> {b.to} <small className="muted">dari {b.from}</small></div>
              ))}
            </div>
          )}

          {res.skipped.length > 0 && (
            <div className="card">
              <h3>Dilewati</h3>
              {res.skipped.map((s, i) => (
                <div className="check" key={i}><span className="tag WARNING">{s.reason}</span> {s.url}</div>
              ))}
            </div>
          )}

          {res.externalLinks.length > 0 && (
            <div className="card">
              <h3>Tautan eksternal (tidak dijelajahi)</h3>
              <pre>{res.externalLinks.join('\n')}</pre>
            </div>
          )}
        </>
      )}
    </div>
  );
}

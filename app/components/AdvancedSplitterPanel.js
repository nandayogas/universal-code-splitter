'use client';

import { useState } from 'react';

const MAX_ITEMS = 20;
const blank = () => ({ id: Math.random().toString(36).slice(2), name: '', text: '' });

// Panel Advanced Code Splitter (PRO). Semua pemrosesan dilakukan di /api/advanced-splitter,
// yang juga memeriksa paket pengguna. Panel ini hanya mengirim input dan menampilkan hasilnya.
export default function AdvancedSplitterPanel({ user, membership, onLogin }) {
  const isPro = membership?.plan === 'PRO';
  const [items, setItems] = useState([blank()]);
  const [rulesText, setRulesText] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  if (!user) {
    return (
      <div className="card">
        <div className="row">
          <span className="muted">Masuk untuk memakai Advanced Code Splitter.</span>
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
          <span className="muted">Advanced Code Splitter tersedia untuk paket PRO.</span>
          <span className="grow" />
          <a className="btn sm" href="#upgrade">Lihat paket</a>
        </div>
      </div>
    );
  }

  const update = (id, patch) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const remove = (id) => setItems((xs) => (xs.length > 1 ? xs.filter((x) => x.id !== id) : xs));
  const add = () => setItems((xs) => (xs.length < MAX_ITEMS ? [...xs, blank()] : xs));

  // Aturan dibaca dari JSON, satu daftar: [{"match":"src/**/*.js","moveTo":"app"}]
  function parseRules() {
    if (!rulesText.trim()) return [];
    const parsed = JSON.parse(rulesText);
    if (!Array.isArray(parsed)) throw new Error('Aturan harus berupa daftar JSON.');
    return parsed;
  }

  async function run(op) {
    setError('');
    setResult(null);
    const payload = items
      .filter((x) => x.text.trim() || x.name.trim())
      .map(({ name, text }) => ({ name: name.trim() || 'file.txt', text }));
    if (payload.length === 0) {
      setError('Isi minimal satu file.');
      return;
    }
    let rules;
    try {
      rules = op === 'batch' ? parseRules() : undefined;
    } catch (e) {
      setError('Aturan tidak valid: ' + e.message);
      return;
    }
    setBusy(op);
    try {
      const res = await fetch('/api/advanced-splitter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op, items: payload, rules }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Permintaan gagal.');
        return;
      }
      setResult({ op, data });
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="adv">
      <div className="card">
        <div className="section-head"><h3>Sumber</h3></div>
        {items.map((it, idx) => (
          <div key={it.id} className="adv-item">
            <div className="row">
              <input
                className="input"
                placeholder={'Nama file, mis. app' + (idx + 1) + '.js'}
                value={it.name}
                onChange={(e) => update(it.id, { name: e.target.value })}
              />
              <button className="btn sm ghost" onClick={() => remove(it.id)} disabled={items.length === 1}>Hapus</button>
            </div>
            <textarea
              className="input mono"
              rows={6}
              placeholder="Tempel kode di sini"
              value={it.text}
              onChange={(e) => update(it.id, { text: e.target.value })}
            />
          </div>
        ))}
        <div className="row">
          <button className="btn sm" onClick={add} disabled={items.length >= MAX_ITEMS}>Tambah file</button>
          <span className="grow" />
          <span className="muted">{items.length}/{MAX_ITEMS}</span>
        </div>
      </div>

      <div className="card">
        <div className="section-head"><h3>Aturan pemisahan (opsional)</h3></div>
        <textarea
          className="input mono"
          rows={4}
          placeholder={'[{"match":"src/**/*.js","moveTo":"app"}]'}
          value={rulesText}
          onChange={(e) => setRulesText(e.target.value)}
        />
        <p className="hint">Aturan dipakai saat memproses batch. Format: pola match, folder moveTo, dan pola rename dengan {'{name}'} dan {'{ext}'}.</p>
      </div>

      <div className="row">
        <button className="btn" onClick={() => run('batch')} disabled={!!busy}>
          {busy === 'batch' ? 'Memproses…' : 'Proses batch'}
        </button>
        <button className="btn ghost" onClick={() => run('analyze')} disabled={!!busy}>
          {busy === 'analyze' ? 'Menganalisis…' : 'Analisis dependency'}
        </button>
      </div>

      {error && <div className="card warn" role="alert">{error}</div>}

      {result?.op === 'batch' && <BatchResult data={result.data} />}
      {result?.op === 'analyze' && <AnalyzeResult data={result.data} />}
    </div>
  );
}

function BatchResult({ data }) {
  return (
    <div className="card">
      <div className="section-head"><h3>Hasil batch</h3></div>
      {data.results.map((r) => (
        <div key={r.name} className="adv-result">
          <div className="row">
            <b>{r.name}</b>
            <span className="grow" />
            <span className={r.ok ? 'ok' : 'warn'}>{r.ok ? 'Berhasil' : 'Gagal'}</span>
          </div>
          {r.error && <p className="muted">{r.error}</p>}
          {r.ok && (
            <>
              <p className="muted">Mode: {r.mode}. {r.integrity}</p>
              <ul>
                {r.files.map((f) => (
                  <li key={f.path}><code>{f.path}</code> · {f.lang} · {f.bytes} byte</li>
                ))}
              </ul>
            </>
          )}
        </div>
      ))}
      {data.rules && (
        <div className="adv-result">
          <h4>Aturan kustom</h4>
          {data.rules.moved.length === 0 && <p className="muted">Tidak ada file yang cocok dengan aturan.</p>}
          <ul>
            {data.rules.moved.map((m) => (
              <li key={m.from + m.to}><code>{m.from}</code> → <code>{m.to}</code> (aturan #{m.rule})</li>
            ))}
          </ul>
          {data.rules.errors.map((e) => <p key={e} className="warn">{e}</p>)}
        </div>
      )}
    </div>
  );
}

function AnalyzeResult({ data }) {
  const { graph, folders, tree } = data;
  return (
    <div className="card">
      <div className="section-head"><h3>Analisis dependency</h3></div>
      <div className="adv-stats">
        <span>File: {graph.nodes.length}</span>
        <span>Impor relatif: {graph.edges.length}</span>
        <span>Impor rusak: {graph.unresolved.length}</span>
        <span>Paket eksternal: {graph.external.length}</span>
        <span>Siklus: {graph.cycles.length}</span>
      </div>

      <h4>Folder</h4>
      <ul>{folders.map((f) => <li key={f.folder}><code>{f.folder}</code> · {f.files} file</li>)}</ul>

      <h4>Struktur</h4>
      <TreeView nodes={tree} depth={0} />

      {graph.edges.length > 0 && (
        <>
          <h4>Hubungan impor</h4>
          <ul>{graph.edges.map((e) => <li key={e.from + e.to}><code>{e.from}</code> → <code>{e.to}</code></li>)}</ul>
        </>
      )}
      {graph.unresolved.length > 0 && (
        <>
          <h4>Impor yang tidak ditemukan</h4>
          <ul>{graph.unresolved.map((u) => <li key={u.from + u.spec}><code>{u.from}</code> mengimpor <code>{u.spec}</code></li>)}</ul>
        </>
      )}
      {graph.orphans.length > 0 && (
        <>
          <h4>File yang tidak diimpor siapa pun</h4>
          <ul>{graph.orphans.map((o) => <li key={o}><code>{o}</code></li>)}</ul>
        </>
      )}
      {graph.cycles.length > 0 && (
        <>
          <h4>Siklus dependency</h4>
          <ul>{graph.cycles.map((c) => <li key={c.join('>')}>{c.join(' → ')}</li>)}</ul>
        </>
      )}
    </div>
  );
}

function TreeView({ nodes, depth }) {
  return (
    <ul style={{ paddingLeft: depth ? 16 : 0, listStyle: 'none' }}>
      {nodes.map((n) => (
        <li key={n.path}>
          {n.type === 'dir' ? '▸ ' : '· '}
          {n.name}
          {n.children && <TreeView nodes={n.children} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  );
}

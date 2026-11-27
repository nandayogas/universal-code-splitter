'use client';
import { useEffect, useMemo, useState } from 'react';
import { GithubMark } from './Brand.js';

async function call(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json' } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Permintaan gagal.');
  return d;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `ucs-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

const LABEL = { new: 'BARU', modified: 'DIUBAH', same: 'SAMA' };
const LVL = { new: 'PASSED', modified: 'WARNING', same: 'INFO' };

// Panel PUSH TO GITHUB: pilih repo dan branch, tinjau, lalu konfirmasi sebelum commit.
export default function GithubPush({ getFiles, defaultFolder = '', onNotice }) {
  const [repos, setRepos] = useState([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState('');
  const [branches, setBranches] = useState([]);
  const [defaultBranch, setDefaultBranch] = useState('');
  const [canPush, setCanPush] = useState(true);
  const [mode, setMode] = useState('new'); // 'new' = branch baru, 'existing' = branch yang ada
  const [newBranch, setNewBranch] = useState(stamp());
  const [existingBranch, setExistingBranch] = useState('');
  const [folder, setFolder] = useState(defaultFolder);
  const [message, setMessage] = useState('Upload dari Universal Code Splitter Studio');
  const [review, setReview] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [newRepo, setNewRepo] = useState({ name: '', private: true });

  useEffect(() => { loadRepos(); }, []);

  const visibleRepos = useMemo(
    () => repos.filter((r) => r.full_name.toLowerCase().includes(filter.trim().toLowerCase())),
    [repos, filter]
  );

  function resetReview() {
    setReview(null);
    setConfirmed(false);
    setResult(null);
    setErr('');
  }

  async function loadRepos() {
    setLoadingRepos(true);
    try {
      const d = await call('/api/github/repos');
      setRepos(d.repos);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoadingRepos(false);
    }
  }

  async function pickRepo(full) {
    resetReview();
    setSelected(full);
    setBranches([]);
    try {
      const d = await call('/api/github/branches?repo=' + encodeURIComponent(full));
      setBranches(d.branches);
      setDefaultBranch(d.defaultBranch);
      setCanPush(d.canPush);
      setExistingBranch(d.defaultBranch);
      setMode('new');
      setNewBranch(stamp());
    } catch (e) {
      setErr(e.message);
    }
  }

  async function createRepo(e) {
    e.preventDefault();
    setBusy('create');
    setErr('');
    try {
      const d = await call('/api/github/repos', { method: 'POST', body: JSON.stringify({ name: newRepo.name.trim(), private: newRepo.private }) });
      onNotice?.('Repositori dibuat: ' + d.repo.full_name);
      setNewRepo({ name: '', private: true });
      await loadRepos();
      await pickRepo(d.repo.full_name);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy('');
    }
  }

  function requestBody(m) {
    return {
      mode: m,
      repo: selected,
      branch: mode === 'new' ? newBranch.trim() : existingBranch,
      createBranch: mode === 'new',
      folder: folder.trim(),
      message: message.trim(),
      files: getFiles(),
    };
  }

  async function doReview() {
    setBusy('review');
    resetReview();
    try {
      const d = await call('/api/github/push', { method: 'POST', body: JSON.stringify(requestBody('review')) });
      setReview(d.summary);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  }

  async function doPush() {
    setBusy('push');
    setErr('');
    try {
      const d = await call('/api/github/push', { method: 'POST', body: JSON.stringify(requestBody('push')) });
      if (d.status === 'pushed') {
        setResult(d);
        onNotice?.(`Berhasil di-push ke ${selected} (${d.commitSha.slice(0, 7)}).`);
      } else {
        setErr(d.message || 'Tidak ada perubahan.');
      }
      setConfirmed(false);
      setReview(null);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  }

  const targetOk = mode === 'new' ? Boolean(newBranch.trim()) : Boolean(existingBranch);
  const canReview = Boolean(selected) && canPush && targetOk && !busy;
  const canPushNow = Boolean(review) && confirmed && !busy && review.total > 0 && (review.new + review.modified) > 0;

  return (
    <div className="gh">
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="muted" style={{ fontSize: 13 }}>
          Akun GitHub terhubung. Hasil ini akan diunggah sebagai commit baru di repositori yang Anda pilih.
        </span>
        <span className="grow" />
        <button className="btn sm" onClick={loadRepos} disabled={loadingRepos}>
          {loadingRepos ? 'Memuat…' : 'Muat ulang daftar'}
        </button>
      </div>

      <div className="gh-grid">
        <div>
          <div className="field-label">Repositori</div>
          <input
            className="field"
            placeholder="Cari repositori…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <div className="gh-list" role="listbox" aria-label="Daftar repositori">
            {visibleRepos.length === 0 && (
              <div className="muted" style={{ padding: 10, fontSize: 13 }}>
                {loadingRepos ? 'Memuat repositori…' : 'Tidak ada repositori yang cocok.'}
              </div>
            )}
            {visibleRepos.map((r) => (
              <button
                key={r.full_name}
                role="option"
                aria-selected={selected === r.full_name}
                className={'gh-item' + (selected === r.full_name ? ' on' : '')}
                onClick={() => pickRepo(r.full_name)}
              >
                <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.full_name}</span>
                <span className="dim" style={{ fontSize: 11 }}>{r.private ? 'PRIVAT' : 'PUBLIK'}</span>
                {!r.can_push && <span className="warn" style={{ fontSize: 11 }}>tanpa izin tulis</span>}
              </button>
            ))}
          </div>

          <details className="gh-create">
            <summary>Buat repositori baru</summary>
            <form onSubmit={createRepo} className="gh-create-form">
              <input
                className="field"
                placeholder="nama-repo"
                value={newRepo.name}
                onChange={(e) => setNewRepo({ ...newRepo, name: e.target.value })}
                required
                maxLength={100}
              />
              <label className="muted" style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={newRepo.private} onChange={(e) => setNewRepo({ ...newRepo, private: e.target.checked })} />
                Privat
              </label>
              <button className="btn sm primary" type="submit" disabled={busy === 'create' || !newRepo.name.trim()}>
                {busy === 'create' ? 'Membuat…' : 'Buat repositori'}
              </button>
            </form>
          </details>
        </div>

        <div>
          <div className="field-label">Branch</div>
          {!selected ? (
            <div className="muted" style={{ fontSize: 13 }}>Pilih repositori dulu.</div>
          ) : (
            <>
              <div className="seg" style={{ marginBottom: 8 }}>
                <button className={mode === 'new' ? 'on' : ''} onClick={() => { setMode('new'); resetReview(); }}>Branch baru</button>
                <button className={mode === 'existing' ? 'on' : ''} onClick={() => { setMode('existing'); resetReview(); }}>Branch yang ada</button>
              </div>
              {mode === 'new' ? (
                <>
                  <input className="field" value={newBranch} onChange={(e) => { setNewBranch(e.target.value); resetReview(); }} aria-label="Nama branch baru" />
                  <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                    Dibuat dari <b>{defaultBranch}</b>. Branch utama tidak berubah.
                  </div>
                </>
              ) : (
                <>
                  <select className="field" value={existingBranch} onChange={(e) => { setExistingBranch(e.target.value); resetReview(); }}>
                    {branches.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                  <div className="warn" style={{ fontSize: 12, marginTop: 6 }}>
                    Commit baru ditambahkan di atas branch ini. Tinjau perubahan dengan teliti.
                  </div>
                </>
              )}

              <div className="field-label" style={{ marginTop: 12 }}>Folder tujuan</div>
              <input className="field" placeholder="kosongkan untuk akar repo, mis. apps/web" value={folder} onChange={(e) => { setFolder(e.target.value); resetReview(); }} />

              <div className="field-label" style={{ marginTop: 12 }}>Pesan commit</div>
              <input className="field" value={message} maxLength={200} onChange={(e) => { setMessage(e.target.value); resetReview(); }} />
            </>
          )}
        </div>
      </div>

      {selected && !canPush && (
        <div className="err" style={{ fontSize: 13, marginTop: 12 }}>
          Anda tidak punya izin tulis ke repositori ini. Pilih repositori lain.
        </div>
      )}

      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn primary" onClick={doReview} disabled={!canReview}>
          {busy === 'review' ? 'Meninjau…' : 'Tinjau perubahan'}
        </button>
        {err && <span className="err" style={{ fontSize: 13 }}>{err}</span>}
      </div>

      {review && (
        <div className="gh-review">
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="lvl PASSED">{review.new} baru</span>
            <span className="lvl WARNING">{review.modified} diubah</span>
            <span className="lvl INFO">{review.unchanged} sama</span>
            {review.notRemoved > 0 && <span className="lvl INFO">{review.notRemoved} tidak dihapus</span>}
          </div>
          <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
            Repositori <b>{review.repo}</b> · branch <b>{review.branch}</b>
            {review.createBranch ? ` (baru, dari ${review.baseBranch})` : ' (yang ada)'}
            {review.folder ? ` · folder ${review.folder}` : ' · akar repo'} · {review.total} file
          </div>
          <div className="gh-files">
            {review.items.map((it) => (
              <div className="check" key={it.path}>
                <span className={'lvl ' + LVL[it.status]}>{LABEL[it.status]}</span>
                <span style={{ wordBreak: 'break-all' }}>{it.path}</span>
              </div>
            ))}
            {review.truncated && <div className="muted" style={{ fontSize: 12 }}>Daftar dipotong. Semua file tetap ikut diproses.</div>}
          </div>
          {review.notRemoved > 0 && (
            <p className="hint">File yang sudah ada di folder tujuan tapi tidak ada di hasil ini tidak akan dihapus.</p>
          )}

          {review.new + review.modified === 0 ? (
            <p className="hint">Semua file sudah sama dengan repositori. Tidak ada yang perlu di-push.</p>
          ) : (
            <>
              <label className="gh-confirm">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                <span>Saya sudah meninjau daftar di atas. Buat commit ke <b>{review.repo}</b> di branch <b>{review.branch}</b>.</span>
              </label>
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn primary" onClick={doPush} disabled={!canPushNow}>
                  {busy === 'push' ? 'Mengunggah ke GitHub…' : 'PUSH TO GITHUB'}
                </button>
                <button className="btn ghost" onClick={resetReview} disabled={!!busy}>Batal</button>
              </div>
            </>
          )}
        </div>
      )}

      {result && (
        <div className="gh-result">
          <div className="ok" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
            <GithubMark size={16} /> Commit terverifikasi di GitHub
          </div>
          <table style={{ marginTop: 8 }}>
            <tbody>
              <tr><th>Commit</th><td><code>{result.commitSha}</code></td></tr>
              <tr><th>File diunggah</th><td>{result.uploaded}</td></tr>
              <tr><th>Waktu</th><td>{new Date(result.timestamp).toLocaleString('id-ID')}</td></tr>
            </tbody>
          </table>
          <div className="row" style={{ marginTop: 10 }}>
            <a className="btn sm primary" href={result.commitUrl} target="_blank" rel="noopener noreferrer">Buka commit</a>
            <a className="btn sm" href={result.branchUrl} target="_blank" rel="noopener noreferrer">Buka branch</a>
            <a className="btn sm" href={result.repoUrl} target="_blank" rel="noopener noreferrer">Buka repositori</a>
          </div>
        </div>
      )}
    </div>
  );
}

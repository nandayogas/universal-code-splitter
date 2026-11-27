'use client';

const LANG = {
  html: { cls: 'html', label: 'HTML' }, htm: { cls: 'html', label: 'HTML' },
  css: { cls: 'css', label: 'CSS' }, scss: { cls: 'css', label: 'SCSS' },
  js: { cls: 'js', label: 'JS' }, mjs: { cls: 'js', label: 'JS' }, cjs: { cls: 'js', label: 'JS' }, jsx: { cls: 'js', label: 'JSX' },
  ts: { cls: 'ts', label: 'TS' }, tsx: { cls: 'ts', label: 'TSX' },
  py: { cls: 'py', label: 'PY' },
  json: { cls: 'json', label: 'JSON' },
  md: { cls: 'md', label: 'MD' },
};

// Bahasa utama = ekstensi yang paling sering muncul di daftar file.
export function primaryLang(paths) {
  const count = {};
  for (const p of paths || []) {
    const i = p.lastIndexOf('.');
    if (i <= 0) continue;
    const e = p.slice(i + 1).toLowerCase();
    if (LANG[e]) count[e] = (count[e] || 0) + 1;
  }
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return best ? LANG[best[0]] : { cls: '', label: '—' };
}

export function fmtBytes(n) {
  if (n == null) return '—';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

// Kartu proyek: bahasa, jumlah file, perkiraan ukuran, dan aksi rename, duplikat, serta hapus.
export default function ProjectCards({ projects, hasFilter, onOpen, onRename, onDuplicate, onDelete }) {
  if (projects.length === 0) {
    return (
      <div className="empty">
        {hasFilter
          ? 'Tidak ada proyek yang cocok dengan pencarian atau filter.'
          : 'Belum ada proyek tersimpan. Analisis kode lalu pilih "Simpan sebagai proyek".'}
      </div>
    );
  }
  return (
    <div className="proj-grid">
      {projects.map((p) => {
        const lang = primaryLang(p.paths);
        return (
          <article className="proj" key={p.id}>
            <div className="proj-head">
              <span className={'ext ' + lang.cls}>{lang.label}</span>
              <h3 title={p.name}>{p.name}</h3>
            </div>
            <div className="meta">
              <span>{p.file_count ?? '—'} file</span>
              <span>≈ {fmtBytes(p.size_bytes)}</span>
              <span>Mode: {p.mode}</span>
            </div>
            <div className="meta">
              <span>Diubah {new Date(p.updated_at).toLocaleString('id-ID')}</span>
            </div>
            <div className="actions">
              <button className="btn sm primary" onClick={() => onOpen(p.id)}>Buka</button>
              <button className="btn sm" onClick={() => onRename(p.id, p.name)}>Ganti nama</button>
              <button className="btn sm" onClick={() => onDuplicate(p.id)}>Duplikat</button>
              <button className="btn sm danger" onClick={() => onDelete(p.id, p.name)}>Hapus</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

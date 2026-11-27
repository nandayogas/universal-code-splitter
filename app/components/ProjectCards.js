'use client';

// Kartu proyek tersimpan. Data berasal dari /api/projects.
export default function ProjectCards({ projects, hasFilter, onOpen, onDelete }) {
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
      {projects.map((p) => (
        <article className="proj" key={p.id}>
          <h3 title={p.name}>{p.name}</h3>
          <div className="meta">
            <span>Mode: {p.mode}</span>
            <span>{p.file_count ?? '—'} file</span>
            <span>{new Date(p.updated_at).toLocaleString('id-ID')}</span>
          </div>
          <div className="actions">
            <button className="btn sm primary" onClick={() => onOpen(p.id)}>Buka proyek</button>
            <button className="btn sm danger" onClick={() => onDelete(p.id, p.name)}>Hapus</button>
          </div>
        </article>
      ))}
    </div>
  );
}

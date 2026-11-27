'use client';
import { primaryLang } from './ProjectCards.js';

export function relTime(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return Math.floor(diff / 60) + ' menit lalu';
  if (diff < 86400) return Math.floor(diff / 3600) + ' jam lalu';
  return Math.floor(diff / 86400) + ' hari lalu';
}

// Empat proyek terbaru. Klik untuk membuka proyek.
export default function RecentProjects({ projects, onOpen }) {
  if (projects.length === 0) {
    return <div className="empty">Belum ada proyek. Analisis kode lalu simpan sebagai proyek.</div>;
  }
  return (
    <div className="recent-grid">
      {projects.slice(0, 4).map((p) => {
        const lang = primaryLang(p.paths);
        return (
          <button key={p.id} className="recent" onClick={() => onOpen(p.id)} title={p.name}>
            <span className="recent-ico">{lang.label}</span>
            <span className="recent-txt">
              <b>{p.name}</b>
              <small>Terakhir diubah {relTime(p.updated_at)}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

'use client';
import Icon from './Icons.js';

// Empat kartu statistik. Angka '—' artinya belum tersedia (tamu atau data belum dimuat).
export default function StatCards({ stats, online, user }) {
  const val = (v) => (user && stats ? v : '—');
  const items = [
    { icon: 'folder', label: 'Total Proyek', value: val(stats?.projects), hint: 'proyek tersimpan' },
    { icon: 'file', label: 'File Dihasilkan', value: val(stats?.files), hint: 'dari semua proyek' },
    { icon: 'github', label: 'Push GitHub', value: val(stats?.pushes), hint: 'commit terverifikasi' },
    {
      icon: 'pulse',
      label: 'Status Sistem',
      value: online === null ? '…' : online ? 'Online' : 'Offline',
      hint: 'pengecekan server',
      tone: online === null ? '' : online ? 'ok' : 'err',
    },
  ];
  return (
    <div className="stat-grid">
      {items.map((i) => (
        <div className="stat" key={i.label}>
          <div className="stat-top">
            <span className="stat-ico"><Icon name={i.icon} size={16} /></span>
            <span className="stat-label">{i.label}</span>
          </div>
          <div className={'stat-value ' + (i.tone || '')}>{i.value}</div>
          <div className="stat-hint">{i.hint}</div>
        </div>
      ))}
    </div>
  );
}

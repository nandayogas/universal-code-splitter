'use client';
import { Logo } from './Brand.js';
import Icon from './Icons.js';

// Menu utama. Setiap item menunjuk ke bagian halaman yang benar-benar ada.
export const NAV = [
  { id: 'beranda', label: 'Beranda', icon: 'home', target: 'top' },
  { id: 'workspace', label: 'Workspace', icon: 'code', target: 'editor' },
  { id: 'proyek', label: 'Project Saya', icon: 'folder', target: 'proyek' },
  { id: 'github', label: 'Integrasi GitHub', icon: 'github', target: 'github' },
  { id: 'aktivitas', label: 'Riwayat Aktivitas', icon: 'history', target: 'aktivitas' },
  { id: 'pengaturan', label: 'Pengaturan', icon: 'settings', target: 'pengaturan' },
  { id: 'bantuan', label: 'Bantuan & Dokumentasi', icon: 'help', target: 'panduan' },
];

export default function Sidebar({ collapsed, active, user, onNavigate, onClose, onToggleCollapse }) {
  return (
    <aside className="sidebar" aria-label="Navigasi utama">
      <div className="sb-head">
        <Logo size={30} />
        <div className="sb-brand">
          <b>UCS</b>
          <small>Universal Code Splitter</small>
        </div>
        <button className="icon-btn sb-close" aria-label="Tutup menu" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>

      <nav className="sb-nav">
        {NAV.map((item) => (
          <button
            key={item.id}
            className={'sb-item' + (active === item.id ? ' on' : '')}
            onClick={() => onNavigate(item)}
            title={item.label}
          >
            <Icon name={item.icon} />
            <span className="sb-label">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="sb-foot">
        {user && (
          <div className="sb-user" title={user.email}>
            <span className="avatar">{user.email[0].toUpperCase()}</span>
            <span className="sb-label">{user.email}</span>
          </div>
        )}
        <button
          className="icon-btn sb-collapse"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
        >
          <Icon name={collapsed ? 'expand' : 'collapse'} />
        </button>
      </div>
    </aside>
  );
}

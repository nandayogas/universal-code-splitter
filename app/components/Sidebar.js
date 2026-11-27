'use client';
import { Logo } from './Brand.js';
import Icon from './Icons.js';

// Menu utama. Setiap item menunjuk ke bagian halaman yang benar-benar ada.
export const NAV = [
  { id: 'beranda', label: 'Dashboard', icon: 'home', target: 'top' },
  { id: 'workspace', label: 'Workspace', icon: 'code', target: 'editor' },
  { id: 'proyek', label: 'Project Saya', icon: 'folder', target: 'proyek' },
  { id: 'github', label: 'Integrasi GitHub', icon: 'github', target: 'github' },
  { id: 'aktivitas', label: 'Riwayat Aktivitas', icon: 'history', target: 'aktivitas' },
  { id: 'advanced', label: 'Advanced Splitter', icon: 'code', target: 'advanced' },
  { id: 'app-builder', label: 'App Builder', icon: 'code', target: 'app-builder' },
  { id: 'code-dna', label: 'CODE DNA', icon: 'code', target: 'code-dna' },
  { id: 'project-explorer', label: 'Project Explorer', icon: 'search', target: 'project-explorer' },
  { id: 'web-crawler', label: 'Web Crawler Studio', icon: 'search', target: 'web-crawler' },
  { id: 'dev-tools', label: 'Developer Tools', icon: 'file', target: 'dev-tools' },
  { id: 'workspace-designer', label: 'Workspace Designer', icon: 'settings', target: 'workspace-designer' },
  { id: 'upgrade', label: 'Upgrade PRO', icon: 'crown', target: 'upgrade' },
  { id: 'pengaturan', label: 'Pengaturan', icon: 'settings', target: 'pengaturan' },
  { id: 'bantuan', label: 'Bantuan & Dokumentasi', icon: 'help', target: 'panduan' },
];

export default function Sidebar({ collapsed, active, user, online, onNavigate, onClose, onToggleCollapse }) {
  const name = user ? user.email.split('@')[0] : '';
  return (
    <aside className="sidebar" aria-label="Navigasi utama">
      <div className="sb-head">
        <Logo size={34} />
        <div className="sb-brand">
          <b>UNIVERSAL</b>
          <b>CODE SPLITTER</b>
          <small>Split • Analyze • Deploy</small>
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
        {user ? (
          <div className="sb-user" title={user.email}>
            <span className="avatar">{user.email[0].toUpperCase()}</span>
            <div className="sb-who sb-label">
              <b>{name}</b>
              <small>
                <i className={'dot ' + (online === null ? '' : online ? 'on' : 'off')} />
                {online === null ? 'Memeriksa' : online ? 'Online' : 'Offline'}
              </small>
            </div>
          </div>
        ) : (
          <span className="sb-user sb-label muted">Belum masuk</span>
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

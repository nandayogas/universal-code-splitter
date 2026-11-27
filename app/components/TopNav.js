'use client';
import { GithubMark, Logo } from './Brand.js';
import Icon from './Icons.js';

// Navbar atas: hamburger, pencarian global (Ctrl+K), status server, GitHub, dan profil.
export default function TopNav({
  online, user, gh, onToggleSidebar, onOpenPalette, onOpenAuth,
  profileOpen, setProfileOpen, onGoSettings, onLogout,
}) {
  const statusCls = online === null ? '' : online ? 'on' : 'off';
  const statusTxt = online === null ? 'Memeriksa' : online ? 'System Online' : 'Offline';

  return (
    <header className="topbar">
      <button className="icon-btn" aria-label="Buka atau ciutkan menu" onClick={onToggleSidebar}>
        <Icon name="menu" />
      </button>
      <div className="mobile-brand">
        <Logo size={22} />
        <span>UCS</span>
      </div>

      <button className="search-trigger" onClick={onOpenPalette} aria-label="Cari (Ctrl+K)">
        <Icon name="search" size={16} />
        <span className="dim">Cari proyek, menu, atau perintah…</span>
        <kbd>Ctrl K</kbd>
      </button>

      <div className="topbar-right">
        {user && <span className={'plan-tag ' + user.plan.toLowerCase()} title="Paket aktif">{user.plan}</span>}
        <span className={'status-pill ' + statusCls}>
          <i />
          {statusTxt}
        </span>
        <a className="icon-btn" href="#github" aria-label="Integrasi GitHub" title="Integrasi GitHub">
          <GithubMark size={18} />
        </a>

        {gh.configured === false ? null : user && gh.connected ? (
          <span className="ghstate">
            <GithubMark size={14} />
            <b>@{gh.login}</b>
          </span>
        ) : user && gh.configured ? (
          <a className="btn sm gh" href="/api/github/connect">
            <GithubMark size={14} />
            Hubungkan GitHub
          </a>
        ) : null}

        {user ? (
          <div className="profile">
            <button
              className="icon-btn profile-btn"
              aria-label="Menu akun"
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen(!profileOpen)}
            >
              <span className="avatar">{user.email[0].toUpperCase()}</span>
            </button>
            {profileOpen && (
              <>
                <div className="menu-scrim" onClick={() => setProfileOpen(false)} />
                <div className="menu" role="menu">
                  <div className="menu-head">
                    <b>{user.email}</b>
                    {gh.connected && <span className="muted">GitHub: @{gh.login}</span>}
                  </div>
                  <button role="menuitem" onClick={onGoSettings}>Pengaturan</button>
                  {user.isAdmin && <a role="menuitem" href="/admin">Panel Admin</a>}
                  <button role="menuitem" onClick={() => { setProfileOpen(false); onLogout(); }}>Keluar</button>
                </div>
              </>
            )}
          </div>
        ) : (
          <button className="btn sm" onClick={onOpenAuth}>Masuk</button>
        )}
      </div>
    </header>
  );
}

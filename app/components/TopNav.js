import { Logo, GithubMark } from './Brand.js';

// Navigasi atas. Semua aksi di sini terhubung ke fungsi yang sudah ada.
export default function TopNav({ online, user, gh, onOpenAuth, onLogout, onDisconnectGh }) {
  return (
    <header className="topnav">
      <div className="brand">
        <Logo />
        <span className="brand-name">UNIVERSAL CODE SPLITTER STUDIO</span>
        <span className={'status-pill ' + (online === null ? '' : online ? 'on' : 'off')}>
          <i />
          {online === null ? 'MEMERIKSA' : online ? 'SYSTEM ONLINE' : 'OFFLINE'}
        </span>
      </div>

      <div className="navright">
        <a className="navlink hide-sm" href="#panduan">Dokumentasi</a>
        <a className="navlink" href="#proyek">Proyek Saya</a>

        {gh.configured === false ? (
          <span className="ghstate dim">GitHub belum diatur</span>
        ) : user && gh.connected ? (
          <span className="ghstate">
            <GithubMark size={14} />
            <b>@{gh.login}</b>
            <button className="btn sm ghost" onClick={onDisconnectGh}>Putuskan</button>
          </span>
        ) : (
          <a
            className="btn sm gh"
            href={user ? '/api/github/connect' : undefined}
            onClick={user ? undefined : (e) => { e.preventDefault(); onOpenAuth(); }}
          >
            <GithubMark size={14} />
            Hubungkan GitHub
          </a>
        )}

        {user ? (
          <span className="usermeta">
            <span className="avatar" title={user.email}>{user.email[0].toUpperCase()}</span>
            <span className="hide-sm">{user.email}</span>
            <button className="btn sm ghost" onClick={onLogout}>Keluar</button>
          </span>
        ) : (
          <button className="btn sm" onClick={onOpenAuth}>Masuk</button>
        )}
      </div>
    </header>
  );
}

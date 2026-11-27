'use client';
import { useEffect, useState } from 'react';

async function call(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json' } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Permintaan gagal.');
  return d;
}

const ACTION_LABEL = { GRANT: 'Aktivasi', EXTEND: 'Perpanjang', REVOKE: 'Pencabutan' };

export default function AdminPage() {
  const [me, setMe] = useState(undefined); // undefined = memuat
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([]);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState({ text: '', error: false });

  useEffect(() => {
    (async () => {
      try {
        const d = await call('/api/auth/me');
        setMe(d.user);
        if (d.user?.isAdmin) await load();
      } catch {
        setMe(null);
      }
    })();
  }, []);

  async function load() {
    try {
      const d = await call('/api/admin/users');
      setUsers(d.users);
      setEvents(d.events);
    } catch (e) {
      setMsg({ text: e.message, error: true });
    }
  }

  async function act(u, action) {
    if (action === 'revoke' && !window.confirm('Cabut PRO dari ' + u.email + '?')) return;
    setBusy(u.id);
    setMsg({ text: '', error: false });
    try {
      await call('/api/admin/users/' + u.id + '/plan', {
        method: 'POST',
        body: JSON.stringify({ action, days: 30 }),
      });
      setMsg({ text: 'Berhasil diperbarui untuk ' + u.email + '.', error: false });
      await load();
    } catch (e) {
      setMsg({ text: e.message, error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="wrap" style={{ paddingTop: 24 }}>
      <div className="row" style={{ marginBottom: 16 }}>
        <a className="btn sm ghost" href="/">← Kembali ke aplikasi</a>
        <span className="grow" />
        <span className="muted" style={{ fontSize: 12 }}>Panel Admin</span>
      </div>

      <div className="section-head">
        <h2>Manajemen membership</h2>
      </div>

      {me === undefined && <div className="empty">Memuat…</div>}

      {me === null && (
        <div className="empty">Masuk terlebih dahulu di aplikasi, lalu buka halaman ini lagi.</div>
      )}

      {me && !me.isAdmin && <div className="empty">Akun ini tidak punya akses admin.</div>}

      {me?.isAdmin && (
        <>
          {msg.text && <div className={'toast ' + (msg.error ? 'err' : 'ok')}>{msg.text}</div>}

          <div className="card" style={{ padding: 0, overflow: 'auto', marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 'auto' }}>Email</th>
                  <th style={{ width: 'auto' }}>Paket</th>
                  <th style={{ width: 'auto' }}>Berlaku sampai</th>
                  <th style={{ width: 'auto' }}>Proyek</th>
                  <th style={{ width: 'auto' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.email}</td>
                    <td><span className={'plan-tag ' + u.plan.toLowerCase()}>{u.plan}</span></td>
                    <td>{u.plan_expires_at ? new Date(u.plan_expires_at).toLocaleDateString('id-ID') : '—'}</td>
                    <td>{u.project_count}</td>
                    <td>
                      <div className="row">
                        {u.plan !== 'PRO' ? (
                          <button className="btn sm primary" disabled={busy === u.id} onClick={() => act(u, 'grant')}>Aktifkan 30 hari</button>
                        ) : (
                          <>
                            <button className="btn sm" disabled={busy === u.id} onClick={() => act(u, 'extend')}>Perpanjang 30 hari</button>
                            <button className="btn sm danger" disabled={busy === u.id} onClick={() => act(u, 'revoke')}>Cabut</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr><td colSpan={5} className="muted">Belum ada pengguna.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="section-head" style={{ marginTop: 24 }}>
            <h2>Riwayat membership</h2>
          </div>
          <div className="card activity">
            {events.length === 0 && <div className="muted" style={{ padding: 14 }}>Belum ada perubahan.</div>}
            {events.map((e) => (
              <div className="act" key={e.id}>
                <span className="act-type">{ACTION_LABEL[e.type] || e.type}</span>
                <div className="act-body">
                  <span>{e.target_email}: {e.note}</span>
                  <span className="dim act-time">
                    oleh {e.actor_email || 'sistem'} · {new Date(e.created_at).toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

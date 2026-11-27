'use client';

const ACCESS_LABEL = {
  OK: { text: 'Tersedia', cls: 'ok' },
  PRO_REQUIRED: { text: 'Perlu PRO', cls: 'warn' },
  COMING_SOON: { text: 'Segera hadir', cls: 'dim' },
};

const fmtDate = (v) => new Date(v).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtStamp = (v) => new Date(v).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

// Halaman Upgrade dan dashboard membership. Semua data berasal dari /api/membership.
export default function MembershipPanel({ user, membership, onLogin }) {
  if (!user) {
    return (
      <div className="card">
        <div className="row">
          <span className="muted">Masuk untuk melihat paket, pemakaian, dan fitur PRO.</span>
          <span className="grow" />
          <button className="btn sm" onClick={onLogin}>Masuk</button>
        </div>
      </div>
    );
  }
  if (!membership) {
    return <div className="card muted">Memuat status membership…</div>;
  }

  const { plan, expiresAt, daysLeft, expired, usage, features, events } = membership;
  const p = usage.projects;
  const isPro = plan === 'PRO';
  const free = features.filter((f) => f.plan === 'FREE');
  const pro = features.filter((f) => f.plan === 'PRO');
  const ending = isPro && daysLeft !== null && daysLeft <= 7;

  return (
    <div className="mem">
      <div className="mem-top">
        <div className={'card mem-plan' + (isPro ? ' is-pro' : '')}>
          <div className="row">
            <span className={'plan-tag ' + plan.toLowerCase()}>{plan}</span>
            <span className="muted">Paket aktif</span>
          </div>
          {isPro ? (
            <p className="mem-line">
              {expiresAt
                ? <>Berlaku sampai <b>{fmtDate(expiresAt)}</b> ({daysLeft} hari lagi).</>
                : <>Aktif tanpa tanggal berakhir, sampai dicabut admin.</>}
            </p>
          ) : (
            <p className="mem-line">
              {expired
                ? <>Masa PRO Anda sudah berakhir. Paket kembali ke FREE.</>
                : <>Paket gratis dengan batas {p.limit} proyek.</>}
            </p>
          )}
          {ending && <p className="warn mem-line">PRO berakhir dalam {daysLeft} hari. Hubungi admin untuk perpanjangan.</p>}
        </div>

        <div className="card mem-usage">
          <div className="row">
            <b>Proyek tersimpan</b>
            <span className="grow" />
            <span className={p.full ? 'warn' : 'muted'}>{p.used} dari {p.limit}</span>
          </div>
          <div
            className={'meter' + (p.full ? ' full' : '')}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={p.limit}
            aria-valuenow={p.used}
            aria-label="Pemakaian proyek"
          >
            <i style={{ width: p.percent + '%' }} />
          </div>
          {p.full && (
            <p className="warn mem-line">
              {isPro
                ? 'Batas proyek tercapai. Hapus proyek lama untuk menyimpan yang baru.'
                : 'Batas FREE tercapai. Hapus proyek lama atau aktifkan PRO untuk batas 200 proyek.'}
            </p>
          )}
        </div>
      </div>

      <div className="mem-compare">
        <div className="card">
          <div className="row"><b>FREE</b><span className="grow" /><span className="muted">{!isPro ? 'Paket Anda' : ''}</span></div>
          <ul className="flist">
            {free.map((f) => <li key={f.id}><span className="ok">✓</span> {f.name}</li>)}
          </ul>
        </div>
        <div className="card pro-card">
          <div className="row"><b>PRO</b><span className="grow" />{isPro && <span className="muted">Paket Anda</span>}</div>
          <ul className="flist">
            {pro.map((f) => {
              const a = ACCESS_LABEL[f.access] || ACCESS_LABEL.COMING_SOON;
              return (
                <li key={f.id}>
                  <span>{f.name}</span>
                  <span className={'fstate ' + a.cls}>{f.status === 'coming_soon' ? 'Segera hadir' : a.text}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {!isPro && (
        <div className="card mem-cta">
          <b>Cara mengaktifkan PRO</b>
          <p className="muted mem-line">
            Pembayaran online belum tersedia. Saat ini PRO diaktifkan manual oleh admin untuk periode tertentu.
            Kirim email akun Anda ({user.email}) ke admin untuk meminta aktivasi.
          </p>
          <p className="hint">Sebagian besar fitur PRO masih dikembangkan. Yang aktif sekarang baru batas proyek 200.</p>
        </div>
      )}

      <div className="card">
        <b>Riwayat membership</b>
        {events.length === 0 ? (
          <p className="muted mem-line">Belum ada perubahan paket.</p>
        ) : (
          <ul className="flist">
            {events.map((e, i) => (
              <li key={i}><span>{e.note}</span><span className="dim">{fmtStamp(e.created_at)}</span></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

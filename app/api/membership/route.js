export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../lib/db.js';
import { currentUser } from '../../../lib/auth.js';
import { effectivePlan, projectLimit } from '../../../lib/membership-rules.js';
import { FEATURES, checkFeature, daysLeft, usageOf } from '../../../lib/features.js';

// Status membership milik pengguna yang sedang masuk. Semua angka dihitung dari database.
export async function GET() {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });

    const plan = effectivePlan(u.plan, u.plan_expires_at);
    const [{ n }] = await db()`SELECT count(*)::int AS n FROM projects WHERE user_id = ${u.id}`;
    const events = await db()`SELECT type, note, created_at FROM membership_events
      WHERE user_id = ${u.id} ORDER BY created_at DESC LIMIT 10`;

    return NextResponse.json({
      plan,
      expiresAt: u.plan_expires_at ?? null,
      daysLeft: daysLeft(plan, u.plan_expires_at),
      // Paket tersimpan PRO tetapi sudah lewat tanggal: ditampilkan sebagai "berakhir".
      expired: u.plan === 'PRO' && plan === 'FREE',
      usage: { projects: usageOf(n, projectLimit(plan)) },
      features: FEATURES.map((f) => ({ ...f, access: checkFeature(plan, f.id).code })),
      events,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

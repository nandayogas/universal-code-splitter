export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../../../../lib/db.js';
import { requireAdmin } from '../../../../../../lib/admin.js';
import { logMembership } from '../../../../../../lib/membership.js';
import { effectivePlan, parseDays } from '../../../../../../lib/membership-rules.js';

const ACTIONS = ['grant', 'extend', 'revoke'];

// body: { action: 'grant' | 'extend' | 'revoke', days?: 1..365 }
export async function POST(req, { params }) {
  try {
    const guard = await requireAdmin();
    if (guard.error) return guard.error;

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'ID pengguna tidak valid.' }, { status: 400 });
    }
    const body = await req.json().catch(() => ({}));
    if (!ACTIONS.includes(body.action)) {
      return NextResponse.json({ error: 'Aksi tidak dikenal.' }, { status: 400 });
    }
    const days = body.action === 'revoke' ? 0 : parseDays(body.days);
    if (days === null) {
      return NextResponse.json({ error: 'Masa aktif harus 1 sampai 365 hari.' }, { status: 400 });
    }

    let rows;
    if (body.action === 'grant') {
      rows = await db()`UPDATE users SET plan = 'PRO',
          plan_expires_at = now() + make_interval(days => ${days}::int)
        WHERE id = ${id}
        RETURNING id, email, plan, plan_expires_at`;
    } else if (body.action === 'extend') {
      rows = await db()`UPDATE users SET plan = 'PRO',
          plan_expires_at = GREATEST(COALESCE(plan_expires_at, now()), now()) + make_interval(days => ${days}::int)
        WHERE id = ${id}
        RETURNING id, email, plan, plan_expires_at`;
    } else {
      rows = await db()`UPDATE users SET plan = 'FREE', plan_expires_at = NULL
        WHERE id = ${id}
        RETURNING id, email, plan, plan_expires_at`;
    }
    if (!rows.length) return NextResponse.json({ error: 'Pengguna tidak ditemukan.' }, { status: 404 });

    const note = body.action === 'revoke'
      ? 'PRO dicabut, paket kembali ke FREE'
      : `PRO ${body.action === 'grant' ? 'diaktifkan' : 'diperpanjang'} ${days} hari`;
    await logMembership(guard.user.id, id, body.action.toUpperCase(), note);

    const u = rows[0];
    return NextResponse.json({
      user: { id: u.id, email: u.email, plan: effectivePlan(u.plan, u.plan_expires_at), planExpiresAt: u.plan_expires_at },
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

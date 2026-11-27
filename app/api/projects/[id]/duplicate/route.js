export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../../../lib/db.js';
import { currentUser } from '../../../../../lib/auth.js';
import { logActivity } from '../../../../../lib/activity.js';
import { effectivePlan, projectLimit } from '../../../../../lib/membership-rules.js';

// Salin proyek milik pengguna yang sedang login. Isi tidak diubah.
export async function POST(_req, { params }) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 });

    const [{ n }] = await db()`SELECT count(*)::int AS n FROM projects WHERE user_id = ${u.id}`;
    const plan = effectivePlan(u.plan, u.plan_expires_at);
    const limit = projectLimit(plan);
    if (n >= limit) {
      const msg = plan === 'FREE'
        ? `Batas FREE ${limit} proyek sudah tercapai. Hapus proyek lama atau minta aktivasi PRO ke admin.`
        : `Batas ${limit} proyek sudah tercapai.`;
      return NextResponse.json({ error: msg, code: 'LIMIT_REACHED' }, { status: 403 });
    }

    const rows = await db()`INSERT INTO projects (user_id, name, mode, files, original, notes)
      SELECT user_id, left(name || ' (salinan)', 120), mode, files, original, notes
      FROM projects WHERE id = ${id} AND user_id = ${u.id}
      RETURNING id, name, mode, updated_at`;
    if (!rows.length) return NextResponse.json({ error: 'Proyek tidak ditemukan.' }, { status: 404 });
    await logActivity(u.id, 'duplicate', 'Duplikat: ' + rows[0].name, {});
    return NextResponse.json({ project: rows[0] }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

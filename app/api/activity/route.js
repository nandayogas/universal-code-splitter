export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../lib/db.js';
import { currentUser } from '../../../lib/auth.js';
import { logActivity, CLIENT_TYPES } from '../../../lib/activity.js';

export async function GET(req) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const limit = Math.min(Number(new URL(req.url).searchParams.get('limit')) || 50, 200);
    const rows = await db()`SELECT id, type, title, detail, created_at FROM activity_logs
      WHERE user_id = ${u.id} ORDER BY created_at DESC LIMIT ${limit}`;
    return NextResponse.json({ activity: rows });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    if (!CLIENT_TYPES.includes(body.type)) {
      return NextResponse.json({ error: 'Tipe aktivitas tidak valid.' }, { status: 400 });
    }
    const title = String(body.title || '').trim();
    if (!title) return NextResponse.json({ error: 'Judul aktivitas wajib diisi.' }, { status: 400 });
    const detail = body.detail && typeof body.detail === 'object' && !Array.isArray(body.detail) ? body.detail : {};
    await logActivity(u.id, body.type, title, detail);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

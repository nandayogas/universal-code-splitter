export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db, schema } from '../../../../lib/db.js';
import { createSession } from '../../../../lib/auth.js';

export async function POST(req) {
  try {
    await schema();
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    const rows = await db()`SELECT id, email, password_hash FROM users WHERE email = ${email}`;
    const ok = rows.length && (await bcrypt.compare(password, rows[0].password_hash));
    if (!ok) {
      return NextResponse.json({ error: 'Email atau password salah.' }, { status: 401 });
    }

    await createSession(rows[0].id);
    return NextResponse.json({ user: { id: rows[0].id, email: rows[0].email } });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

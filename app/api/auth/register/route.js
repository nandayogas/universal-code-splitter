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

    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return NextResponse.json({ error: 'Email tidak valid.' }, { status: 400 });
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
      return NextResponse.json({ error: 'Password maksimal 72 byte.' }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: 'Password minimal 8 karakter.' }, { status: 400 });
    }

    const exists = await db()`SELECT id FROM users WHERE email = ${email}`;
    if (exists.length) {
      return NextResponse.json({ error: 'Email sudah terdaftar. Silakan masuk.' }, { status: 409 });
    }

    const hash = await bcrypt.hash(password, 10);
    const [user] = await db()`INSERT INTO users (email, password_hash)
      VALUES (${email}, ${hash}) RETURNING id, email`;
    await createSession(user.id);
    return NextResponse.json({ user });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

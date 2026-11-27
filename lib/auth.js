import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { db, schema } from './db.js';

const COOKIE = 'ucs_session';
const MAX_AGE = 30 * 24 * 60 * 60; // 30 hari

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

export async function createSession(userId) {
  await schema();
  const token = crypto.randomBytes(32).toString('base64url');
  await db()`INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${sha(token)}, ${userId}, now() + interval '30 days')`;
  cookies().set(COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function currentUser() {
  await schema();
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  const rows = await db()`SELECT u.id, u.email, u.plan, u.plan_expires_at FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${sha(token)} AND s.expires_at > now()`;
  return rows[0] ?? null;
}

export async function endSession() {
  await schema();
  const token = cookies().get(COOKIE)?.value;
  if (token) await db()`DELETE FROM sessions WHERE token_hash = ${sha(token)}`;
  cookies().delete(COOKIE);
}

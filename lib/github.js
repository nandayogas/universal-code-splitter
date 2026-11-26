import crypto from 'node:crypto';
import { db, schema } from './db.js';
import { decryptToken } from './token-crypto.js';

export const STATE_COOKIE = 'ucs_gh_state';
export const STATE_PATH = '/api/github';

export function appOrigin(req) {
  const fixed = process.env.APP_URL?.trim().replace(/\/$/, '');
  return fixed || new URL(req.url).origin;
}

export function redirectUri(req) {
  return `${appOrigin(req)}/api/github/callback`;
}

export function githubConfigured() {
  return Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
}

export function newState() {
  return crypto.randomBytes(24).toString('base64url');
}

export function sameState(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

export async function getConnection(userId) {
  await schema();
  const rows = await db()`SELECT github_id, github_login, access_token_enc, scope, connected_at
    FROM github_connections WHERE user_id = ${userId}`;
  return rows[0] ?? null;
}

// Dipakai langkah berikutnya (daftar repo & push). Token tidak pernah dikirim ke browser.
export async function getAccessToken(userId) {
  const c = await getConnection(userId);
  return c ? decryptToken(c.access_token_enc) : null;
}

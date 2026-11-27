export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db, schema } from '../../../../lib/db.js';
import { currentUser } from '../../../../lib/auth.js';
import { encryptToken } from '../../../../lib/token-crypto.js';
import { githubConfigured, redirectUri, appOrigin, sameState, STATE_COOKIE, STATE_PATH } from '../../../../lib/github.js';

function done(origin, status) {
  const res = NextResponse.redirect(`${origin}/?github=${status}`);
  res.cookies.set(STATE_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: STATE_PATH, maxAge: 0 });
  return res;
}

export async function GET(req) {
  const origin = appOrigin(req);
  try {
    const sp = new URL(req.url).searchParams;
    if (sp.get('error')) return done(origin, 'denied');

    const u = await currentUser();
    if (!u) return done(origin, 'login_required');
    if (!githubConfigured()) return done(origin, 'not_configured');

    const code = sp.get('code');
    const cookieState = req.cookies.get(STATE_COOKIE)?.value;
    if (!code || !sameState(sp.get('state'), cookieState)) return done(origin, 'bad_state');

    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: redirectUri(req),
      }),
    });
    const tok = await tokenRes.json().catch(() => ({}));
    if (!tok.access_token) {
      console.error('GitHub token exchange gagal:', tok.error || tokenRes.status);
      return done(origin, 'exchange_failed');
    }

    const meRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tok.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'universal-code-splitter',
      },
    });
    const me = await meRes.json().catch(() => ({}));
    if (!meRes.ok || !me.login) return done(origin, 'profile_failed');

    await schema();
    await db()`INSERT INTO github_connections (user_id, github_id, github_login, access_token_enc, scope)
      VALUES (${u.id}, ${me.id}, ${me.login}, ${encryptToken(tok.access_token)}, ${String(tok.scope || '')})
      ON CONFLICT (user_id) DO UPDATE SET
        github_id = EXCLUDED.github_id,
        github_login = EXCLUDED.github_login,
        access_token_enc = EXCLUDED.access_token_enc,
        scope = EXCLUDED.scope,
        connected_at = now()`;
    return done(origin, 'connected');
  } catch (err) {
    console.error(err);
    return done(origin, 'error');
  }
}

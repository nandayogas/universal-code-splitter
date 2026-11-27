export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { currentUser } from '../../../../lib/auth.js';
import { githubConfigured, newState, redirectUri, appOrigin, STATE_COOKIE, STATE_PATH } from '../../../../lib/github.js';

export async function GET(req) {
  try {
    const origin = appOrigin(req);
    const u = await currentUser();
    if (!u) return NextResponse.redirect(`${origin}/?github=login_required`);
    if (!githubConfigured()) return NextResponse.redirect(`${origin}/?github=not_configured`);

    const state = newState();
    const url = new URL('https://github.com/login/oauth/authorize');
    url.searchParams.set('client_id', process.env.GITHUB_CLIENT_ID);
    url.searchParams.set('redirect_uri', redirectUri(req));
    url.searchParams.set('scope', 'repo');
    url.searchParams.set('state', state);

    const res = NextResponse.redirect(url.toString());
    res.cookies.set(STATE_COOKIE, state, {
      httpOnly: true, secure: true, sameSite: 'lax', path: STATE_PATH, maxAge: 600,
    });
    return res;
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

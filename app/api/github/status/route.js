export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { currentUser } from '../../../../lib/auth.js';
import { getConnection, githubConfigured } from '../../../../lib/github.js';

export async function GET() {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const c = await getConnection(u.id);
    return NextResponse.json({
      configured: githubConfigured(),
      connected: Boolean(c),
      login: c?.github_login ?? null,
      scope: c?.scope ?? null,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

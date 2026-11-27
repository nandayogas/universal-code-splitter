export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { currentUser } from '../../../../lib/auth.js';
import { getAccessToken } from '../../../../lib/github.js';
import { gh, NAME_RE } from '../../../../lib/github-api.js';

// GET /api/github/branches?repo=owner/name
export async function GET(req) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const token = await getAccessToken(u.id);
    if (!token) return NextResponse.json({ error: 'GitHub belum terhubung.' }, { status: 400 });

    const [owner, name] = String(new URL(req.url).searchParams.get('repo') || '').split('/');
    if (!NAME_RE.test(owner || '') || !NAME_RE.test(name || '')) {
      return NextResponse.json({ error: 'Repositori tidak valid.' }, { status: 400 });
    }
    const info = await gh(token, `/repos/${owner}/${name}`);
    const branches = await gh(token, `/repos/${owner}/${name}/branches?per_page=100`);
    return NextResponse.json({
      defaultBranch: info.default_branch,
      canPush: Boolean(info.permissions?.push),
      branches: branches.map((b) => b.name),
    });
  } catch (e) {
    const status = e.status && e.status < 600 ? e.status : 500;
    if (status === 500) console.error(e);
    return NextResponse.json({ error: status === 500 ? 'Terjadi kesalahan di server.' : e.message }, { status });
  }
}

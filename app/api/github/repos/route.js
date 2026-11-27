export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { currentUser } from '../../../../lib/auth.js';
import { getAccessToken } from '../../../../lib/github.js';
import { gh, NAME_RE } from '../../../../lib/github-api.js';

function fail(e) {
  const status = e.status && e.status < 600 ? e.status : 500;
  if (status === 500) console.error(e);
  return NextResponse.json({ error: status === 500 ? 'Terjadi kesalahan di server.' : e.message }, { status });
}

async function tokenFor(u) {
  if (!u) throw Object.assign(new Error('Harus masuk terlebih dahulu.'), { status: 401 });
  const token = await getAccessToken(u.id);
  if (!token) throw Object.assign(new Error('GitHub belum terhubung.'), { status: 400 });
  return token;
}

// Daftar repositori yang bisa diakses akun (maks 300).
export async function GET() {
  try {
    const token = await tokenFor(await currentUser());
    const repos = [];
    for (let page = 1; page <= 3; page++) {
      const batch = await gh(token, `/user/repos?per_page=100&page=${page}&sort=updated&affiliation=owner,collaborator,organization_member`);
      for (const r of batch) {
        repos.push({
          full_name: r.full_name,
          owner: r.owner.login,
          name: r.name,
          private: r.private,
          default_branch: r.default_branch,
          can_push: Boolean(r.permissions?.push),
          updated_at: r.updated_at,
        });
      }
      if (batch.length < 100) break;
    }
    return NextResponse.json({ repos });
  } catch (e) {
    return fail(e);
  }
}

// Buat repositori baru di akun pengguna, dengan commit awal (auto_init) agar bisa langsung di-push.
export async function POST(req) {
  try {
    const token = await tokenFor(await currentUser());
    const body = await req.json().catch(() => ({}));
    const name = String(body.name || '').trim();
    if (!NAME_RE.test(name)) {
      return NextResponse.json({ error: 'Nama repositori hanya boleh huruf, angka, titik, strip, dan garis bawah.' }, { status: 400 });
    }
    const repo = await gh(token, '/user/repos', {
      method: 'POST',
      body: JSON.stringify({
        name,
        private: body.private !== false,
        auto_init: true,
        description: 'Dibuat dari Universal Code Splitter Studio',
      }),
    });
    return NextResponse.json({
      repo: { full_name: repo.full_name, owner: repo.owner.login, name: repo.name, default_branch: repo.default_branch, can_push: true, private: repo.private },
    });
  } catch (e) {
    return fail(e);
  }
}

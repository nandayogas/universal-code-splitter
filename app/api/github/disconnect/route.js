export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../../lib/db.js';
import { currentUser } from '../../../../lib/auth.js';
import { getAccessToken, githubConfigured } from '../../../../lib/github.js';

export async function POST() {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });

    // Best-effort: cabut izin di sisi GitHub supaya token benar-benar mati.
    if (githubConfigured()) {
      try {
        const token = await getAccessToken(u.id);
        if (token) {
          const basic = Buffer.from(`${process.env.GITHUB_CLIENT_ID}:${process.env.GITHUB_CLIENT_SECRET}`).toString('base64');
          await fetch(`https://api.github.com/applications/${process.env.GITHUB_CLIENT_ID}/grant`, {
            method: 'DELETE',
            headers: {
              Authorization: `Basic ${basic}`,
              Accept: 'application/vnd.github+json',
              'Content-Type': 'application/json',
              'User-Agent': 'universal-code-splitter',
            },
            body: JSON.stringify({ access_token: token }),
          });
        }
      } catch (e) {
        console.error('Cabut grant GitHub gagal (diabaikan):', e.message);
      }
    }

    await db()`DELETE FROM github_connections WHERE user_id = ${u.id}`;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

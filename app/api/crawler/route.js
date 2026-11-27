export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { requireFeature } from '../../../lib/feature-gate.js';
import { crawl, normalizeUrl, CRAWL_LIMITS } from '../../../lib/crawler.js';
import { safeFetch, readLimited } from '../../../lib/safe-url.js';

// Web Crawler Studio (PRO). Hanya untuk situs yang pengguna miliki atau boleh akses.
// Dibatasi: robots.txt dihormati, jeda antarpermintaan, jumlah halaman, kedalaman, dan anggaran waktu.
// Batasan: tombol "hentikan" dari UI tidak bisa memotong permintaan yang sudah berjalan di serverless;
// yang berlaku adalah anggaran waktu. Cooldown per pengguna hanya per instance server.

const COOLDOWN_MS = 60_000;
const lastRun = new Map();

export async function POST(req) {
  const gate = await requireFeature('web_crawler');
  if (gate.error) return gate.error;
  const { user, plan } = gate;

  const raw = await req.text();
  if (raw.length > 4000) return NextResponse.json({ error: 'Permintaan terlalu besar.', code: 'TOO_LARGE' }, { status: 413 });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Body harus JSON valid.', code: 'BAD_REQUEST' }, { status: 400 });
  }

  const start = normalizeUrl(String(body?.url || ''));
  if (!start) return NextResponse.json({ error: 'URL tidak valid (hanya http/https).', code: 'BAD_REQUEST' }, { status: 400 });
  const maxPages = Math.min(CRAWL_LIMITS.maxPages, Math.max(1, Number(body.maxPages) || 10));
  const maxDepth = Math.min(CRAWL_LIMITS.maxDepth, Math.max(0, Number(body.maxDepth) || 2));

  const wait = (lastRun.get(user.id) ?? 0) + COOLDOWN_MS - Date.now();
  if (wait > 0) {
    return NextResponse.json({ error: `Tunggu ${Math.ceil(wait / 1000)} detik sebelum menjelajah lagi.`, code: 'RATE_LIMITED' }, { status: 429 });
  }
  lastRun.set(user.id, Date.now());

  try {
    const result = await crawl(start, {
      maxPages,
      maxDepth,
      fetchPage: async (url) => {
        const r = await safeFetch(url);
        const isHtml = /text\/html/i.test(r.contentType);
        const body = r.status < 400 && isHtml ? await readLimited(r.res, CRAWL_LIMITS.maxBytes) : '';
        if (!r.res.bodyUsed && r.res.body) await r.res.body.cancel().catch(() => {});
        return { status: r.status, contentType: r.contentType, body };
      },
      robotsFor: async (origin) => {
        const r = await safeFetch(origin + '/robots.txt');
        if (r.status !== 200) return null;
        return readLimited(r.res, 200_000);
      },
    });
    return NextResponse.json({ result, plan });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Penjelajahan gagal.', code: 'CRAWL_FAILED' }, { status: 400 });
  }
}

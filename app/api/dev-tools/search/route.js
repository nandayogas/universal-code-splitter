export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { requireFeature } from '../../../../lib/feature-gate.js';
import { db } from '../../../../lib/db.js';
import { searchFiles } from '../../../../lib/dev-tools.js';

// Global Code Search (PRO). Body: { projectId, query, regex?, caseSensitive? }.
// Hanya membaca proyek milik pengguna yang sedang masuk.
export async function POST(req) {
  const gate = await requireFeature('dev_tools');
  if (gate.error) return gate.error;
  const { user } = gate;
  const raw = await req.text();
  if (raw.length > 100_000) return NextResponse.json({ error: 'Permintaan terlalu besar.', code: 'TOO_LARGE' }, { status: 413 });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Body harus JSON valid.', code: 'BAD_REQUEST' }, { status: 400 });
  }
  const id = Number(body?.projectId);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'ID proyek tidak valid.', code: 'BAD_REQUEST' }, { status: 400 });
  const query = String(body.query ?? '').slice(0, 300);
  try {
    const rows = await db()`SELECT name, files FROM projects WHERE id = ${id} AND user_id = ${user.id}`;
    if (!rows.length) return NextResponse.json({ error: 'Proyek tidak ditemukan.', code: 'NOT_FOUND' }, { status: 404 });
    const pairs = (Array.isArray(rows[0].files) ? rows[0].files : []).filter((p) => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string');
    const res = searchFiles(pairs, query, { regex: !!body.regex, caseSensitive: !!body.caseSensitive });
    if (res.error) return NextResponse.json({ error: res.error, code: 'BAD_QUERY' }, { status: 400 });
    return NextResponse.json({ project: rows[0].name, ...res, filesSearched: pairs.length });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { requireFeature } from '../../../lib/feature-gate.js';
import { db } from '../../../lib/db.js';
import { analyzeProject, blueprintMarkdown, DNA_LIMITS } from '../../../lib/code-dna.js';

// CODE DNA (PRO). Gate dicek di server. Body: { projectId } atau { files: [[path, isi], ...] }.
// Analisis dijalankan di server. Hasilnya dikirim ke klien untuk ditampilkan.
const MAX_BODY = 6 * 1024 * 1024;

function validPairs(arr) {
  return Array.isArray(arr)
    && arr.length > 0
    && arr.length <= DNA_LIMITS.maxFiles
    && arr.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string');
}

export async function POST(req) {
  const gate = await requireFeature('code_dna');
  if (gate.error) return gate.error;
  const { user } = gate;

  const raw = await req.text();
  if (raw.length > MAX_BODY) {
    return NextResponse.json({ error: 'Permintaan terlalu besar.', code: 'TOO_LARGE' }, { status: 413 });
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Body harus JSON valid.', code: 'BAD_REQUEST' }, { status: 400 });
  }

  let files;
  let name = 'Proyek';
  if (body && body.projectId !== undefined) {
    const id = Number(body.projectId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'ID proyek tidak valid.', code: 'BAD_REQUEST' }, { status: 400 });
    }
    try {
      const rows = await db()`SELECT id, name, files FROM projects WHERE id = ${id} AND user_id = ${user.id}`;
      if (!rows.length) return NextResponse.json({ error: 'Proyek tidak ditemukan.', code: 'NOT_FOUND' }, { status: 404 });
      files = rows[0].files;
      name = rows[0].name;
    } catch (err) {
      console.error(err);
      return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
    }
  } else if (validPairs(body?.files)) {
    files = body.files;
    name = typeof body.name === 'string' ? body.name.slice(0, 120) : name;
  } else {
    return NextResponse.json({ error: 'Kirim projectId atau daftar berkas.', code: 'BAD_REQUEST' }, { status: 400 });
  }

  const pairs = (Array.isArray(files) ? files : []).filter((p) => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string');
  const result = analyzeProject(new Map(pairs));
  if (!result.ok) return NextResponse.json({ error: result.error, code: 'ANALYSIS_REJECTED' }, { status: 400 });

  return NextResponse.json({ name, result, blueprint: blueprintMarkdown(result, name), plan: gate.plan });
}

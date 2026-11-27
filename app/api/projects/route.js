export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../lib/db.js';
import { currentUser } from '../../../lib/auth.js';
import { logActivity } from '../../../lib/activity.js';
import { guardAppBuilderSave } from '../../../lib/app-builder-save.js';
import { effectivePlan, projectLimit } from '../../../lib/membership-rules.js';

const MAX_CHARS = 4 * 1024 * 1024;

// files/original disimpan sebagai array pasangan [path, isi] agar urutan tetap terjaga.
function validPairs(arr) {
  return Array.isArray(arr)
    && arr.length > 0
    && arr.length <= 500
    && arr.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string');
}

export async function GET() {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    // paths: nama file saja (untuk ikon bahasa). size_bytes: perkiraan ukuran dari JSON tersimpan.
    const projects = await db()`SELECT id, name, mode, updated_at,
        jsonb_array_length(files) AS file_count,
        octet_length(files::text) AS size_bytes,
        COALESCE((SELECT array_agg(f->>0) FROM jsonb_array_elements(files) AS f), '{}') AS paths
      FROM projects WHERE user_id = ${u.id} ORDER BY updated_at DESC LIMIT 100`;
    return NextResponse.json({ projects });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    if (JSON.stringify(body).length > MAX_CHARS) {
      return NextResponse.json({ error: 'Proyek terlalu besar (maks 4 MB).' }, { status: 413 });
    }
    const name = String(body.name || '').trim().slice(0, 120);
    if (!name) return NextResponse.json({ error: 'Nama proyek wajib diisi.' }, { status: 400 });
    if (!validPairs(body.files) || !validPairs(body.original)) {
      return NextResponse.json({ error: 'Data proyek tidak valid.' }, { status: 400 });
    }
    const guard = await guardAppBuilderSave(String(body.mode || ''), body.files);
    if (guard) return guard;
    const notes = Array.isArray(body.notes) ? body.notes.map(String).slice(0, 100) : [];

    const [{ n }] = await db()`SELECT count(*)::int AS n FROM projects WHERE user_id = ${u.id}`;
    const plan = effectivePlan(u.plan, u.plan_expires_at);
    const limit = projectLimit(plan);
    if (n >= limit) {
      const msg = plan === 'FREE'
        ? `Batas FREE ${limit} proyek sudah tercapai. Hapus proyek lama atau minta aktivasi PRO ke admin.`
        : `Batas ${limit} proyek sudah tercapai.`;
      return NextResponse.json({ error: msg, code: 'LIMIT_REACHED' }, { status: 403 });
    }

    const [project] = await db()`INSERT INTO projects (user_id, name, mode, files, original, notes)
      VALUES (${u.id}, ${name}, ${String(body.mode || 'single')},
        ${JSON.stringify(body.files)}::jsonb,
        ${JSON.stringify(body.original)}::jsonb,
        ${JSON.stringify(notes)}::jsonb)
      RETURNING id, name, mode, updated_at`;
    await logActivity(u.id, 'project', 'Proyek dibuat: ' + name, { mode: String(body.mode || 'single'), files: body.files.length });
    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

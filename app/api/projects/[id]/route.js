export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../../lib/db.js';
import { currentUser } from '../../../../lib/auth.js';
import { logActivity } from '../../../../lib/activity.js';
import { guardAppBuilderSave } from '../../../../lib/app-builder-save.js';

const MAX_CHARS = 4 * 1024 * 1024;

function validPairs(arr) {
  return Array.isArray(arr)
    && arr.length > 0
    && arr.length <= 500
    && arr.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string');
}

function parseId(params) {
  const id = Number(params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(_req, { params }) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const id = parseId(params);
    if (!id) return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 });

    const rows = await db()`SELECT id, name, mode, files, original, notes, updated_at
      FROM projects WHERE id = ${id} AND user_id = ${u.id}`;
    if (!rows.length) return NextResponse.json({ error: 'Proyek tidak ditemukan.' }, { status: 404 });
    return NextResponse.json({ project: rows[0] });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

export async function PUT(req, { params }) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const id = parseId(params);
    if (!id) return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 });

    const body = await req.json().catch(() => ({}));
    if (JSON.stringify(body).length > MAX_CHARS) {
      return NextResponse.json({ error: 'Proyek terlalu besar (maks 4 MB).' }, { status: 413 });
    }
    if (!validPairs(body.files)) {
      return NextResponse.json({ error: 'Data proyek tidak valid.' }, { status: 400 });
    }
    const [existing] = await db()`SELECT mode FROM projects WHERE id = ${id} AND user_id = ${u.id}`;
    if (!existing) return NextResponse.json({ error: 'Proyek tidak ditemukan.' }, { status: 404 });
    const guard = await guardAppBuilderSave(existing.mode, body.files);
    if (guard) return guard;
    const notes = Array.isArray(body.notes) ? body.notes.map(String).slice(0, 100) : [];

    const rows = await db()`UPDATE projects
      SET files = ${JSON.stringify(body.files)}::jsonb,
          notes = ${JSON.stringify(notes)}::jsonb,
          updated_at = now()
      WHERE id = ${id} AND user_id = ${u.id}
      RETURNING id, name, updated_at`;
    if (!rows.length) return NextResponse.json({ error: 'Proyek tidak ditemukan.' }, { status: 404 });
    await logActivity(u.id, 'save', 'Perubahan disimpan: ' + rows[0].name, { files: body.files.length });
    return NextResponse.json({ project: rows[0] });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

export async function DELETE(_req, { params }) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const id = parseId(params);
    if (!id) return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 });

    const rows = await db()`DELETE FROM projects WHERE id = ${id} AND user_id = ${u.id} RETURNING name`;
    if (rows.length) await logActivity(u.id, 'delete', 'Proyek dihapus: ' + rows[0].name, {});
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

// Ganti nama proyek. updated_at sengaja tidak diubah, karena ini bukan edit isi.
export async function PATCH(req, { params }) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const id = parseId(params);
    if (!id) return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 });

    const body = await req.json().catch(() => ({}));
    const name = String(body.name || '').trim().slice(0, 120);
    if (!name) return NextResponse.json({ error: 'Nama proyek wajib diisi.' }, { status: 400 });

    const rows = await db()`UPDATE projects SET name = ${name}
      WHERE id = ${id} AND user_id = ${u.id}
      RETURNING id, name, mode, updated_at`;
    if (!rows.length) return NextResponse.json({ error: 'Proyek tidak ditemukan.' }, { status: 404 });
    await logActivity(u.id, 'rename', 'Ganti nama: ' + name, {});
    return NextResponse.json({ project: rows[0] });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

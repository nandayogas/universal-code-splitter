export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../../lib/db.js';
import { requireFeature } from '../../../../lib/feature-gate.js';
import { logActivity } from '../../../../lib/activity.js';
import { sanitizeName, sanitizeSettings, settingsSize } from '../../../../lib/workspace-settings.js';

function parseId(params) {
  const id = Number(params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Ubah nama dan/atau pengaturan. Pemulihan default dikirim sebagai settings kosong.
export async function PATCH(req, { params }) {
  const gate = await requireFeature('workspace_designer');
  if (gate.error) return gate.error;
  const id = parseId(params);
  if (!id) return NextResponse.json({ error: 'ID tidak valid.', code: 'BAD_REQUEST' }, { status: 400 });
  try {
    const body = await req.json().catch(() => ({}));
    const current = await db()`SELECT name, settings FROM workspaces WHERE id = ${id} AND user_id = ${gate.user.id}`;
    if (!current.length) return NextResponse.json({ error: 'Workspace tidak ditemukan.', code: 'NOT_FOUND' }, { status: 404 });

    const name = body.name !== undefined ? sanitizeName(body.name) : current[0].name;
    if (!name) return NextResponse.json({ error: 'Nama workspace wajib diisi.', code: 'BAD_REQUEST' }, { status: 400 });
    const settings = body.settings !== undefined ? sanitizeSettings(body.settings) : current[0].settings;
    if (settingsSize(settings) > 8 * 1024) {
      return NextResponse.json({ error: 'Pengaturan terlalu besar.', code: 'TOO_LARGE' }, { status: 413 });
    }

    const rows = await db()`UPDATE workspaces SET name = ${name}, settings = ${JSON.stringify(settings)}::jsonb, updated_at = now()
      WHERE id = ${id} AND user_id = ${gate.user.id}
      RETURNING id, name, settings, updated_at`;
    await logActivity(gate.user.id, 'workspace', 'Workspace diperbarui: ' + name, {});
    return NextResponse.json({ workspace: rows[0] });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

export async function DELETE(_req, { params }) {
  const gate = await requireFeature('workspace_designer');
  if (gate.error) return gate.error;
  const id = parseId(params);
  if (!id) return NextResponse.json({ error: 'ID tidak valid.', code: 'BAD_REQUEST' }, { status: 400 });
  try {
    const rows = await db()`DELETE FROM workspaces WHERE id = ${id} AND user_id = ${gate.user.id} RETURNING name`;
    if (!rows.length) return NextResponse.json({ error: 'Workspace tidak ditemukan.', code: 'NOT_FOUND' }, { status: 404 });
    await logActivity(gate.user.id, 'workspace', 'Workspace dihapus: ' + rows[0].name, {});
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

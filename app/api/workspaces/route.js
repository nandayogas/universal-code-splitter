export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../lib/db.js';
import { requireFeature } from '../../../lib/feature-gate.js';
import { logActivity } from '../../../lib/activity.js';
import { MAX_WORKSPACES, sanitizeName, sanitizeSettings, settingsSize } from '../../../lib/workspace-settings.js';

// Workspace Designer (PRO): daftar dan pembuatan workspace milik pengguna.
export async function GET() {
  const gate = await requireFeature('workspace_designer');
  if (gate.error) return gate.error;
  try {
    const rows = await db()`SELECT id, name, settings, updated_at FROM workspaces
      WHERE user_id = ${gate.user.id} ORDER BY updated_at DESC LIMIT ${MAX_WORKSPACES}`;
    return NextResponse.json({ workspaces: rows, limit: MAX_WORKSPACES });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

export async function POST(req) {
  const gate = await requireFeature('workspace_designer');
  if (gate.error) return gate.error;
  try {
    const body = await req.json().catch(() => ({}));
    const name = sanitizeName(body.name);
    if (!name) return NextResponse.json({ error: 'Nama workspace wajib diisi.', code: 'BAD_REQUEST' }, { status: 400 });
    const settings = sanitizeSettings(body.settings);
    if (settingsSize(settings) > 8 * 1024) {
      return NextResponse.json({ error: 'Pengaturan terlalu besar.', code: 'TOO_LARGE' }, { status: 413 });
    }

    const [{ n }] = await db()`SELECT count(*)::int AS n FROM workspaces WHERE user_id = ${gate.user.id}`;
    if (n >= MAX_WORKSPACES) {
      return NextResponse.json({ error: `Batas ${MAX_WORKSPACES} workspace sudah tercapai. Hapus workspace lama dulu.`, code: 'LIMIT_REACHED' }, { status: 403 });
    }

    const rows = await db()`INSERT INTO workspaces (user_id, name, settings)
      VALUES (${gate.user.id}, ${name}, ${JSON.stringify(settings)}::jsonb)
      RETURNING id, name, settings, updated_at`;
    await logActivity(gate.user.id, 'workspace', 'Workspace dibuat: ' + name, {});
    return NextResponse.json({ workspace: rows[0] }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../lib/db.js';
import { currentUser } from '../../../lib/auth.js';

// Statistik nyata untuk dashboard: dihitung dari proyek dan riwayat aktivitas milik pengguna.
export async function GET() {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });

    const [p] = await db()`SELECT count(*)::int AS projects,
        COALESCE(sum(jsonb_array_length(files)), 0)::int AS files
      FROM projects WHERE user_id = ${u.id}`;
    const [g] = await db()`SELECT count(*)::int AS pushes
      FROM activity_logs WHERE user_id = ${u.id} AND type = 'github_push'`;

    return NextResponse.json({ projects: p.projects, files: p.files, pushes: g.pushes });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

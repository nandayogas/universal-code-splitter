export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { db } from '../../../../lib/db.js';
import { requireAdmin } from '../../../../lib/admin.js';
import { effectivePlan } from '../../../../lib/membership-rules.js';

export async function GET() {
  try {
    const guard = await requireAdmin();
    if (guard.error) return guard.error;

    const users = await db()`SELECT u.id, u.email, u.plan, u.plan_expires_at, u.created_at,
        (SELECT count(*)::int FROM projects p WHERE p.user_id = u.id) AS project_count
      FROM users u ORDER BY u.created_at DESC LIMIT 200`;
    const events = await db()`SELECT e.id, e.type, e.note, e.created_at,
        t.email AS target_email, a.email AS actor_email
      FROM membership_events e
      JOIN users t ON t.id = e.user_id
      LEFT JOIN users a ON a.id = e.actor_id
      ORDER BY e.created_at DESC LIMIT 50`;

    return NextResponse.json({
      users: users.map((u) => ({ ...u, plan: effectivePlan(u.plan, u.plan_expires_at) })),
      events,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

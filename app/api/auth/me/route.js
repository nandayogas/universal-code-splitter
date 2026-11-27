export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { currentUser } from '../../../../lib/auth.js';
import { effectivePlan, isAdminEmail } from '../../../../lib/membership-rules.js';

export async function GET() {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ user: null });
    return NextResponse.json({
      user: {
        id: u.id,
        email: u.email,
        plan: effectivePlan(u.plan, u.plan_expires_at),
        planExpiresAt: u.plan_expires_at ?? null,
        isAdmin: isAdminEmail(u.email),
      },
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ user: null });
  }
}

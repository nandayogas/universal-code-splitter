import { NextResponse } from 'next/server';
import { currentUser } from './auth.js';
import { effectivePlan } from './membership-rules.js';
import { checkFeature } from './features.js';

// Dipakai di awal setiap route API fitur berbayar. Dicek di server, bukan hanya disembunyikan di UI.
//   const gate = await requireFeature('advanced_splitter');
//   if (gate.error) return gate.error;
//   const { user, plan } = gate;
export async function requireFeature(featureId) {
  const u = await currentUser();
  if (!u) {
    return { error: NextResponse.json({ error: 'Harus masuk terlebih dahulu.', code: 'AUTH_REQUIRED' }, { status: 401 }) };
  }
  const plan = effectivePlan(u.plan, u.plan_expires_at);
  const res = checkFeature(plan, featureId);
  if (!res.allowed) {
    const status = res.code === 'PRO_REQUIRED' ? 403 : res.code === 'COMING_SOON' ? 501 : 400;
    return { error: NextResponse.json({ error: res.message, code: res.code, feature: featureId }, { status }) };
  }
  return { user: u, plan };
}

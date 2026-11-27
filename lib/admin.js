import { NextResponse } from 'next/server';
import { currentUser } from './auth.js';
import { isAdminEmail } from './membership-rules.js';

// Memastikan pengguna sudah masuk dan terdaftar di ADMIN_EMAILS. Dicek di server.
export async function requireAdmin() {
  const u = await currentUser();
  if (!u) return { error: NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 }) };
  if (!isAdminEmail(u.email)) return { error: NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 403 }) };
  return { user: u };
}

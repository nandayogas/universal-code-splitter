export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { endSession } from '../../../../lib/auth.js';

export async function POST() {
  try {
    await endSession();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Terjadi kesalahan di server.' }, { status: 500 });
  }
}

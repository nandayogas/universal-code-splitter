export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { requireFeature } from '../../../../lib/feature-gate.js';
import { diffLines } from '../../../../lib/dev-tools.js';

// Code Diff Studio (PRO). Body: { a: string, b: string }.
export async function POST(req) {
  const gate = await requireFeature('dev_tools');
  if (gate.error) return gate.error;
  const raw = await req.text();
  if (raw.length > 4 * 1024 * 1024) return NextResponse.json({ error: 'Permintaan terlalu besar.', code: 'TOO_LARGE' }, { status: 413 });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Body harus JSON valid.', code: 'BAD_REQUEST' }, { status: 400 });
  }
  if (typeof body?.a !== 'string' || typeof body?.b !== 'string') {
    return NextResponse.json({ error: 'Kirim a dan b berupa teks.', code: 'BAD_REQUEST' }, { status: 400 });
  }
  try {
    return NextResponse.json(diffLines(body.a, body.b));
  } catch (err) {
    return NextResponse.json({ error: err.message, code: 'LIMIT' }, { status: 400 });
  }
}

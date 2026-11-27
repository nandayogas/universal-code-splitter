export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { requireFeature } from '../../../../lib/feature-gate.js';
import { normalizeBlueprint, generateFiles } from '../../../../lib/app-builder.js';

// App Builder (PRO). Gate dicek di server. Body: { blueprint }.
// Mengembalikan file hasil generate. Blueprint divalidasi ulang di sini, tidak dipercaya dari klien.
export async function POST(req) {
  const gate = await requireFeature('app_builder');
  if (gate.error) return gate.error;

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body harus JSON valid.', code: 'BAD_REQUEST' }, { status: 400 });
  }

  const norm = normalizeBlueprint(body?.blueprint);
  if (!norm.ok) {
    return NextResponse.json({ error: 'Blueprint tidak valid.', code: 'INVALID_BLUEPRINT', errors: norm.errors }, { status: 400 });
  }

  // Proyek impor tidak punya desain. Kodenya tidak boleh diganti dengan hasil generate kosong.
  if (norm.blueprint.imported) {
    return NextResponse.json({ error: 'Proyek impor hanya berisi kode dan tidak dibuat ulang dari desain.', code: 'IMPORTED_PROJECT' }, { status: 400 });
  }
  const files = [...generateFiles(norm.blueprint)];
  return NextResponse.json({ name: norm.blueprint.name, files });
}

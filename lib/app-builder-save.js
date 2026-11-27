import { NextResponse } from 'next/server';
import { requireFeature } from './feature-gate.js';
import { normalizeBlueprint, BLUEPRINT_FILE } from './app-builder.js';

// Dipanggil sebelum menyimpan proyek bermode app-builder (buat baru atau perbarui).
// Mengembalikan null jika boleh lanjut, atau respons error jika tidak.
export async function guardAppBuilderSave(mode, files) {
  if (mode !== 'app-builder') return null;
  const gate = await requireFeature('app_builder');
  if (gate.error) return gate.error;
  const entry = files.find((p) => p[0] === BLUEPRINT_FILE);
  let parsed = null;
  try { parsed = entry ? JSON.parse(entry[1]) : null; } catch { parsed = null; }
  const norm = normalizeBlueprint(parsed);
  if (!norm.ok) {
    return NextResponse.json({ error: 'Blueprint tidak valid.', code: 'INVALID_BLUEPRINT', errors: norm.errors }, { status: 400 });
  }
  return null;
}

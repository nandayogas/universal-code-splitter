export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { requireFeature } from '../../../../lib/feature-gate.js';
import { normalizeBlueprint, generateFiles, buildReport, countNodes } from '../../../../lib/app-builder.js';

// Build aplikasi web statis (PRO). Langkahnya nyata: validasi blueprint, generate file,
// lalu jalankan mesin validasi Code Splitter pada hasil. Tidak ada bundler atau toolchain React/Next di sini.
export async function POST(req) {
  const gate = await requireFeature('app_builder');
  if (gate.error) return gate.error;

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body harus JSON valid.', code: 'BAD_REQUEST' }, { status: 400 });
  }

  const log = [];
  log.push({ level: 'info', text: 'Memeriksa blueprint…' });
  const norm = normalizeBlueprint(body?.blueprint);
  if (!norm.ok) {
    for (const e of norm.errors) log.push({ level: 'error', text: e });
    log.push({ level: 'error', text: 'Build dihentikan: blueprint tidak valid.' });
    return NextResponse.json({ ok: false, log, errors: norm.errors, code: 'INVALID_BLUEPRINT' }, { status: 400 });
  }
  log.push({ level: 'ok', text: `Blueprint valid: ${countNodes(norm.blueprint.components)} komponen.` });

  // Jika pengguna sudah mengedit kode manual (mode Code/Hybrid), yang diperiksa adalah kode itu,
  // bukan hasil generate ulang. Dengan begitu laporan sesuai dengan file yang akan diunduh.
  const edited = Array.isArray(body.files) && body.files.length > 0 && body.files.length <= (norm.blueprint.imported ? 300 : 20)
    && body.files.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string');
  let files;
  if (edited) {
    files = new Map(body.files);
    log.push({ level: 'info', text: 'Memeriksa kode yang diedit manual.' });
  } else if (norm.blueprint.imported) {
    log.push({ level: 'error', text: 'Build dihentikan: proyek impor tidak punya desain. Kirim berkas kodenya.' });
    return NextResponse.json({ ok: false, log, errors: ['Proyek impor tidak punya desain.'], code: 'IMPORTED_PROJECT' }, { status: 400 });
  } else {
    files = generateFiles(norm.blueprint);
    for (const [path, content] of files) {
      log.push({ level: 'ok', text: `${path} dibuat (${Buffer.byteLength(content, 'utf8')} byte).` });
    }
  }

  const report = buildReport(files);
  const level = report.ok ? 'ok' : 'error';
  log.push({ level, text: `Validasi: ${report.counts.PASSED} lolos, ${report.counts.WARNING} peringatan, ${report.counts.ERROR} error.` });
  log.push({ level: report.ok ? 'ok' : 'error', text: report.ok ? 'Build selesai.' : 'Build selesai dengan error. Periksa laporan.' });

  return NextResponse.json({ ok: report.ok, name: norm.blueprint.name, report, log, plan: gate.plan });
}

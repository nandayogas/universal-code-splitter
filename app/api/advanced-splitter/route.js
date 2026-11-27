export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { requireFeature } from '../../../lib/feature-gate.js';
import { batchSplit, applyRules, analyzeDependencies, buildTree, folderSummary } from '../../../lib/advanced-splitter.js';
import { MAX_BYTES } from '../../../lib/splitter.js';

// Advanced Code Splitter (PRO). Gate dicek di server, bukan hanya di UI.
// Body: { op: 'batch' | 'analyze', items: [{name, text}], rules?: [...] }
//   batch   -> pemisahan per item + aturan kustom (rules) untuk path hasil
//   analyze -> graf dependency, orphan, siklus, dan pohon folder
export async function POST(req) {
  const gate = await requireFeature('advanced_splitter');
  if (gate.error) return gate.error;

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body harus JSON valid.', code: 'BAD_REQUEST' }, { status: 400 });
  }

  const items = Array.isArray(body?.items) ? body.items : [];
  const total = items.reduce((n, it) => n + (typeof it?.text === 'string' ? Buffer.byteLength(it.text, 'utf8') : 0), 0);
  if (total > MAX_BYTES * 4) {
    return NextResponse.json({ error: 'Total ukuran terlalu besar.', code: 'TOO_LARGE' }, { status: 413 });
  }

  try {
    if (body?.op === 'batch') {
      const results = batchSplit(items);
      let rules = null;
      if (Array.isArray(body.rules) && body.rules.length) {
        // Aturan diterapkan pada file hasil dari semua item yang berhasil.
        const merged = new Map();
        for (const r of results) {
          if (!r.ok) continue;
          for (const f of r.files) merged.set(`${r.name}::${f.path}`, f.path);
        }
        const source = new Map([...merged.values()].map((p) => [p, '']));
        const applied = applyRules(source, body.rules);
        rules = { moved: applied.moved, errors: applied.errors, paths: [...applied.files.keys()] };
      }
      return NextResponse.json({ plan: gate.plan, results, rules });
    }

    if (body?.op === 'analyze') {
      const files = new Map(items.filter((it) => typeof it?.name === 'string' && typeof it?.text === 'string')
        .map((it) => [it.name, it.text]));
      const graph = analyzeDependencies(files);
      return NextResponse.json({
        plan: gate.plan,
        graph,
        tree: buildTree(files.keys()),
        folders: folderSummary(files.keys()),
      });
    }

    return NextResponse.json({ error: 'op harus "batch" atau "analyze".', code: 'BAD_REQUEST' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err?.message || 'Permintaan tidak valid.', code: 'BAD_REQUEST' }, { status: 400 });
  }
}

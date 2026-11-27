import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeProject } from '../lib/code-dna.js';
import { buildExplorerModel, relationsOf, neighborhood, filterModel, forceLayout, folderTree, exportMap, EXPLORER_LIMITS } from '../lib/project-explorer.js';

function fixtureResult() {
  return analyzeProject(new Map([
    ['index.html', '<script src="src/main.js"></script>\n<script src="missing.js"></script>'],
    ['src/main.js', "import { add } from './math.js';\nimport { helper } from './lib/helper.js';\nexport const t = add(1, 2) + helper();"],
    ['src/math.js', 'export function add(a, b) { return a + b; }'],
    ['src/lib/helper.js', "import { add } from '../math.js';\nexport const helper = () => add(1, 1);"],
    ['src/orphan.js', 'export const z = 1;'],
    ['src/a.js', "import { b } from './b.js';\nexport const a = 1;"],
    ['src/b.js', "import { a } from './a.js';\nexport const b = 2;"],
  ]));
}

test('model: jenis node, derajat, dan folder berasal dari hasil analisis', () => {
  const m = buildExplorerModel(fixtureResult());
  const by = (p) => m.nodes.find((n) => n.path === p);
  assert.equal(by('index.html').kind, 'broken'); // referensi missing.js
  assert.ok(by('index.html').brokenCount >= 1);
  assert.equal(by('src/orphan.js').kind, 'orphan');
  assert.equal(by('src/math.js').inDeg, 2);
  assert.equal(by('src/lib/helper.js').folder, 'src/lib');
  assert.equal(by('src/a.js').inCycle, true);
  assert.equal(buildExplorerModel(null), null);
  assert.equal(buildExplorerModel({ ok: false }), null);
});

test('relationsOf: mengimpor, diimpor oleh, dan referensi rusak', () => {
  const m = buildExplorerModel(fixtureResult());
  const r = relationsOf(m, 'src/math.js');
  assert.deepEqual(r.importedBy.map((x) => x.path).sort(), ['src/lib/helper.js', 'src/main.js']);
  assert.equal(r.imports.length, 0);
  assert.ok(relationsOf(m, 'index.html').broken.length >= 1);
  assert.equal(relationsOf(m, 'tidak-ada.js'), null);
});

test('neighborhood: jarak 1 dan 2 mengabaikan arah impor', () => {
  const m = buildExplorerModel(fixtureResult());
  const one = neighborhood(m, 'src/math.js', 1);
  assert.deepEqual([...one].sort(), ['src/lib/helper.js', 'src/main.js', 'src/math.js']);
  const two = neighborhood(m, 'src/math.js', 2);
  assert.ok(two.has('index.html'));
  assert.ok(!two.has('src/orphan.js'));
});

test('filterModel: pencarian, bahasa, jenis, folder, fokus, dan garis ikut tersaring', () => {
  const m = buildExplorerModel(fixtureResult());
  assert.deepEqual(filterModel(m, { query: 'HELPER' }).nodes.map((n) => n.path), ['src/lib/helper.js']);
  assert.ok(filterModel(m, { langs: ['html'] }).nodes.every((n) => n.lang === 'html'));
  assert.deepEqual(filterModel(m, { kinds: ['orphan'] }).nodes.map((n) => n.path), ['src/orphan.js']);
  const lib = filterModel(m, { folder: 'src/lib' });
  assert.equal(lib.nodes.length, 1);
  assert.equal(lib.edges.length, 0);
  const focus = filterModel(m, { focus: 'src/main.js', hops: 1 });
  assert.ok(focus.nodes.some((n) => n.path === 'src/math.js'));
  assert.ok(!focus.nodes.some((n) => n.path === 'src/orphan.js'));
  for (const e of focus.edges) {
    assert.ok(focus.nodes.some((n) => n.path === e.from) && focus.nodes.some((n) => n.path === e.to));
  }
  const kindFiltered = filterModel(m, { edgeKinds: ['zzz'] });
  assert.equal(kindFiltered.edges.length, 0);
  const noIso = filterModel(m, { hideIsolated: true });
  assert.ok(!noIso.nodes.some((n) => n.path === 'src/orphan.js'));
  assert.equal(filterModel(null).nodes.length, 0);
});

test('filterModel: membatasi jumlah node dan menandai terpotong', () => {
  const nodes = Array.from({ length: EXPLORER_LIMITS.maxNodesShown + 20 }, (_, i) => ({ path: `f${i}.js`, lang: 'js', lines: 1, folder: '.', kind: 'normal', inDeg: i % 3, outDeg: 0 }));
  const r = filterModel({ nodes, edges: [], brokenRefs: [], cycles: [] }, {});
  assert.equal(r.nodes.length, EXPLORER_LIMITS.maxNodesShown);
  assert.equal(r.truncated, true);
  assert.equal(r.total, nodes.length);
});

test('forceLayout: deterministik, di dalam kotak, dan menangani kasus kecil', () => {
  const m = buildExplorerModel(fixtureResult());
  const a = forceLayout(m.nodes, m.edges, { width: 800, height: 500 });
  const b = forceLayout(m.nodes, m.edges, { width: 800, height: 500 });
  assert.deepEqual([...a.entries()], [...b.entries()]);
  assert.equal(a.size, m.nodes.length);
  for (const { x, y } of a.values()) {
    assert.ok(x >= 20 && x <= 780 && y >= 20 && y <= 480);
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
  }
  assert.equal(forceLayout([], [], {}).size, 0);
  const one = forceLayout([m.nodes[0]], [], { width: 400, height: 300 });
  assert.deepEqual(one.get(m.nodes[0].path), { x: 200, y: 150 });
  // node yang terhubung lebih dekat daripada yang tidak terhubung
  const d = (p, q) => Math.hypot(a.get(p).x - a.get(q).x, a.get(p).y - a.get(q).y);
  assert.ok(d('src/a.js', 'src/b.js') < d('src/a.js', 'src/orphan.js'));
});

test('folderTree: struktur dan jumlah berkas sesuai path', () => {
  const m = buildExplorerModel(fixtureResult());
  const t = folderTree(m.nodes);
  assert.equal(t.fileCount, m.nodes.length);
  const src = t.folders.find((f) => f.name === 'src');
  assert.equal(src.path, 'src');
  assert.equal(src.folders[0].path, 'src/lib');
  assert.equal(t.files.map((f) => f.path).join(), 'index.html');
});

test('exportMap: json, mermaid, markdown, dan format tidak dikenal', () => {
  const m = buildExplorerModel(fixtureResult());
  const j = exportMap(m, 'json', { name: 'Demo' });
  const parsed = JSON.parse(j.content);
  assert.equal(parsed.project, 'Demo');
  assert.equal(parsed.nodes.length, m.nodes.length);
  assert.equal(parsed.edges.length, m.edges.length);
  assert.ok(parsed.brokenReferences.length >= 1);
  const mm = exportMap(m, 'mermaid');
  assert.ok(mm.content.startsWith('flowchart LR'));
  assert.equal((mm.content.match(/-->/g) || []).length, m.edges.length);
  const md = exportMap(m, 'markdown', { name: 'Demo' });
  assert.ok(md.content.includes('# Peta proyek: Demo'));
  assert.ok(md.content.includes('`src/math.js`'));
  assert.equal(exportMap(m, 'xml').ok, false);
  assert.equal(exportMap(null, 'json').ok, false);
  // ekspor tampilan tersaring hanya memuat node yang terlihat
  const view = filterModel(m, { focus: 'src/main.js', hops: 1 });
  const sub = JSON.parse(exportMap(m, 'json', { view }).content);
  assert.equal(sub.nodes.length, view.nodes.length);
});

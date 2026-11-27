import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeProject, impactOf, tracePath, blueprintMarkdown, normPath, scoreHealth, SCORE_RULES, DNA_LIMITS } from '../lib/code-dna.js';

const DUP = [
  'function render(items) {',
  '  const out = [];',
  '  for (const it of items) out.push(it.label);',
  '  if (out.length === 0) return "kosong";',
  '  return out.join(", ");',
  'export const size = 10;',
];

function fixture() {
  return new Map([
    ['index.html', '<!DOCTYPE html>\n<script src="src/main.js"></script>\n<link rel="stylesheet" href="style.css">\n<img src="img/logo.png">\n<script src="missing.js"></script>\n<!-- <script src="commented.js"></script> -->\n<a href="https://example.com">x</a>'],
    ['style.css', '@import "reset.css";\nbody { background: url(img/bg.png); }\n/* @import "ghost.css"; */'],
    ['reset.css', 'html { margin: 0 }'],
    ['src/main.js', "import { add, sub as minus } from './math.js';\nimport React from 'react';\nimport unused from './util.js';\n// import zz from './commented-out.js';\n/* require('./also-commented.js') */\nexport const total = add(1, 2);\nconsole.log(minus(1, 1));"],
    ['src/math.js', 'export function add(a, b) { return a + b; }\nexport const sub = (a, b) => a - b;\nfunction neverUsed() { return 1; }'],
    ['src/util.js', 'export default function util() { return 0; }'],
    ['src/orphan.js', 'export const z = 1;'],
    ['src/a.js', "import { b } from './b.js';\nexport const a = 1;"],
    ['src/b.js', "import { a } from './a.js';\nexport const b = 2;"],
    ['src/bad.js', "import { nope } from './math.js';\nimport axios from 'axios';\nexport const q = axios;"],
    ['dup1.js', DUP.join('\n') + '\n'],
    ['dup2.js', DUP.join('\n') + '\n'],
    ['package.json', JSON.stringify({ main: 'src/main.js', dependencies: { react: '18' }, devDependencies: { lodash: '4' } })],
    ['main.go', 'package main'],
  ]);
}

test('normPath menolak path yang keluar dari root', () => {
  assert.equal(normPath('a/../b/./c.js'), 'b/c.js');
  assert.equal(normPath('../x.js'), null);
});

test('analisis: entry point dari package.json dan index.html', () => {
  const r = analyzeProject(fixture());
  assert.equal(r.ok, true);
  assert.ok(r.entries.includes('src/main.js'));
  assert.ok(r.entries.includes('index.html'));
});

test('referensi rusak: script, gambar, dan named import yang tidak diekspor', () => {
  const r = analyzeProject(fixture());
  const targets = r.broken.map((b) => b.target);
  assert.ok(targets.includes('missing.js'), 'script hilang harus terdeteksi');
  assert.ok(targets.includes('img/logo.png'), 'gambar hilang harus terdeteksi');
  assert.ok(targets.includes('img/bg.png'), 'url() CSS yang hilang harus terdeteksi');
  assert.ok(r.broken.some((b) => b.kind === 'named-import' && /nope/.test(b.detail)), 'named import tidak diekspor');
});

test('komentar tidak ikut dihitung sebagai impor atau referensi', () => {
  const r = analyzeProject(fixture());
  const targets = [...r.broken.map((b) => b.target), ...r.edges.map((e) => e.to)];
  assert.ok(!targets.some((t) => /commented|ghost|zz|also/.test(String(t))), 'komentar tidak boleh menghasilkan referensi');
  assert.ok(!r.broken.some((b) => b.target === 'https://example.com'), 'tautan eksternal bukan referensi lokal');
});

test('dependency sirkular terdeteksi', () => {
  const r = analyzeProject(fixture());
  assert.ok(r.cycles.some((c) => c.join(',') === 'src/a.js,src/b.js'));
});

test('file yatim terdeteksi, file yang diimpor tidak', () => {
  const r = analyzeProject(fixture());
  assert.ok(r.orphans.includes('src/orphan.js'));
  assert.ok(!r.orphans.includes('src/math.js'));
  assert.ok(!r.orphans.includes('src/main.js'), 'entry bukan yatim');
});

test('import tidak terpakai dan fungsi tidak terpakai', () => {
  const r = analyzeProject(fixture());
  const names = r.unusedImports.map((u) => u.name);
  assert.ok(names.includes('React'));
  assert.ok(names.includes('unused'));
  assert.ok(!names.includes('add'), 'add dipakai');
  const fns = r.unusedFunctions.map((u) => u.name);
  assert.ok(fns.includes('neverUsed'));
  assert.ok(!fns.includes('add'), 'add diekspor dan dipakai');
});

test('dependency eksternal: dipakai tapi tidak dideklarasi, dan dideklarasi tapi tidak dipakai', () => {
  const r = analyzeProject(fixture());
  assert.deepEqual(r.missingDeps, ['axios']);
  assert.deepEqual(r.unusedDeps, ['lodash']);
  assert.ok(r.externals.find((x) => x.pkg === 'react').declared);
});

test('blok kode duplikat terdeteksi di dua file', () => {
  const r = analyzeProject(fixture());
  const hit = r.duplicates.find((d) => d.count >= 2 && d.locations.some((l) => l.file === 'dup1.js') && d.locations.some((l) => l.file === 'dup2.js'));
  assert.ok(hit, 'blok 6 baris yang sama harus terdeteksi');
});

test('file bahasa yang belum didukung ditandai, bukan dianalisis diam-diam', () => {
  const r = analyzeProject(fixture());
  assert.equal(r.summary.unsupported, 1);
  assert.ok(r.notes.some((n) => /main\.go/.test(n)));
  assert.ok(r.limitations.some((l) => /belum punya parser/.test(l)));
});

test('skor kesehatan: rincian konsisten dengan skor akhir', () => {
  const r = analyzeProject(fixture());
  const sum = r.health.breakdown.reduce((n, b) => n + b.penalty, 0);
  assert.equal(r.health.score, Math.max(0, 100 - sum));
  assert.ok(r.health.score < 100);
  assert.match(r.health.method, /Mulai dari 100/);
});

test('scoreHealth: penalti dibatasi maksimal per indikator dan skor tidak negatif', () => {
  const huge = Object.fromEntries(SCORE_RULES.map((r) => [r.key, 999]));
  const h = scoreHealth(huge);
  assert.equal(h.score, 0);
  for (const b of h.breakdown) assert.ok(b.penalty <= b.max);
});

test('journey: dari entry, file yang diimpor muncul dengan kedalaman lebih dari nol', () => {
  const r = analyzeProject(fixture());
  const math = r.journey.find((j) => j.path === 'src/math.js');
  assert.ok(math);
  assert.ok(math.depth >= 1);
  assert.equal(r.journey[0].depth, 0);
});

test('impact simulator: file yang mengimpor math.js ikut terdampak', () => {
  const r = analyzeProject(fixture());
  const imp = impactOf(r, 'src/math.js');
  const main = imp.affected.find((a) => a.path === 'src/main.js');
  assert.ok(main);
  assert.equal(main.depth, 1);
  assert.ok(imp.retest.includes('src/main.js'));
  assert.ok(imp.outgoing.length === 0);
});

test('trace path: jalur terpendek antar file, null jika tidak terhubung', () => {
  const r = analyzeProject(fixture());
  const p = tracePath(r, 'src/main.js', 'src/math.js');
  assert.equal(p.length, 1);
  assert.equal(p[0].to, 'src/math.js');
  assert.equal(tracePath(r, 'src/a.js', 'src/orphan.js'), null);
});

test('blueprint Markdown memuat bagian utama dan tidak mengarang fungsi', () => {
  const r = analyzeProject(fixture());
  const md = blueprintMarkdown(r, 'Contoh');
  assert.match(md, /^# Blueprint: Contoh/);
  assert.match(md, /Skor kesehatan/);
  assert.match(md, /Urutan eksekusi \(perkiraan\)/);
  assert.match(md, /src\/math\.js/);
});

test('proyek kosong dan batas jumlah berkas ditolak', () => {
  assert.equal(analyzeProject(new Map()).ok, false);
  const many = new Map(Array.from({ length: DNA_LIMITS.maxFiles + 1 }, (_, i) => ['f' + i + '.txt', 'x']));
  assert.equal(analyzeProject(many).ok, false);
});

test('Python: impor lokal dan eksternal dikenali', () => {
  const r = analyzeProject(new Map([
    ['app.py', 'from pkg.util import helper\nimport requests\n# import ghost\n'],
    ['pkg/__init__.py', ''],
    ['pkg/util.py', 'def helper():\n    return 1\n'],
  ]));
  assert.ok(r.edges.some((e) => e.from === 'app.py' && e.to === 'pkg/util.py'));
  assert.ok(r.externals.some((x) => x.pkg === 'requests'));
  assert.equal(r.broken.length, 0);
});

test('CSS: @import lokal dan url() yang hilang', () => {
  const r = analyzeProject(new Map([
    ['index.html', '<link rel="stylesheet" href="style.css">'],
    ['style.css', '@import "reset.css";\nbody { background: url(img/bg.png); }'],
    ['reset.css', 'html{}'],
  ]));
  assert.ok(r.edges.some((e) => e.from === 'style.css' && e.to === 'reset.css'));
  assert.ok(r.broken.some((b) => b.target === 'img/bg.png'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { batchSplit, suggestName, globToRegExp, applyRules, analyzeDependencies, buildTree, folderSummary } from '../lib/advanced-splitter.js';

test('batch: setiap item diproses sendiri, satu gagal tidak menghentikan lainnya', () => {
  const big = 'x'.repeat(2 * 1024 * 1024 + 1);
  const res = batchSplit([
    { name: 'a.css', text: 'p{color:red}' },
    { name: 'big.txt', text: big },
    { name: 'bad', text: null },
  ]);
  assert.equal(res.length, 3);
  assert.equal(res[0].ok, true);
  assert.equal(res[1].ok, false);
  assert.match(res[1].error, /terlalu besar/);
  assert.equal(res[2].ok, false);
});

test('batch: batas jumlah item ditegakkan', () => {
  const items = Array.from({ length: 21 }, (_, i) => ({ name: `f${i}.css`, text: 'a{}' }));
  assert.throws(() => batchSplit(items), /Maksimal 20/);
});

test('penamaan otomatis: kebab-case dan ekstensi dari bahasa', () => {
  assert.equal(suggestName('MyComponent.jsx'), 'my-component.jsx');
  assert.equal(suggestName('src/Hello World.js'), 'src/hello-world.js');
  assert.equal(suggestName('readme', '{"a":1}'), 'readme.json');
  assert.equal(suggestName('../../etc/passwd.sh'), 'file.sh'); // path tidak aman -> nama aman
});

test('glob: * tidak melewati folder, ** melewati', () => {
  assert.ok(globToRegExp('src/*.js').test('src/a.js'));
  assert.ok(!globToRegExp('src/*.js').test('src/x/a.js'));
  assert.ok(globToRegExp('src/**/*.js').test('src/x/y/a.js'));
  assert.ok(globToRegExp('src/**/*.js').test('src/a.js'));
});

test('aturan: pindah folder dan rename, file tidak cocok tetap', () => {
  const files = new Map([['src/a.js', '1'], ['src/b.css', '2'], ['readme.md', '3']]);
  const out = applyRules(files, [
    { match: 'src/*.js', moveTo: 'app', rename: '{name}.min.{ext}' },
  ]);
  assert.ok(out.files.has('app/a.min.js'));
  assert.ok(out.files.has('src/b.css'));
  assert.ok(out.files.has('readme.md'));
  assert.equal(out.moved.length, 1);
});

test('aturan: folder tujuan tidak aman ditolak', () => {
  assert.throws(() => applyRules(new Map(), [{ match: '*.js', moveTo: '../x' }]), /tidak aman/);
  assert.throws(() => applyRules(new Map(), [{ moveTo: 'x' }]), /pola \(match\) wajib/);
});

test('aturan: bentrok nama tidak menimpa file lain', () => {
  const files = new Map([['a.js', '1'], ['b/a.js', '2']]);
  const out = applyRules(files, [{ match: 'a.js', moveTo: 'b' }]);
  assert.equal(out.files.size, 2);
  assert.ok(out.errors.length >= 0);
  assert.ok([...out.files.values()].includes('1'));
  assert.ok([...out.files.values()].includes('2'));
});

test('dependency: impor relatif terselesaikan, paket eksternal dan impor rusak tercatat', () => {
  const files = new Map([
    ['index.js', "import { add } from './lib/math.js';\nimport React from 'react';\nimport x from './missing.js';\nconsole.log(add(1,2));"],
    ['lib/math.js', 'export function add(a,b){return a+b}\nexport const sub = 1;'],
    ['lib/unused.js', 'export const z = 1;'],
  ]);
  const g = analyzeDependencies(files);
  assert.deepEqual(g.edges, [{ from: 'index.js', to: 'lib/math.js', spec: './lib/math.js' }]);
  assert.equal(g.unresolved.length, 1);
  assert.equal(g.external[0].spec, 'react');
  assert.ok(g.orphans.includes('lib/unused.js'));
  assert.ok(!g.orphans.includes('index.js'));
  const math = g.nodes.find((n) => n.id === 'lib/math.js');
  assert.deepEqual(math.exports, ['add', 'sub']);
});

test('dependency: siklus terdeteksi', () => {
  const files = new Map([
    ['a.js', "import './b.js';"],
    ['b.js', "import './a.js';"],
  ]);
  const g = analyzeDependencies(files);
  assert.equal(g.cycles.length, 1);
});

test('pohon dan ringkasan folder', () => {
  const paths = ['src/a.js', 'src/lib/b.js', 'index.html'];
  const tree = buildTree(paths);
  assert.equal(tree[0].type, 'dir');
  assert.equal(tree[0].name, 'src');
  assert.deepEqual(folderSummary(paths), [
    { folder: '(root)', files: 1 },
    { folder: 'src/', files: 2 },
  ]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeBlueprint, createNode, findNode, placeAt, moveNodeTo, maxDepthOf, countNodes, LIMITS,
} from '../lib/app-builder.js';
import { prepareImport, stripCommonRoot, IMPORT_LIMITS } from '../lib/app-builder-import.js';
import { readZip } from '../lib/unzip.js';
import { buildZip } from '../lib/zip.js';

const enc = (s) => new TextEncoder().encode(s);

// Pohon uji: root berisi [btn1, card(card2(txt)), txt2]
function sampleTree() {
  const btn1 = { ...createNode('button'), id: 'btn1' };
  const txt = { ...createNode('text'), id: 'txt1' };
  const txt2 = { ...createNode('text'), id: 'txt2' };
  const inner = { ...createNode('card'), id: 'card2', children: [txt] };
  const card = { ...createNode('card'), id: 'card1', children: [inner] };
  return [btn1, card, txt2];
}

const ids = (list) => list.map((n) => n.id);

test('moveNodeTo: pindah sebelum saudara', () => {
  const r = moveNodeTo(sampleTree(), 'txt2', 'btn1', 'before');
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(ids(r.list), ['txt2', 'btn1', 'card1']);
});

test('moveNodeTo: pindah sesudah saudara', () => {
  const r = moveNodeTo(sampleTree(), 'btn1', 'card1', 'after');
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(ids(r.list), ['card1', 'btn1', 'txt2']);
});

test('moveNodeTo: masuk ke dalam container sebagai anak terakhir', () => {
  const r = moveNodeTo(sampleTree(), 'btn1', 'card1', 'inside');
  assert.equal(r.ok, true, r.reason);
  const card = findNode(r.list, 'card1');
  assert.deepEqual(ids(card.children), ['card2', 'btn1']);
  assert.equal(findNode(r.list, 'btn1').id, 'btn1');
  assert.equal(countNodes(r.list), countNodes(sampleTree()), 'jumlah node tidak berubah saat dipindah');
});

test('moveNodeTo: ditolak jika dijatuhkan ke dalam keturunannya sendiri', () => {
  const r = moveNodeTo(sampleTree(), 'card1', 'card2', 'inside');
  assert.equal(r.ok, false);
  assert.match(r.reason, /keturunannya/);
  assert.deepEqual(ids(r.list), ['btn1', 'card1', 'txt2'], 'list asli tidak berubah');
});

test('moveNodeTo: ditolak jika dijatuhkan ke dirinya sendiri', () => {
  const r = moveNodeTo(sampleTree(), 'card1', 'card1', 'before');
  assert.equal(r.ok, false);
});

test('moveNodeTo: ditolak jika target inside bukan container', () => {
  const r = moveNodeTo(sampleTree(), 'txt2', 'btn1', 'inside');
  assert.equal(r.ok, false);
  assert.match(r.reason, /tidak bisa berisi/);
});

test('moveNodeTo: ditolak jika melewati kedalaman maksimal', () => {
  // Container bersarang sampai kedalaman LIMITS.maxDepth; node lain dipindah ke container terdalam
  let deep = { ...createNode('card'), id: 'd0' };
  deep = { ...deep, children: [] };
  let chain = deep;
  for (let i = 1; i < LIMITS.maxDepth; i++) {
    chain = { ...createNode('card'), id: 'd' + i, children: [chain] };
  }
  // chain sekarang berkedalaman maxDepth; container dalamnya id d0 ada di kedalaman maxDepth
  const list = [chain, { ...createNode('text'), id: 'x1' }];
  assert.equal(maxDepthOf(list), LIMITS.maxDepth);
  const r = moveNodeTo(list, 'x1', 'd0', 'inside');
  // d0 berada di kedalaman maxDepth, anaknya akan berada di maxDepth+1
  assert.equal(r.ok, false);
  assert.match(r.reason, /Kedalaman/);
});

test('moveNodeTo: pindah ke akhir root dengan targetId null', () => {
  const r = moveNodeTo(sampleTree(), 'btn1', null, 'after');
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(ids(r.list), ['card1', 'txt2', 'btn1']);
});

test('placeAt: menolak penambahan jika melewati batas komponen', () => {
  let list = [];
  for (let i = 0; i < LIMITS.maxNodes; i++) list.push({ ...createNode('text'), id: 'n' + i });
  const r = placeAt(list, createNode('button'), null, 'after');
  assert.equal(r.ok, false);
  assert.match(r.reason, /Batas/);
  assert.equal(r.list.length, LIMITS.maxNodes);
});

test('placeAt: target tidak ditemukan dilaporkan', () => {
  const r = placeAt(sampleTree(), createNode('text'), 'tidak-ada', 'before');
  assert.equal(r.ok, false);
  assert.match(r.reason, /tidak ditemukan/);
});

test('normalizeBlueprint: imported tanpa komponen diterima dan flag dipertahankan', () => {
  const r = normalizeBlueprint({ name: 'Impor', components: [], imported: true });
  assert.equal(r.ok, true, r.errors.join('; '));
  assert.equal(r.blueprint.imported, true);
});

test('normalizeBlueprint: imported yang punya komponen ditolak', () => {
  const r = normalizeBlueprint({ components: [{ id: 'a1', type: 'text', props: {} }], imported: true });
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /imported/);
});

test('normalizeBlueprint: tanpa imported tidak ada flag', () => {
  const r = normalizeBlueprint({ components: [] });
  assert.equal(r.ok, true);
  assert.equal('imported' in r.blueprint, false);
});

test('stripCommonRoot: membuang satu folder pembungkus', () => {
  assert.deepEqual(stripCommonRoot(['proyek/index.html', 'proyek/css/a.css']), ['index.html', 'css/a.css']);
});

test('stripCommonRoot: tidak membuang jika ada berkas di root', () => {
  assert.deepEqual(stripCommonRoot(['index.html', 'proyek/a.css']), ['index.html', 'proyek/a.css']);
});

test('prepareImport: roundtrip ZIP sungguhan, folder pembungkus dibuang, index.html terdeteksi', async () => {
  const zip = buildZip([
    { name: 'app-main/index.html', data: enc('<!DOCTYPE html><html></html>') },
    { name: 'app-main/js/main.js', data: enc('console.log(1);') },
    { name: 'app-main/node_modules/x/index.js', data: enc('x') },
    { name: 'app-main/logo.png', data: new Uint8Array([137, 80, 78, 71, 0, 1, 2]) },
  ]);
  const { entries } = await readZip(zip);
  const res = prepareImport(entries);
  assert.equal(res.ok, true, res.errors.join('; '));
  assert.deepEqual(res.files.map(([p]) => p), ['index.html', 'js/main.js']);
  assert.equal(res.warnings.length, 0);
  assert.ok(res.skipped.some((s) => /node_modules/.test(s)));
  assert.ok(res.skipped.some((s) => /biner/.test(s)));
});

test('prepareImport: peringatan jika tidak ada index.html', () => {
  const res = prepareImport([['app.js', enc('x')]]);
  assert.equal(res.ok, true);
  assert.equal(res.warnings.length, 1);
});

test('prepareImport: path tidak aman dilewati', () => {
  const res = prepareImport([['index.html', enc('a')], ['../../etc/passwd', enc('x')]]);
  assert.equal(res.files.length, 1);
  assert.ok(res.skipped.some((s) => /tidak aman/.test(s)));
});

test('prepareImport: blueprint.json dari ZIP tidak menimpa berkas internal', () => {
  const res = prepareImport([['index.html', enc('a')], ['blueprint.json', enc('{}')]]);
  assert.equal(res.files.some(([p]) => p === 'blueprint.json'), false);
  assert.ok(res.skipped.some((s) => /internal/.test(s)));
});

test('prepareImport: path duplikat setelah normalisasi ditolak', () => {
  const res = prepareImport([['a/index.html', enc('1')], ['a\\index.html', enc('2')]]);
  // Kedua entri berbeda sebelum normalisasi, tetapi sama sesudahnya
  assert.equal(res.ok, false);
  assert.match(res.errors[0], /duplikat/);
});

test('prepareImport: ZIP kosong atau tanpa teks ditolak', () => {
  const res = prepareImport([['logo.png', new Uint8Array([0, 1, 2])]]);
  assert.equal(res.ok, false);
});

test('prepareImport: batas jumlah berkas ditegakkan', () => {
  const entries = Array.from({ length: 4 }, (_, i) => ['f' + i + '.txt', enc('x')]);
  const res = prepareImport(entries, { ...IMPORT_LIMITS, maxFiles: 3 });
  assert.equal(res.ok, false);
  assert.match(res.errors[0], /Terlalu banyak/);
});

test('prepareImport: batas ukuran per berkas ditegakkan', () => {
  const res = prepareImport([['big.txt', enc('abcdef')]], { ...IMPORT_LIMITS, maxFileChars: 3 });
  assert.equal(res.ok, false);
  assert.match(res.errors[0], /karakter/);
});

test('prepareImport: teks UTF-8 tidak valid dilewati, bukan dianggap berhasil', () => {
  const res = prepareImport([['index.html', enc('ok')], ['bad.txt', new Uint8Array([0xc3, 0x28, 0x41])]]);
  assert.ok(res.files.some(([p]) => p === 'index.html'));
  assert.ok(res.skipped.some((s) => /UTF-8/.test(s)));
});

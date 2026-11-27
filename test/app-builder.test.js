import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeBlueprint, generateFiles, buildReport, templateBlueprint, TEMPLATES, LIMITS,
  createNode, findNode, updateProps, removeNode, insertNode, moveNode, cloneWithNewIds, countNodes,
} from '../lib/app-builder.js';

const ok = (bp) => {
  const r = normalizeBlueprint(bp);
  assert.equal(r.ok, true, r.errors.join('; '));
  return r.blueprint;
};

test('semua templat lolos validasi dan menghasilkan HTML serta CSS', () => {
  for (const key of Object.keys(TEMPLATES)) {
    const bp = ok(templateBlueprint(key));
    const files = generateFiles(bp);
    assert.ok(files.get('index.html').includes('<!DOCTYPE html>'), key);
    assert.ok(files.get('styles.css').includes(':root{--accent:'), key);
  }
});

test('tipe komponen tidak dikenal ditolak', () => {
  const r = normalizeBlueprint({ components: [{ id: 'a1', type: 'script', props: {} }] });
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /tidak dikenal/);
});

test('id harus huruf kecil dan angka, tidak boleh duplikat', () => {
  assert.equal(normalizeBlueprint({ components: [{ id: 'A B', type: 'text', props: {} }] }).ok, false);
  const dup = normalizeBlueprint({ components: [
    { id: 'x1', type: 'text', props: {} }, { id: 'x1', type: 'text', props: {} },
  ] });
  assert.equal(dup.ok, false);
  assert.match(dup.errors.join(' '), /lebih dari sekali/);
});

test('warna harus format #rrggbb, angka dibatasi rentangnya', () => {
  assert.equal(normalizeBlueprint({ components: [{ id: 'a1', type: 'text', props: { color: 'red' } }] }).ok, false);
  assert.equal(normalizeBlueprint({ components: [{ id: 'a1', type: 'text', props: { size: 999 } }] }).ok, false);
  assert.equal(normalizeBlueprint({ components: [{ id: 'a1', type: 'text', props: { color: '#22c55e' } }] }).ok, true);
});

test('gambar hanya boleh https, dan properti yang tidak dipakai tipe itu ditolak', () => {
  assert.equal(normalizeBlueprint({ components: [{ id: 'a1', type: 'image', props: { src: 'http://x.com/a.png' } }] }).ok, false);
  assert.equal(normalizeBlueprint({ components: [{ id: 'a1', type: 'image', props: { src: 'javascript:alert(1)' } }] }).ok, false);
  assert.equal(normalizeBlueprint({ components: [{ id: 'a1', type: 'text', props: { src: 'https://x.com/a.png' } }] }).ok, false);
});

test('children hanya boleh pada container dan kedalaman dibatasi', () => {
  const leafWithKids = normalizeBlueprint({ components: [{ id: 'a1', type: 'text', props: {}, children: [{ id: 'b1', type: 'text', props: {} }] }] });
  assert.equal(leafWithKids.ok, false);

  let deep = { id: 'd0', type: 'card', props: {}, children: [] };
  let cur = deep;
  for (let i = 1; i <= 6; i++) {
    const next = { id: 'd' + i, type: 'card', props: {}, children: [] };
    cur.children.push(next);
    cur = next;
  }
  assert.equal(normalizeBlueprint({ components: [deep] }).ok, false);
});

test('jumlah komponen dibatasi', () => {
  const many = Array.from({ length: LIMITS.maxNodes + 1 }, (_, i) => ({ id: 'n' + i.toString(36), type: 'text', props: {} }));
  assert.equal(normalizeBlueprint({ components: many }).ok, false);
});

test('teks dan atribut di-escape sehingga tidak bisa menyisipkan markup', () => {
  const bp = ok({ name: '<img src=x onerror=alert(1)>', components: [
    { id: 't1', type: 'text', props: { text: '<script>alert(1)</script>' } },
    { id: 'i1', type: 'input', props: { placeholder: '"><script>x</script>' } },
  ] });
  const html = generateFiles(bp).get('index.html');
  assert.ok(!html.includes('<script>alert'), 'teks tidak boleh lolos');
  assert.ok(!html.includes('<img src=x'), 'judul tidak boleh lolos');
  assert.ok(!html.includes('"><script>'), 'atribut tidak boleh lolos');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('hasil generate dan laporan validasi konsisten: tanpa ERROR', () => {
  const bp = ok(templateBlueprint('landing'));
  const report = buildReport(generateFiles(bp));
  assert.equal(report.ok, true);
  assert.equal(report.counts.ERROR, 0);
  assert.ok(report.checks.some((c) => c.lvl === 'UNSUPPORTED'));
});

test('operasi pohon: tambah, ubah properti, pindah, hapus, dan duplikat dengan id baru', () => {
  let list = ok(templateBlueprint('blank')).components;
  const card = createNode('card');
  list = insertNode(list, null, card);
  const txt = createNode('text');
  list = insertNode(list, card.id, txt);
  assert.equal(findNode(list, txt.id) !== null, true);
  assert.equal(countNodes(list), 3);

  list = updateProps(list, txt.id, 'text', 'Halo');
  assert.equal(findNode(list, txt.id).props.text, 'Halo');
  list = updateProps(list, txt.id, 'text', undefined);
  assert.equal('text' in findNode(list, txt.id).props, false);

  const before = list.map((n) => n.id);
  list = moveNode(list, card.id, -1);
  assert.notDeepEqual(list.map((n) => n.id), before);

  const copy = cloneWithNewIds(findNode(list, card.id));
  assert.notEqual(copy.id, card.id);
  assert.notEqual(copy.children[0].id, txt.id);

  list = removeNode(list, txt.id);
  assert.equal(findNode(list, txt.id), null);
});

test('blueprint hasil klien dengan id baru tetap lolos validasi server', () => {
  let list = ok(templateBlueprint('login')).components;
  const copy = cloneWithNewIds(list[0]);
  const r = normalizeBlueprint({ components: [...list, copy] });
  assert.equal(r.ok, true, r.errors.join('; '));
});

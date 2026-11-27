import test from 'node:test';
import assert from 'node:assert/strict';
import { diffLines, searchFiles, DIFF_LIMIT } from '../lib/dev-tools.js';

test('diff: menandai baris tambah dan hapus dengan benar', () => {
  const { ops, stats } = diffLines('a\nb\nc', 'a\nX\nc\nd');
  assert.deepEqual(ops.map((o) => o.type), ['eq', 'del', 'add', 'eq', 'add']);
  assert.deepEqual(stats, { added: 2, removed: 1, same: 2 });
});

test('diff: teks identik tidak punya perubahan', () => {
  const { stats } = diffLines('x\ny', 'x\ny');
  assert.deepEqual(stats, { added: 0, removed: 0, same: 2 });
});

test('diff: menolak input di atas batas baris', () => {
  const big = Array(DIFF_LIMIT + 1).fill('x').join('\n');
  assert.throws(() => diffLines(big, 'x'), /dibatasi/);
});

test('search: literal, tanpa peka huruf besar, lintas file', () => {
  const r = searchFiles([['a.js', 'const Foo = 1;\nfoo()'], ['b.html', '<p>FOO</p>']], 'foo');
  assert.equal(r.matches.length, 3);
  assert.deepEqual(r.matches[0], { path: 'a.js', line: 1, column: 7, text: 'const Foo = 1;' });
});

test('search: karakter regex dianggap literal kecuali mode regex', () => {
  const pairs = [['a.txt', 'f(x)\nfx']];
  assert.equal(searchFiles(pairs, 'f.x').matches.length, 0); // literal: tidak ada "f.x"
  assert.equal(searchFiles(pairs, 'f.x', { regex: true }).matches.length, 1); // regex: "f(x" cocok
  assert.equal(searchFiles(pairs, 'f(x)').matches.length, 1); // literal: cocok baris pertama
});

test('search: pola regex rusak dan hasil terpotong', () => {
  assert.match(searchFiles([], '(', { regex: true }).error, /tidak valid/);
  const r = searchFiles([['a', 'x\nx\nx']], 'x', { maxResults: 2 });
  assert.equal(r.matches.length, 2);
  assert.equal(r.truncated, true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { readZip, ZIP_LIMITS } from '../lib/unzip.js';
import { buildZip, crc32 } from '../lib/zip.js';

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Build a ZIP with deflated entries (method 8) so the inflate path is exercised. */
function buildDeflatedZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, text } of entries) {
    const nb = enc.encode(name);
    const raw = enc.encode(text);
    const comp = new Uint8Array(zlib.deflateRawSync(raw));
    const crc = crc32(raw);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 8, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, comp.length, true);
    lh.setUint32(22, raw.length, true);
    lh.setUint16(26, nb.length, true);
    locals.push(new Uint8Array(lh.buffer), nb, comp);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 8, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, comp.length, true);
    ch.setUint32(24, raw.length, true);
    ch.setUint16(28, nb.length, true);
    ch.setUint32(42, offset, true);
    centrals.push(new Uint8Array(ch.buffer), nb);
    offset += 30 + nb.length + comp.length;
  }
  const cdSize = centrals.reduce((a, b) => a + b.length, 0);
  const eo = new DataView(new ArrayBuffer(22));
  eo.setUint32(0, 0x06054b50, true);
  eo.setUint16(8, entries.length, true);
  eo.setUint16(10, entries.length, true);
  eo.setUint32(12, cdSize, true);
  eo.setUint32(16, offset, true);
  const all = [...locals, ...centrals, new Uint8Array(eo.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

const stored = (files) =>
  buildZip(files.map(([name, text]) => ({ name, data: enc.encode(text) })));

test('stored entries are read back exactly', async () => {
  const { entries, rootStripped } = await readZip(stored([['a.txt', 'hello'], ['src/b.js', 'x=1']]));
  assert.equal(rootStripped, null);
  assert.equal(dec.decode(entries.get('a.txt')), 'hello');
  assert.equal(dec.decode(entries.get('src/b.js')), 'x=1');
});

test('deflated entries are inflated and CRC-checked', async () => {
  const z = buildDeflatedZip([{ name: 'index.html', text: '<p>hi</p>'.repeat(50) }]);
  const { entries } = await readZip(z);
  assert.equal(dec.decode(entries.get('index.html')), '<p>hi</p>'.repeat(50));
});

test('single top-level folder (GitHub archive) is stripped', async () => {
  const z = buildDeflatedZip([
    { name: 'repo-main/index.html', text: '<html></html>' },
    { name: 'repo-main/css/app.css', text: 'p{}' },
  ]);
  const { entries, rootStripped } = await readZip(z);
  assert.equal(rootStripped, 'repo-main');
  assert.ok(entries.has('index.html'));
  assert.ok(entries.has('css/app.css'));
});

test('folders with several top-level entries are not stripped', async () => {
  const { entries, rootStripped } = await readZip(stored([['a/x.js', '1'], ['b/y.js', '2']]));
  assert.equal(rootStripped, null);
  assert.ok(entries.has('a/x.js') && entries.has('b/y.js'));
});

test('path traversal inside the archive is rejected', async () => {
  await assert.rejects(readZip(stored([['../evil.txt', 'x']])), /Path tidak aman/);
  await assert.rejects(readZip(stored([['/abs.txt', 'x']])), /Path tidak aman/);
});

test('duplicate paths are rejected', async () => {
  await assert.rejects(readZip(stored([['a.txt', '1'], ['a.txt', '2']])), /duplikat/);
});

test('entry count limit is enforced', async () => {
  const z = stored([['a.txt', '1'], ['b.txt', '2'], ['c.txt', '3']]);
  await assert.rejects(readZip(z, { ...ZIP_LIMITS, maxEntries: 2 }), /Jumlah berkas/);
});

test('total extracted size limit is enforced', async () => {
  const z = stored([['a.txt', 'x'.repeat(100)], ['b.txt', 'y'.repeat(100)]]);
  await assert.rejects(readZip(z, { ...ZIP_LIMITS, maxExtractedBytes: 150 }), /ukuran hasil ekstraksi/);
});

test('zip bomb (huge compression ratio) is rejected', async () => {
  const z = buildDeflatedZip([{ name: 'bomb.txt', text: '0'.repeat(1024 * 1024) }]);
  await assert.rejects(readZip(z), /ZIP bomb/);
});

test('corrupted content fails the CRC check', async () => {
  const z = stored([['a.txt', 'hello world']]);
  // Flip one byte of the stored payload (local header is 30 + 5 name bytes).
  z[30 + 5 + 2] ^= 0xff;
  await assert.rejects(readZip(z), /CRC/);
});

test('non-ZIP input is rejected', async () => {
  await assert.rejects(readZip(enc.encode('this is not a zip file at all')), /tidak valid/);
});

test('unsupported compression method is rejected', async () => {
  const z = stored([['a.txt', 'hello']]);
  // Central directory header starts after local (30+5+5) bytes; method field is at +10.
  const cd = 30 + 5 + 5;
  new DataView(z.buffer).setUint16(cd + 10, 12, true);
  await assert.rejects(readZip(z), /tidak didukung/);
});

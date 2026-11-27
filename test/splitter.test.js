import test from 'node:test';
import assert from 'node:assert/strict';
import { splitProject, checkIntegrity, buildPreview, detectLanguage, safePath } from '../lib/splitter.js';
import { buildZip } from '../lib/zip.js';

const HTML = '<!DOCTYPE html><html><head><style>p{color:red}</style></head>'
  + '<body><p>hi</p><script>console.log(1)</script></body></html>';

test('HTML split: styles and scripts extracted, integrity holds', () => {
  const origMap = new Map([['index.html', HTML]]);
  const sp = splitProject(origMap);
  assert.equal(sp.mode, 'html-assets');
  assert.ok(sp.files.has('styles.css'));
  assert.ok(sp.files.has('script.js'));
  assert.ok(checkIntegrity(origMap, sp.files, sp.mode).ok);
});

test('marker split: reconstructs original exactly', () => {
  const text = '// FILE: src/a.js\nconst a = 1;\n# FILE: b.py\nprint(2)\n';
  const origMap = new Map([['source.txt', text]]);
  const sp = splitProject(origMap);
  assert.equal(sp.mode, 'markers');
  assert.equal(sp.files.size, 2);
  assert.ok(checkIntegrity(origMap, sp.files, sp.mode).ok);
});

test('preview inlines local css and js', () => {
  const sp = splitProject(new Map([['index.html', HTML]]));
  const preview = buildPreview(sp.files);
  assert.ok(preview.includes('p{color:red}'));
  assert.ok(preview.includes('console.log(1)'));
  assert.ok(!preview.includes('href="styles.css"'));
});

test('path traversal is rejected', () => {
  assert.equal(safePath('../etc/passwd'), null);
  assert.equal(safePath('/abs/path.js'), null);
  assert.equal(safePath('src/app.js'), 'src/app.js');
});

test('language detection by extension', () => {
  assert.equal(detectLanguage('x.ts', ''), 'TypeScript');
  assert.equal(detectLanguage('Dockerfile', ''), 'Dockerfile');
});

test('zip has local header and end-of-central-directory signatures', () => {
  const z = buildZip([{ name: 'a.txt', data: new TextEncoder().encode('hello') }]);
  assert.equal(z[0], 0x50);
  assert.equal(z[1], 0x4b);
  const eocd = z.length - 22;
  assert.equal(z[eocd], 0x50);
  assert.equal(z[eocd + 1], 0x4b);
  assert.equal(z[eocd + 2], 0x05);
  assert.equal(z[eocd + 3], 0x06);
});

test('deteksi isi untuk kode tanpa nama file', () => {
  const tsx = 'import { Badge } from "@/components/ui/badge";\nexport default function A() {\n  type P = { x: ReactNode };\n  return (\n    <Card>\n      <CardTitle>Hai</CardTitle>\n    </Card>\n  );\n}\n';
  assert.equal(detectLanguage('', tsx), 'TSX');
  assert.equal(detectLanguage('', 'const a = 1;\nconsole.log(a);'), 'JavaScript');
  assert.equal(detectLanguage('', 'def hitung(x):\n    return x * 2\n'), 'Python');
  assert.equal(detectLanguage('', '{"nama": "ucs", "v": 2}'), 'JSON');
  assert.equal(detectLanguage('', '.a { color: red; }\n.b { margin: 0; }'), 'CSS');
  assert.equal(detectLanguage('', 'Halo dunia biasa'), 'Plain text');
});

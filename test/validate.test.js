import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAssetRefs, buildPreview } from '../lib/splitter.js';

const lvls = (files) => checkAssetRefs(new Map(files)).map((x) => x.lvl);
const msgs = (files) => checkAssetRefs(new Map(files)).map((x) => x.m);

test('CSS url() to an existing file passes', () => {
  assert.deepEqual(lvls([
    ['css/app.css', 'body{background:url(../img/bg.png)}'],
    ['img/bg.png', 'binary-placeholder'],
  ]), []);
});

test('CSS url() to a missing file warns', () => {
  const r = msgs([['css/app.css', 'body{background:url("../img/bg.png")}']]);
  assert.equal(r.length, 1);
  assert.match(r[0], /Aset lokal hilang di css\/app\.css: \.\.\/img\/bg\.png/);
});

test('CSS @import to a missing file warns', () => {
  assert.deepEqual(lvls([['a.css', '@import "reset.css";']]), ['WARNING']);
});

test('remote, data:, absolute and fragment URLs are ignored', () => {
  assert.deepEqual(lvls([
    ['a.css', 'a{background:url(https://x.test/a.png)} b{background:url(data:image/png;base64,AAA)} c{background:url(/abs.png)} d{background:url(#s)}'],
    ['b.js', "import x from 'https://cdn.test/x.js';"],
  ]), []);
});

test('JS relative import of a missing module warns', () => {
  assert.deepEqual(lvls([
    ['src/main.js', "import { run } from './util.js';"],
  ]), ['WARNING']);
});

test('JS extensionless import resolves to .js or index.js', () => {
  assert.deepEqual(lvls([
    ['src/main.js', "import a from './util'; import b from '../lib';"],
    ['src/util.js', ''],
    ['lib/index.js', ''],
  ]), []);
});

test('dynamic import() is checked', () => {
  assert.deepEqual(lvls([
    ['main.js', "const m = import('./missing.js');"],
  ]), ['WARNING']);
});

test('JS import escaping the project is an error', () => {
  assert.deepEqual(lvls([
    ['main.js', "import x from '../../secret.js';"],
  ]), ['ERROR']);
});

test('CSS and JS checks do not touch HTML files', () => {
  assert.deepEqual(lvls([
    ['index.html', '<img src="missing.png"><script>import("./x.js")</script>'],
  ]), []);
});

test('preview escapes </style> inside inlined CSS', () => {
  const files = new Map([
    ['index.html', '<html><head><link rel="stylesheet" href="s.css"></head><body></body></html>'],
    ['s.css', 'p{content:"</style><script>alert(1)</script>"}'],
  ]);
  const html = buildPreview(files);
  assert.ok(!html.includes('"</style><script>'), 'raw </style> must not survive');
  assert.ok(html.includes('<\\/style'), 'escaped form expected');
});

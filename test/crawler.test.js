import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRobots, isAllowed, extractPage, crawl, parseSitemap, normalizeUrl, toCsv } from '../lib/crawler.js';
import { isPrivateIp, assertPublicUrl } from '../lib/safe-url.js';

test('robots: grup * dipakai, Disallow dan Allow terpanjang menang', () => {
  const r = parseRobots('User-agent: *\nDisallow: /admin\nAllow: /admin/public\nCrawl-delay: 3\n');
  assert.equal(isAllowed(r, '/'), true);
  assert.equal(isAllowed(r, '/admin/x'), false);
  assert.equal(isAllowed(r, '/admin/public/a'), true);
  assert.equal(r.crawlDelay, 3);
});

test('robots: Disallow kosong tidak melarang apa pun, teks kosong = bebas', () => {
  assert.equal(isAllowed(parseRobots('User-agent: *\nDisallow:'), '/a'), true);
  assert.equal(isAllowed(parseRobots(''), '/a'), true);
});

test('normalizeUrl: buang fragmen, tolak selain http(s)', () => {
  assert.equal(normalizeUrl('https://a.com/x#y'), 'https://a.com/x');
  assert.equal(normalizeUrl('/p', 'https://a.com/'), 'https://a.com/p');
  assert.equal(normalizeUrl('javascript:alert(1)'), null);
  assert.equal(normalizeUrl('ftp://a.com'), null);
});

test('extractPage: judul, deskripsi, tautan, gambar tanpa alt, abaikan script dan komentar', () => {
  const html = `<html><head><title> Halo &amp; Dunia </title>
    <meta name="description" content="Deskripsi">
    <link rel="canonical" href="/kanon"></head>
    <body><!-- <a href="/hantu">x</a> --><script>var s='<a href="/palsu">'</script>
    <h1>A</h1><a href="/b">b</a><a href="mailto:x@y.z">m</a><a href="#atas">t</a>
    <img src="/i.png" alt="ok"><img src="/j.png"></body></html>`;
  const p = extractPage(html, 'https://a.com/dir/x');
  assert.equal(p.title, 'Halo & Dunia');
  assert.equal(p.description, 'Deskripsi');
  assert.equal(p.canonical, 'https://a.com/kanon');
  assert.deepEqual(p.links, ['https://a.com/b']);
  assert.equal(p.images.length, 2);
  assert.equal(p.missingAlt, 1);
  assert.equal(p.h1Count, 1);
});

test('sitemap: ambil loc dan buang duplikat', () => {
  const x = '<urlset><url><loc>https://a.com/1</loc></url><url><loc>https://a.com/1</loc></url><url><loc>https://a.com/2?x=1&amp;y=2</loc></url></urlset>';
  assert.deepEqual(parseSitemap(x), ['https://a.com/1', 'https://a.com/2?x=1&y=2']);
});

// Situs fiktif untuk uji crawl: tanpa jaringan.
function fakeSite(pages, { robots = null } = {}) {
  const calls = [];
  return {
    calls,
    robotsFor: async () => robots,
    fetchPage: async (url) => {
      calls.push(url);
      const p = pages[url];
      if (!p) return { status: 404, contentType: 'text/html', body: '' };
      if (p === 'boom') throw new Error('koneksi gagal');
      return { status: 200, contentType: 'text/html', body: p };
    },
  };
}

const noSleep = async () => {};

test('crawl: menjelajah internal, mencatat tautan rusak dan eksternal', async () => {
  const site = fakeSite({
    'https://a.com/': '<a href="/a">a</a><a href="/gone">g</a><a href="https://other.com/">o</a>',
    'https://a.com/a': '<a href="/">home</a><a href="/boom">x</a>',
    'https://a.com/boom': 'boom',
  });
  const r = await crawl('https://a.com/', { ...site, sleep: noSleep });
  // /gone tidak ada di fakeSite (404), /boom gagal koneksi
  const broken = r.brokenLinks.map((b) => b.to).sort();
  assert.deepEqual(broken, ['https://a.com/boom', 'https://a.com/gone']);
  assert.deepEqual(r.externalLinks, ['https://other.com/']);
  assert.equal(r.stopped, 'selesai');
  assert.equal(r.pages.length, 4); // /, /a, /gone (404), /boom (gagal)
});

test('crawl: batas jumlah halaman dan kedalaman', async () => {
  const pages = {};
  for (let i = 0; i < 50; i++) pages[`https://a.com/p${i}`] = `<a href="/p${i + 1}">n</a>`;
  pages['https://a.com/'] = '<a href="/p0">s</a>';
  const site = fakeSite(pages);
  const r = await crawl('https://a.com/', { ...site, sleep: noSleep, maxPages: 5, maxDepth: 10 });
  assert.equal(r.pages.length, 5);
  assert.equal(r.stopped, 'batas jumlah halaman tercapai');

  const r2 = await crawl('https://a.com/', { ...site, sleep: noSleep, maxPages: 50, maxDepth: 1 });
  assert.ok(r2.pages.every((p) => p.depth <= 1));
  assert.ok(r2.skipped.some((s) => s.reason === 'melebihi kedalaman'));
});

test('crawl: robots.txt melarang path tidak dikunjungi', async () => {
  const site = fakeSite({
    'https://a.com/': '<a href="/rahasia">r</a><a href="/open">o</a>',
    'https://a.com/open': 'x',
    'https://a.com/rahasia': 'x',
  }, { robots: 'User-agent: *\nDisallow: /rahasia' });
  const r = await crawl('https://a.com/', { ...site, sleep: noSleep });
  assert.ok(!site.calls.includes('https://a.com/rahasia'));
  assert.ok(r.skipped.some((s) => s.url === 'https://a.com/rahasia' && s.reason.includes('robots')));
});

test('crawl: dapat dihentikan pengguna dan anggaran waktu', async () => {
  const site = fakeSite({ 'https://a.com/': '<a href="/x">x</a>', 'https://a.com/x': 'y' });
  const stop = await crawl('https://a.com/', { ...site, sleep: noSleep, shouldStop: () => true });
  assert.equal(stop.stopped, 'dihentikan pengguna');
  assert.equal(stop.pages.length, 0);

  let t = 0;
  const clock = () => (t += 5000);
  const budget = await crawl('https://a.com/', { ...site, sleep: noSleep, now: clock, timeBudgetMs: 3000 });
  assert.equal(budget.stopped, 'anggaran waktu habis');
});

test('crawl: jeda minimal antarpermintaan diterapkan', async () => {
  const site = fakeSite({ 'https://a.com/': '<a href="/x">x</a>', 'https://a.com/x': 'y' });
  const waits = [];
  await crawl('https://a.com/', { ...site, sleep: async (ms) => waits.push(ms) });
  assert.deepEqual(waits, [500]);
});

test('csv: escape koma, kutip, dan baris baru', () => {
  const csv = toCsv([{ a: 'x,y', b: 'say "hi"\nnext' }], ['a', 'b']);
  assert.equal(csv, 'a,b\n"x,y","say ""hi""\nnext"');
});

test('SSRF: alamat privat dan loopback ditolak', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.16.0.1', '169.254.169.254', '100.64.0.1', '::1', 'fc00::1', '::ffff:10.0.0.1']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  assert.equal(isPrivateIp('8.8.8.8'), false);
  assert.equal(isPrivateIp('2606:4700:4700::1111'), false);
  await assert.rejects(assertPublicUrl('http://localhost/x'), /lokal/);
  await assert.rejects(assertPublicUrl('http://169.254.169.254/latest/meta-data'), /privat/);
  await assert.rejects(assertPublicUrl('file:///etc/passwd'), /http dan https/);
  await assert.rejects(assertPublicUrl('https://user:pw@example.com/'), /kredensial/);
});

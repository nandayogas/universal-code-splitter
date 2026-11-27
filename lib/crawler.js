// Web Crawler Studio (PRO): logika murni. Tidak melakukan I/O sendiri.
// Pengambilan halaman disuplai dari luar (fetchPage), sehingga bisa diuji tanpa jaringan.

export const CRAWL_LIMITS = {
  maxPages: 30,
  maxDepth: 3,
  minDelayMs: 500,
  maxDelayMs: 2000,
  timeBudgetMs: 8000, // batas aman untuk fungsi serverless di paket gratis
  maxBytes: 1_000_000,
};

const AGENT = 'UCSBot';

export function normalizeUrl(raw, base) {
  let u;
  try {
    u = base ? new URL(raw, base) : new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  u.hash = '';
  if ((u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443')) u.port = '';
  if (!u.pathname) u.pathname = '/';
  return u.toString();
}

export function sameSite(a, b) {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

// Membaca robots.txt. Memilih grup untuk agen kita jika ada, jika tidak memakai grup "*".
// Aturan: pencocokan prefiks terpanjang menang, Allow menang jika sama panjang.
export function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === 'allow' || key === 'disallow') {
      if (val === '' && key === 'disallow') continue; // kosong = tidak melarang apa pun
      current.rules.push({ allow: key === 'allow', path: val });
    } else if (key === 'crawl-delay') {
      const n = Number(val);
      if (Number.isFinite(n) && n >= 0) current.crawlDelay = n;
    }
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== '*' && AGENT.toLowerCase().startsWith(a)));
  const star = groups.find((g) => g.agents.includes('*'));
  const g = mine || star || { rules: [], crawlDelay: null };
  return { rules: g.rules, crawlDelay: g.crawlDelay };
}

export function isAllowed(robots, pathWithQuery) {
  let best = null;
  for (const r of robots.rules) {
    if (!r.path) continue;
    if (!pathWithQuery.startsWith(r.path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

export function parseSitemap(xml) {
  const out = [];
  for (const m of String(xml || '').matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)) {
    const u = normalizeUrl(decodeEntities(m[1]));
    if (u) out.push(u);
  }
  return [...new Set(out)];
}

function decodeEntities(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function attr(tag, name) {
  const m = new RegExp('\\b' + name + '\\s*=\\s*(["\'])(.*?)\\1', 'i').exec(tag);
  return m ? decodeEntities(m[2]).trim() : null;
}

// Ekstraksi sederhana berbasis pola. Tidak mengurai HTML sepenuhnya.
export function extractPage(html, pageUrl) {
  const src = String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '');
  const titleM = /<title[^>]*>([\s\S]*?)<\/title\s*>/i.exec(src);
  const title = titleM ? decodeEntities(titleM[1].replace(/\s+/g, ' ').trim()).slice(0, 300) : '';

  let description = '';
  let canonical = null;
  for (const tag of src.match(/<meta\b[^>]*>/gi) || []) {
    if (/name\s*=\s*["']description["']/i.test(tag) && !description) description = (attr(tag, 'content') || '').slice(0, 500);
  }
  for (const tag of src.match(/<link\b[^>]*>/gi) || []) {
    if (/rel\s*=\s*["']?canonical/i.test(tag)) {
      canonical = normalizeUrl(attr(tag, 'href') || '', pageUrl);
      break;
    }
  }

  const links = [];
  for (const tag of src.match(/<a\b[^>]*>/gi) || []) {
    const href = attr(tag, 'href');
    if (!href || /^(javascript:|mailto:|tel:|#)/i.test(href)) continue;
    const abs = normalizeUrl(href, pageUrl);
    if (abs) links.push(abs);
  }

  const images = [];
  for (const tag of src.match(/<img\b[^>]*>/gi) || []) {
    const s = attr(tag, 'src');
    const abs = s ? normalizeUrl(s, pageUrl) : null;
    if (abs) images.push({ src: abs, alt: attr(tag, 'alt') ?? null });
  }

  const h1 = (src.match(/<h1\b/gi) || []).length;
  return {
    title,
    description,
    canonical,
    h1Count: h1,
    links: [...new Set(links)],
    images,
    missingAlt: images.filter((i) => !i.alt).length,
  };
}

/**
 * Menjelajah situs secara BFS dalam batas yang ketat.
 * fetchPage(url) -> { status, contentType, body } atau melempar error.
 * robotsFor(origin) -> teks robots.txt atau null.
 * Batas: jumlah halaman, kedalaman, anggaran waktu, dan jeda antarpermintaan.
 */
export async function crawl(startUrl, opts) {
  const {
    maxPages = CRAWL_LIMITS.maxPages,
    maxDepth = CRAWL_LIMITS.maxDepth,
    fetchPage,
    robotsFor,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    now = () => Date.now(),
    timeBudgetMs = CRAWL_LIMITS.timeBudgetMs,
    shouldStop = () => false,
  } = opts;

  const start = normalizeUrl(startUrl);
  if (!start) throw new Error('URL awal tidak valid.');
  const origin = new URL(start).origin;
  const t0 = now();

  const robotsText = await robotsFor(origin).catch(() => null);
  const robots = parseRobots(robotsText);
  const delay = Math.min(CRAWL_LIMITS.maxDelayMs, Math.max(CRAWL_LIMITS.minDelayMs, (robots.crawlDelay ?? 0) * 1000));

  const queue = [{ url: start, depth: 0, from: null }];
  const seen = new Set([start]);
  const pages = [];
  const statusOf = new Map();
  const external = new Set();
  const skipped = [];
  const linkRecords = []; // { from, to } untuk pemeriksaan tautan rusak
  let stopped = null;
  let fetched = 0;

  while (queue.length) {
    if (shouldStop()) { stopped = 'dihentikan pengguna'; break; }
    if (now() - t0 > timeBudgetMs) { stopped = 'anggaran waktu habis'; break; }
    if (fetched >= maxPages) { stopped = 'batas jumlah halaman tercapai'; break; }

    const item = queue.shift();
    const u = new URL(item.url);
    if (!isAllowed(robots, u.pathname + u.search)) {
      skipped.push({ url: item.url, reason: 'diblokir robots.txt' });
      continue;
    }
    if (fetched > 0) await sleep(delay);

    let res;
    try {
      res = await fetchPage(item.url);
    } catch (err) {
      statusOf.set(item.url, 'gagal');
      pages.push({ url: item.url, depth: item.depth, status: 'gagal', error: String(err.message || err), title: '', links: 0 });
      fetched++;
      continue;
    }
    fetched++;
    statusOf.set(item.url, res.status);

    const isHtml = /text\/html/i.test(res.contentType || '');
    if (res.status >= 400 || !isHtml) {
      pages.push({ url: item.url, depth: item.depth, status: res.status, title: '', links: 0, note: isHtml ? '' : 'bukan HTML' });
      continue;
    }
    const info = extractPage(res.body, item.url);
    pages.push({
      url: item.url,
      depth: item.depth,
      status: res.status,
      title: info.title,
      description: info.description,
      canonical: info.canonical,
      h1Count: info.h1Count,
      images: info.images.length,
      missingAlt: info.missingAlt,
      links: info.links.length,
    });

    for (const link of info.links) {
      if (!sameSite(link, start)) { external.add(link); continue; }
      linkRecords.push({ from: item.url, to: link });
      if (seen.has(link)) continue;
      seen.add(link);
      if (item.depth + 1 > maxDepth) { skipped.push({ url: link, reason: 'melebihi kedalaman' }); continue; }
      queue.push({ url: link, depth: item.depth + 1, from: item.url });
    }
  }

  // Tautan internal yang tidak sempat diambil dicatat sebagai belum diperiksa.
  const unchecked = [...seen].filter((u) => !statusOf.has(u));
  const broken = [];
  for (const r of linkRecords) {
    const s = statusOf.get(r.to);
    if (s === undefined) continue;
    if (s === 'gagal' || (typeof s === 'number' && s >= 400)) broken.push({ from: r.from, to: r.to, status: s });
  }
  const brokenUnique = [...new Map(broken.map((b) => [b.from + '>' + b.to, b])).values()];

  return {
    startUrl: start,
    origin,
    robotsFound: robotsText != null,
    crawlDelayMs: delay,
    pages,
    brokenLinks: brokenUnique,
    externalLinks: [...external].sort(),
    uncheckedLinks: unchecked.length,
    skipped,
    stopped: stopped ?? 'selesai',
    elapsedMs: now() - t0,
    limits: { maxPages, maxDepth, timeBudgetMs },
  };
}

export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\n');
}

import dns from 'node:dns/promises';
import net from 'node:net';

// Pengaman SSRF: server hanya boleh mengambil URL publik (bukan localhost, bukan jaringan privat).
// Dipakai oleh crawler. Fungsi murni diuji di test/crawler.test.js.

export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127)
      || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(low);
    if (mapped) return isPrivateIp(mapped[1]);
    return low === '::' || low === '::1'
      || low.startsWith('fc') || low.startsWith('fd')
      || low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb');
  }
  return true; // bukan IP yang dikenali: tolak
}

// Mengembalikan URL object jika boleh diambil, atau melempar Error dengan alasan.
export async function assertPublicUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('URL tidak valid.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Hanya http dan https yang didukung.');
  if (u.username || u.password) throw new Error('URL dengan kredensial tidak didukung.');
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error('Host lokal tidak boleh diakses.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Alamat jaringan privat tidak boleh diakses.');
    return u;
  }
  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error('Host tidak dapat ditemukan.');
  }
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error('Host mengarah ke alamat privat dan tidak boleh diakses.');
  }
  return u;
}

// fetch dengan pengalihan dicek manual, setiap tujuan diperiksa ulang.
export async function safeFetch(raw, { timeoutMs = 5000, maxRedirects = 3, headers = {} } = {}) {
  let current = raw;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const u = await assertPublicUrl(current);
    const res = await fetch(u, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'UCSBot/1.0 (+crawler terbatas, hormati robots.txt)', Accept: 'text/html,*/*;q=0.5', ...headers },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location'), u).toString();
      continue;
    }
    return { status: res.status, contentType: res.headers.get('content-type') || '', res, url: u.toString() };
  }
  throw new Error('Terlalu banyak pengalihan.');
}

// Membaca body dengan batas byte. Melempar jika melebihi batas.
export async function readLimited(res, maxBytes) {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Halaman terlalu besar.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return new TextDecoder('utf-8').decode(out);
}

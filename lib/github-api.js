import crypto from 'node:crypto';

const API = 'https://api.github.com';
export const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;
export const MAX_FILES = 300;
export const MAX_TOTAL_CHARS = 2 * 1024 * 1024;

export function validBranch(b) {
  return typeof b === 'string'
    && b.length > 0 && b.length <= 200
    && /^[A-Za-z0-9._/-]+$/.test(b)
    && !b.includes('..') && !b.includes('//')
    && !b.startsWith('-') && !b.startsWith('/') && !b.endsWith('/') && !b.endsWith('.lock');
}

// Folder tujuan di dalam repo. Kosong = akar repositori.
export function cleanFolder(f) {
  const s = String(f || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!s) return '';
  const parts = s.split('/');
  if (parts.some((p) => !p || p === '.' || p === '..' || !/^[\w.@ -]+$/.test(p))) {
    throw httpError(400, 'Folder tujuan tidak valid.');
  }
  return parts.join('/');
}

// Path file dari hasil pemisahan: relatif, tanpa ".." atau awalan "/".
export function validPath(p) {
  return typeof p === 'string'
    && p.length > 0 && p.length <= 500
    && !p.startsWith('/') && !p.includes('\\') && !p.includes('\0')
    && !p.split('/').some((seg) => !seg || seg === '..' || seg === '.');
}

export function validFiles(arr) {
  if (!Array.isArray(arr) || arr.length === 0) throw httpError(400, 'Tidak ada file untuk diunggah.');
  if (arr.length > MAX_FILES) throw httpError(413, `Maksimal ${MAX_FILES} file per unggahan.`);
  let total = 0;
  const seen = new Set();
  for (const pair of arr) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || typeof pair[1] !== 'string') {
      throw httpError(400, 'Format file tidak valid.');
    }
    if (!validPath(pair[0])) throw httpError(400, 'Path file tidak valid: ' + pair[0]);
    if (seen.has(pair[0])) throw httpError(400, 'Path duplikat: ' + pair[0]);
    seen.add(pair[0]);
    total += pair[1].length;
  }
  if (total > MAX_TOTAL_CHARS) throw httpError(413, 'Total ukuran file melebihi 2 MB.');
  return arr;
}

// SHA blob Git: sha1("blob <panjang>\0" + isi). Dipakai untuk membandingkan tanpa mengunduh file.
export function blobSha(text) {
  const b = Buffer.from(text, 'utf8');
  return crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex');
}

export function encBranch(b) {
  return b.split('/').map(encodeURIComponent).join('/');
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function ghMessage(status, d) {
  if (status === 401) return 'Token GitHub sudah tidak berlaku. Hubungkan ulang GitHub.';
  if (status === 403) return 'GitHub menolak akses (izin kurang atau batas API tercapai).';
  if (status === 404) return 'Repositori atau branch tidak ditemukan, atau Anda tidak punya akses.';
  if (status === 409) return 'GitHub: ' + (d.message || 'konflik') + '. Repositori kosong? Buat README dulu.';
  if (status === 422) return 'GitHub menolak permintaan: ' + (d.message || 'data tidak valid');
  return 'GitHub error ' + status + ': ' + (d.message || 'tidak diketahui');
}

// Panggilan ke GitHub REST API. Token hanya dipakai di server.
export async function gh(token, path, opts = {}) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'universal-code-splitter',
  };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(API + path, { ...opts, headers });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw httpError(r.status, ghMessage(r.status, d));
  return d;
}

// Kembalikan SHA commit dari ref branch, atau null jika branch belum ada.
export async function branchHead(token, owner, name, branch) {
  try {
    const r = await gh(token, `/repos/${owner}/${name}/git/ref/heads/${encBranch(branch)}`);
    return r.object.sha;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

// Impor proyek ZIP ke App Builder. Fungsi murni: tidak menyentuh DOM dan database.
// Hasilnya berupa berkas teks yang bisa diedit di mode Code. Desain visual tidak dibuat dari kode.
import { safePath } from './splitter.js';
import { BLUEPRINT_FILE } from './app-builder.js';

export const IMPORT_LIMITS = { maxFiles: 300, maxFileChars: 300_000, maxTotalChars: 2_000_000 };

// Entri yang selalu dilewati: folder dependensi dan metadata versi.
const SKIP_DIRS = ['node_modules', '.git'];

const isBinary = (u8) => u8.subarray(0, 8192).includes(0);

// Jika semua berkas berada di satu folder pembungkus (misal "proyek-main/"), folder itu dibuang.
export function stripCommonRoot(paths) {
  if (!paths.length) return paths;
  const first = paths.map((p) => p.split('/'));
  const root = first[0][0];
  const single = first.every((parts) => parts.length > 1 && parts[0] === root);
  return single ? paths.map((p) => p.slice(root.length + 1)) : paths;
}

// input: Map atau [path, Uint8Array][] dari readZip. Mengembalikan { ok, files, skipped, warnings, errors }.
export function prepareImport(input, limits = IMPORT_LIMITS) {
  // readZip bisa mengembalikan Map atau array pasangan; keduanya diterima.
  const entries = Array.from(input);
  const errors = [];
  const warnings = [];
  const skipped = [];

  const candidates = entries.filter(([p]) => !p.endsWith('/'));
  const stripped = stripCommonRoot(candidates.map(([p]) => p.replace(/\\/g, '/')));

  const seen = new Set();
  const files = [];
  let total = 0;

  candidates.forEach(([, data], i) => {
    const raw = stripped[i];
    const path = safePath(raw);
    if (!path) {
      skipped.push(raw + ': path tidak aman, dilewati.');
      return;
    }
    if (path.split('/').some((seg) => SKIP_DIRS.includes(seg))) {
      skipped.push(path + ': folder dependensi atau metadata, dilewati.');
      return;
    }
    if (path === BLUEPRINT_FILE) {
      skipped.push(path + ': nama ini dipakai App Builder secara internal, dilewati.');
      return;
    }
    if (isBinary(data)) {
      skipped.push(path + ': berkas biner (gambar, font, dan sejenisnya), tidak dibaca.');
      return;
    }
    if (seen.has(path)) {
      errors.push('Path duplikat setelah dinormalisasi: ' + path);
      return;
    }
    seen.add(path);

    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(data);
    } catch {
      skipped.push(path + ': bukan teks UTF-8, dilewati.');
      return;
    }
    if (text.length > limits.maxFileChars) {
      errors.push(`${path}: lebih dari ${limits.maxFileChars} karakter.`);
      return;
    }
    total += text.length;
    files.push([path, text]);
  });

  if (files.length > limits.maxFiles) errors.push(`Terlalu banyak berkas: maksimal ${limits.maxFiles}.`);
  if (total > limits.maxTotalChars) errors.push(`Total isi melebihi ${limits.maxTotalChars} karakter.`);
  if (files.length === 0 && errors.length === 0) errors.push('Tidak ada berkas teks yang bisa diimpor.');

  if (!files.some(([p]) => p === 'index.html')) {
    warnings.push('Tidak ada index.html di root. Pratinjau mungkin kosong.');
  }

  files.sort((a, b) => a[0].localeCompare(b[0]));
  return { ok: errors.length === 0, files, skipped, warnings, errors };
}

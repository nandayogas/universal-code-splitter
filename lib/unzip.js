import { MAX_BYTES, safePath } from './splitter.js';
import { crc32 } from './zip.js';

export const ZIP_LIMITS = {
  maxEntries: 2000,
  maxExtractedBytes: MAX_BYTES,
  maxRatio: 100,
};

const SIG_EOCD = 0x06054b50;
const SIG_CD = 0x02014b50;
const SIG_LH = 0x04034b50;

const dec = new TextDecoder('utf-8');

function findEocd(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const minPos = Math.max(0, u8.length - 22 - 0xffff);
  for (let p = u8.length - 22; p >= minPos; p--) {
    if (dv.getUint32(p, true) === SIG_EOCD) return p;
  }
  return -1;
}

async function inflateRaw(data, maxOut) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(data).catch(() => {});
  writer.close().catch(() => {});
  const reader = ds.readable.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxOut) {
      await reader.cancel();
      throw new Error('Ukuran hasil ekstraksi melebihi batas.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/**
 * Read a ZIP archive held in memory.
 * Returns { entries: Map<path, Uint8Array>, rootStripped: string | null }.
 * Throws Error with an Indonesian message on any problem.
 */
export async function readZip(input, limits = ZIP_LIMITS) {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const eocd = findEocd(u8);
  if (eocd < 0) throw new Error('Berkas ZIP tidak valid (akhir direktori tidak ditemukan).');

  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const count = dv.getUint16(eocd + 10, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (count === 0xffff || cdOffset === 0xffffffff) {
    throw new Error('ZIP64 belum didukung.');
  }
  if (count > limits.maxEntries) {
    throw new Error(`Jumlah berkas dalam ZIP melebihi batas ${limits.maxEntries}.`);
  }

  const raw = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== SIG_CD) {
      throw new Error('Direktori pusat ZIP rusak.');
    }
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOff = dv.getUint32(p + 42, true);
    const nameStart = p + 46;
    if (nameStart + nameLen > u8.length) throw new Error('Direktori pusat ZIP rusak.');
    const name = dec.decode(u8.subarray(nameStart, nameStart + nameLen));
    p = nameStart + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue; // folder entry
    if (flags & 1) throw new Error(`Berkas terenkripsi tidak didukung: ${name}`);
    if (method !== 0 && method !== 8) {
      throw new Error(`Metode kompresi ${method} tidak didukung: ${name}`);
    }
    if (usize > 0 && csize === 0) throw new Error(`Berkas ZIP tidak valid: ${name}`);
    if (csize > 0 && usize / csize > limits.maxRatio) {
      throw new Error(`Rasio kompresi mencurigakan (kemungkinan ZIP bomb): ${name}`);
    }
    raw.push({ name, method, crc, csize, usize, localOff });
  }

  // Validate every raw name before deciding anything about folders, so that
  // "../x" or "/x" can never be mistaken for a root folder to strip.
  for (const e of raw) {
    if (!safePath(e.name.replace(/\\/g, '/'))) {
      throw new Error(`Path tidak aman dalam ZIP: ${e.name}`);
    }
  }

  // Strip a single top-level folder (GitHub "repo-main/..." archives).
  let rootStripped = null;
  const firstSeg = (n) => n.replace(/\\/g, '/').split('/')[0];
  if (raw.length > 0 && raw.every((e) => e.name.replace(/\\/g, '/').includes('/'))) {
    const root = firstSeg(raw[0].name);
    if (raw.every((e) => firstSeg(e.name) === root)) rootStripped = root;
  }

  const entries = new Map();
  let total = 0;
  for (const e of raw) {
    let name = e.name.replace(/\\/g, '/');
    if (rootStripped) name = name.slice(rootStripped.length + 1);
    const clean = safePath(name);
    if (!clean) throw new Error(`Path tidak aman dalam ZIP: ${e.name}`);
    if (entries.has(clean)) throw new Error(`Path duplikat dalam ZIP: ${clean}`);

    total += e.usize;
    if (total > limits.maxExtractedBytes) {
      throw new Error(`Total ukuran hasil ekstraksi melebihi ${limits.maxExtractedBytes / 1024 / 1024} MB.`);
    }

    if (e.localOff + 30 > u8.length || dv.getUint32(e.localOff, true) !== SIG_LH) {
      throw new Error(`Header lokal ZIP rusak: ${e.name}`);
    }
    const lhName = dv.getUint16(e.localOff + 26, true);
    const lhExtra = dv.getUint16(e.localOff + 28, true);
    const dataStart = e.localOff + 30 + lhName + lhExtra;
    const dataEnd = dataStart + e.csize;
    if (dataEnd > u8.length) throw new Error(`Data berkas terpotong: ${e.name}`);
    const compressed = u8.subarray(dataStart, dataEnd);

    const data = e.method === 0 ? compressed.slice() : await inflateRaw(compressed, e.usize);
    if (data.length !== e.usize) throw new Error(`Ukuran berkas tidak cocok: ${e.name}`);
    if (crc32(data) !== e.crc) throw new Error(`CRC tidak cocok (berkas rusak): ${e.name}`);

    entries.set(clean, data);
  }

  return { entries, rootStripped };
}

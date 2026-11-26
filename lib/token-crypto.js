import crypto from 'node:crypto';

// Enkripsi AES-256-GCM untuk token GitHub yang disimpan di database.
// Kunci diturunkan dari GITHUB_TOKEN_KEY (string acak, BUKAN token GitHub).
// TOKEN_ENCRYPTION_KEY tetap diterima sebagai nama alternatif.
function key() {
  const raw = process.env.GITHUB_TOKEN_KEY || process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw || raw.length < 16) {
    throw new Error('GITHUB_TOKEN_KEY belum diatur (minimal 16 karakter).');
  }
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptToken(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  const tag = c.getAuthTag();
  return ['v1', iv, tag, enc].map((x) => (typeof x === 'string' ? x : x.toString('base64url'))).join('.');
}

export function decryptToken(blob) {
  const [v, iv, tag, enc] = String(blob).split('.');
  if (v !== 'v1' || !iv || !tag || !enc) throw new Error('Format token tidak dikenali.');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(enc, 'base64url')), d.final()]).toString('utf8');
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptToken, decryptToken } from '../lib/token-crypto.js';

test('enkripsi token bolak-balik dan acak per panggilan', () => {
  process.env.GITHUB_TOKEN_KEY = 'kunci-uji-yang-cukup-panjang';
  const a = encryptToken('gho_contoh123');
  const b = encryptToken('gho_contoh123');
  assert.notEqual(a, b);
  assert.equal(decryptToken(a), 'gho_contoh123');
});

test('ciphertext yang diubah ditolak', () => {
  process.env.GITHUB_TOKEN_KEY = 'kunci-uji-yang-cukup-panjang';
  const parts = encryptToken('rahasia').split('.');
  parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith('AA') ? 'BB' : 'AA');
  assert.throws(() => decryptToken(parts.join('.')));
});

test('tanpa kunci akan error jelas', () => {
  delete process.env.GITHUB_TOKEN_KEY;
  delete process.env.TOKEN_ENCRYPTION_KEY;
  assert.throws(() => encryptToken('x'), /GITHUB_TOKEN_KEY/);
});

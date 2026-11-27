import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectivePlan, projectLimit, isAdminEmail, parseDays } from '../lib/membership-rules.js';

test('PRO aktif selama belum melewati tanggal berakhir', () => {
  const now = new Date('2026-01-10T00:00:00Z');
  assert.equal(effectivePlan('PRO', '2026-02-01T00:00:00Z', now), 'PRO');
});

test('PRO yang sudah melewati tanggal berakhir kembali FREE', () => {
  const now = new Date('2026-03-01T00:00:00Z');
  assert.equal(effectivePlan('PRO', '2026-02-01T00:00:00Z', now), 'FREE');
});

test('PRO tanpa tanggal berakhir tetap PRO sampai dicabut', () => {
  assert.equal(effectivePlan('PRO', null), 'PRO');
});

test('paket selain PRO selalu FREE', () => {
  assert.equal(effectivePlan('FREE', null), 'FREE');
  assert.equal(effectivePlan(undefined, undefined), 'FREE');
});

test('batas proyek FREE 3 dan PRO 200', () => {
  assert.equal(projectLimit('FREE'), 3);
  assert.equal(projectLimit('PRO'), 200);
  assert.equal(projectLimit('TIDAK_ADA'), 3);
});

test('admin dicocokkan dari ADMIN_EMAILS tanpa peka huruf besar', () => {
  const env = { ADMIN_EMAILS: ' Admin@Contoh.com , lain@contoh.com ' };
  assert.equal(isAdminEmail('admin@contoh.com', env), true);
  assert.equal(isAdminEmail('ADMIN@CONTOH.COM', env), true);
  assert.equal(isAdminEmail('orang@contoh.com', env), false);
  assert.equal(isAdminEmail('', env), false);
  assert.equal(isAdminEmail('admin@contoh.com', {}), false);
});

test('masa aktif harus bilangan bulat 1 sampai 365', () => {
  assert.equal(parseDays(undefined), 30);
  assert.equal(parseDays('7'), 7);
  assert.equal(parseDays(0), null);
  assert.equal(parseDays(366), null);
  assert.equal(parseDays(2.5), null);
  assert.equal(parseDays('abc'), null);
});

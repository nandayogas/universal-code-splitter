import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURES, getFeature, checkFeature, daysLeft, usageOf } from '../lib/features.js';

test('id fitur unik dan setiap fitur punya paket dan status valid', () => {
  assert.equal(new Set(FEATURES.map((f) => f.id)).size, FEATURES.length);
  for (const f of FEATURES) {
    assert.ok(['FREE', 'PRO'].includes(f.plan), f.id);
    assert.ok(['available', 'coming_soon'].includes(f.status), f.id);
  }
});

test('fitur FREE yang tersedia boleh dipakai FREE dan PRO', () => {
  assert.equal(checkFeature('FREE', 'basic_splitter').allowed, true);
  assert.equal(checkFeature('PRO', 'basic_splitter').allowed, true);
});

test('fitur PRO ditolak untuk FREE dengan kode PRO_REQUIRED', () => {
  const r = checkFeature('FREE', 'code_dna');
  assert.equal(r.allowed, false);
  assert.equal(r.code, 'PRO_REQUIRED');
});

test('CODE DNA dan Project Explorer sudah tersedia untuk PRO', () => {
  assert.equal(checkFeature('PRO', 'code_dna').allowed, true);
  assert.equal(checkFeature('PRO', 'project_explorer').allowed, true);
  assert.equal(checkFeature('FREE', 'project_explorer').code, 'PRO_REQUIRED');
});

test('fitur PRO yang belum dibuat tetap ditolak untuk PRO dengan kode COMING_SOON', () => {
  const r = checkFeature('PRO', 'advanced_export');
  assert.equal(r.allowed, false);
  assert.equal(r.code, 'COMING_SOON');
});

test('fitur tidak dikenal ditolak', () => {
  assert.equal(checkFeature('PRO', 'tidak-ada').code, 'UNKNOWN_FEATURE');
  assert.equal(getFeature('tidak-ada'), null);
});

test('paket tak dikenal diperlakukan seperti FREE', () => {
  assert.equal(checkFeature(undefined, 'app_builder').code, 'PRO_REQUIRED');
});

test('daysLeft: dibulatkan ke atas, 0 jika lewat, null jika tidak berlaku', () => {
  const now = new Date('2026-01-10T00:00:00Z');
  assert.equal(daysLeft('PRO', '2026-01-12T06:00:00Z', now), 3);
  assert.equal(daysLeft('PRO', '2026-01-09T00:00:00Z', now), 0);
  assert.equal(daysLeft('PRO', null, now), null);
  assert.equal(daysLeft('FREE', '2026-02-01T00:00:00Z', now), null);
});

test('usageOf: persentase dibatasi 0..100 dan menandai penuh', () => {
  assert.deepEqual(usageOf(1, 3), { used: 1, limit: 3, percent: 33, full: false });
  assert.equal(usageOf(3, 3).full, true);
  assert.equal(usageOf(5, 3).percent, 100);
  assert.equal(usageOf(-2, 0).percent, 0);
});

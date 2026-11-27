import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeSettings, sanitizeName, DEFAULT_SETTINGS, PRESETS, PANELS } from '../lib/workspace-settings.js';

test('nilai tidak valid diganti default', () => {
  const s = sanitizeSettings({ layout: 'bogus', accent: 'red', font: 'comic', fontSize: 99, editorSpacing: -1 });
  assert.deepEqual(s, DEFAULT_SETTINGS);
});

test('nilai valid dipertahankan dan warna dinormalisasi ke huruf kecil', () => {
  const s = sanitizeSettings({ layout: 'focus', accent: '#AABBCC', font: 'sans', fontSize: 16, editorSpacing: 8 });
  assert.equal(s.layout, 'focus');
  assert.equal(s.accent, '#aabbcc');
  assert.equal(s.font, 'sans');
  assert.equal(s.fontSize, 16);
  assert.equal(s.editorSpacing, 8);
});

test('panel hanya menerima boolean dan tidak boleh mematikan semua panel utama', () => {
  const s = sanitizeSettings({ panels: { editor: false, preview: false, terminal: 'ya', dna: true } });
  assert.equal(s.panels.editor, true);
  assert.equal(s.panels.preview, false);
  assert.equal(s.panels.terminal, false);
  assert.equal(s.panels.dna, true);
  assert.deepEqual(Object.keys(s.panels).sort(), [...PANELS].sort());
});

test('preset valid dan lolos sanitasi tanpa perubahan', () => {
  for (const p of Object.values(PRESETS)) {
    assert.deepEqual(sanitizeSettings(p.settings), p.settings);
  }
});

test('nama workspace dibersihkan dan dibatasi', () => {
  assert.equal(sanitizeName('  Kerja\u0000  '), 'Kerja');
  assert.equal(sanitizeName('   '), null);
  assert.equal(sanitizeName('a'.repeat(200)).length, 60);
});

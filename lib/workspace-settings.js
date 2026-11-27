// Pengaturan Custom Workspace Designer (PRO). Fungsi murni: tidak menyentuh database.
// Semua nilai dari klien dinormalisasi di sini sebelum disimpan.

export const MAX_WORKSPACES = 10;
export const NAME_MAX = 60;

export const PANELS = ['editor', 'explorer', 'preview', 'terminal', 'build', 'structure', 'search', 'output', 'dna'];
export const FONTS = {
  mono: 'ui-monospace, Menlo, Consolas, monospace',
  sans: 'system-ui, -apple-system, Segoe UI, sans-serif',
};
export const LAYOUTS = ['split', 'stack', 'focus'];

export const DEFAULT_SETTINGS = {
  panels: { editor: true, explorer: true, preview: true, terminal: false, build: false, structure: false, search: false, output: false, dna: false },
  layout: 'split',
  accent: '#22c55e',
  font: 'mono',
  fontSize: 13,
  editorSpacing: 4,
};

export const PRESETS = {
  focus: { name: 'Fokus Kode', settings: { ...DEFAULT_SETTINGS, layout: 'focus', panels: { ...DEFAULT_SETTINGS.panels, preview: false } } },
  split: { name: 'Kode dan Pratinjau', settings: { ...DEFAULT_SETTINGS } },
  full: {
    name: 'Lengkap',
    settings: {
      ...DEFAULT_SETTINGS,
      layout: 'split',
      panels: Object.fromEntries(PANELS.map((p) => [p, true])),
    },
  },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export function sanitizeName(raw) {
  const name = String(raw ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, NAME_MAX);
  return name || null;
}

/** Mengembalikan pengaturan yang aman. Nilai tidak valid diganti dengan nilai default. */
export function sanitizeSettings(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = structuredClone(DEFAULT_SETTINGS);

  if (src.panels && typeof src.panels === 'object') {
    for (const p of PANELS) {
      if (typeof src.panels[p] === 'boolean') out.panels[p] = src.panels[p];
    }
  }
  if (out.panels.editor === false && out.panels.preview === false) {
    // Minimal satu panel utama harus tampil agar workspace tetap bisa dipakai.
    out.panels.editor = true;
  }
  if (LAYOUTS.includes(src.layout)) out.layout = src.layout;
  if (typeof src.accent === 'string' && HEX.test(src.accent)) out.accent = src.accent.toLowerCase();
  if (Object.hasOwn(FONTS, src.font)) out.font = src.font;
  if (Number.isInteger(src.fontSize) && src.fontSize >= 11 && src.fontSize <= 20) out.fontSize = src.fontSize;
  if (Number.isInteger(src.editorSpacing) && src.editorSpacing >= 0 && src.editorSpacing <= 12) {
    out.editorSpacing = src.editorSpacing;
  }
  return out;
}

/** Ukuran JSON pengaturan (untuk batas penyimpanan). */
export function settingsSize(settings) {
  return Buffer.byteLength(JSON.stringify(settings), 'utf8');
}

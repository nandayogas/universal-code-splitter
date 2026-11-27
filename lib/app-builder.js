// App Builder (PRO). Blueprint visual -> HTML + CSS statis.
// Fungsi murni: dipakai server (validasi ulang dan generate) dan UI (operasi pohon). Tidak menyentuh database.
import { validateProject, analyzeText } from './splitter.js';

export const LIMITS = { maxNodes: 200, maxDepth: 4, maxName: 80, maxUrl: 500 };
export const BLUEPRINT_FILE = 'blueprint.json';
const ID_RE = /^[a-z0-9]{1,24}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const PROPS = {
  text: { kind: 'text', max: 200, label: 'Teks' },
  placeholder: { kind: 'text', max: 120, label: 'Placeholder' },
  alt: { kind: 'text', max: 160, label: 'Teks alternatif' },
  src: { kind: 'url', label: 'URL gambar (https)' },
  bg: { kind: 'color', label: 'Warna latar' },
  color: { kind: 'color', label: 'Warna teks' },
  border: { kind: 'color', label: 'Warna border' },
  padding: { kind: 'num', min: 0, max: 96, label: 'Padding (px)' },
  radius: { kind: 'num', min: 0, max: 48, label: 'Radius (px)' },
  gap: { kind: 'num', min: 0, max: 64, label: 'Jarak antar elemen (px)' },
  size: { kind: 'num', min: 10, max: 72, label: 'Ukuran font (px)' },
  width: { kind: 'num', min: 10, max: 100, label: 'Lebar (%)' },
  align: { kind: 'enum', options: ['left', 'center', 'right'], label: 'Rata teks' },
};

// defaults hanya dipakai saat komponen baru dibuat di UI. Server tidak mengisi default.
export const TYPES = {
  button: { label: 'Button', container: false, props: ['text', 'color', 'radius', 'padding', 'width', 'align'],
    defaults: { text: 'Tombol', color: '#06140b', radius: 8, padding: 12, width: 100, align: 'center' } },
  text: { label: 'Text', container: false, props: ['text', 'color', 'size', 'align'],
    defaults: { text: 'Teks contoh', color: '#e5e7eb', size: 16, align: 'left' } },
  image: { label: 'Image', container: false, props: ['src', 'alt', 'width', 'radius'],
    defaults: { alt: 'Gambar', width: 100, radius: 8 } },
  input: { label: 'Input', container: false, props: ['placeholder', 'bg', 'color', 'border', 'radius', 'padding', 'width'],
    defaults: { placeholder: 'Ketik di sini', bg: '#0f1116', color: '#e5e7eb', border: '#2c313a', radius: 8, padding: 10, width: 100 } },
  card: { label: 'Card', container: true, props: ['bg', 'border', 'padding', 'radius', 'gap', 'width'],
    defaults: { bg: '#1d2026', border: '#2c313a', padding: 16, radius: 12, gap: 10, width: 100 } },
  form: { label: 'Form', container: true, props: ['bg', 'padding', 'radius', 'gap', 'width'],
    defaults: { bg: '#1d2026', padding: 16, radius: 12, gap: 10, width: 100 } },
  navbar: { label: 'Navbar', container: true, props: ['bg', 'color', 'padding', 'gap'],
    defaults: { bg: '#0f1116', color: '#e5e7eb', padding: 12, gap: 12 } },
  sidebar: { label: 'Sidebar', container: true, props: ['bg', 'color', 'padding', 'gap', 'width'],
    defaults: { bg: '#0f1116', color: '#e5e7eb', padding: 12, gap: 8, width: 30 } },
};

export const THEME_DEFAULT = { accent: '#22c55e', font: 'sans', maxWidth: 960 };
const FONTS = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, Menlo, Consolas, monospace',
};

// ---------- validasi ----------

function normalizeProp(key, value) {
  const p = PROPS[key];
  if (p.kind === 'text') {
    if (typeof value !== 'string') return { error: 'harus berupa teks' };
    if (value.length > p.max) return { error: `maks ${p.max} karakter` };
    return { value };
  }
  if (p.kind === 'url') {
    if (typeof value !== 'string' || value.length > LIMITS.maxUrl) return { error: 'URL tidak valid' };
    if (value === '') return { value };
    try {
      const u = new URL(value);
      if (u.protocol !== 'https:') return { error: 'hanya https' };
    } catch {
      return { error: 'URL tidak valid' };
    }
    return { value };
  }
  if (p.kind === 'color') {
    if (typeof value !== 'string' || !COLOR_RE.test(value)) return { error: 'harus format #rrggbb' };
    return { value };
  }
  if (p.kind === 'num') {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isInteger(n) || n < p.min || n > p.max) return { error: `harus bilangan bulat ${p.min}..${p.max}` };
    return { value: n };
  }
  if (p.kind === 'enum') {
    if (!p.options.includes(value)) return { error: 'pilihan tidak valid' };
    return { value };
  }
  return { error: 'jenis properti tidak dikenal' };
}

function normalizeNode(n, depth, path, ctx) {
  if (!n || typeof n !== 'object') { ctx.errors.push(`${path}: komponen tidak valid`); return null; }
  const spec = TYPES[n.type];
  if (!spec) { ctx.errors.push(`${path}: tipe "${n.type}" tidak dikenal`); return null; }
  if (typeof n.id !== 'string' || !ID_RE.test(n.id)) { ctx.errors.push(`${path}: id tidak valid`); return null; }
  if (ctx.ids.has(n.id)) { ctx.errors.push(`${path}: id "${n.id}" dipakai lebih dari sekali`); return null; }
  ctx.ids.add(n.id);
  ctx.count += 1;
  if (ctx.count > LIMITS.maxNodes) {
    if (ctx.count === LIMITS.maxNodes + 1) ctx.errors.push(`Terlalu banyak komponen (maks ${LIMITS.maxNodes})`);
    return null;
  }

  const raw = n.props && typeof n.props === 'object' ? n.props : {};
  const props = {};
  for (const key of Object.keys(raw)) {
    if (!spec.props.includes(key)) { ctx.errors.push(`${path}.props.${key}: tidak dipakai oleh ${n.type}`); continue; }
    const r = normalizeProp(key, raw[key]);
    if (r.error) ctx.errors.push(`${path}.props.${key}: ${r.error}`);
    else props[key] = r.value;
  }

  const node = { id: n.id, type: n.type, props };
  if (spec.container) {
    if (depth + 1 > LIMITS.maxDepth) ctx.errors.push(`${path}: kedalaman maks ${LIMITS.maxDepth}`);
    const kids = Array.isArray(n.children) ? n.children : [];
    node.children = kids
      .map((c, i) => normalizeNode(c, depth + 1, `${path}.children[${i}]`, ctx))
      .filter(Boolean);
  } else if (Array.isArray(n.children) && n.children.length) {
    ctx.errors.push(`${path}: ${n.type} tidak boleh punya children`);
  }
  return node;
}

// Mengembalikan { ok, blueprint, errors }. blueprint hanya berisi bidang yang dikenal.
export function normalizeBlueprint(raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, blueprint: null, errors: ['Blueprint harus berupa objek.'] };
  const errors = [];

  const name = (typeof raw.name === 'string' ? raw.name.trim() : '').slice(0, LIMITS.maxName) || 'Aplikasi Saya';

  const t = raw.theme && typeof raw.theme === 'object' ? raw.theme : {};
  const theme = { ...THEME_DEFAULT };
  if ('accent' in t) {
    if (typeof t.accent === 'string' && COLOR_RE.test(t.accent)) theme.accent = t.accent;
    else errors.push('theme.accent: harus format #rrggbb');
  }
  if ('font' in t) {
    if (Object.keys(FONTS).includes(t.font)) theme.font = t.font;
    else errors.push('theme.font: pilih sans, serif, atau mono');
  }
  if ('maxWidth' in t) {
    const n = Number(t.maxWidth);
    if (Number.isInteger(n) && n >= 320 && n <= 1600) theme.maxWidth = n;
    else errors.push('theme.maxWidth: harus 320..1600');
  }

  const ctx = { ids: new Set(), count: 0, errors };
  const list = Array.isArray(raw.components) ? raw.components : [];
  if (!Array.isArray(raw.components)) errors.push('components: harus berupa daftar');
  const components = list.map((c, i) => normalizeNode(c, 1, `components[${i}]`, ctx)).filter(Boolean);

  // Proyek hasil impor ZIP hanya berisi kode. Tidak punya komponen visual, dan tidak dibuat ulang dari desain.
  const imported = raw.imported === true;
  if (imported && components.length) errors.push('imported: proyek impor tidak boleh punya komponen visual');

  if (errors.length) return { ok: false, blueprint: null, errors };
  return { ok: true, blueprint: { name, theme, components, ...(imported ? { imported: true } : {}) }, errors: [] };
}

// ---------- operasi pohon (dipakai UI) ----------

export function newId() {
  return Math.random().toString(36).slice(2, 10).padEnd(6, '0');
}

export function createNode(type) {
  const spec = TYPES[type];
  if (!spec) throw new Error('Tipe tidak dikenal: ' + type);
  const node = { id: newId(), type, props: { ...spec.defaults } };
  if (spec.container) node.children = [];
  return node;
}

export function findNode(list, id) {
  for (const n of list) {
    if (n.id === id) return n;
    const hit = n.children ? findNode(n.children, id) : null;
    if (hit) return hit;
  }
  return null;
}

// Mengembalikan salinan pohon dengan props untuk satu id diubah. value undefined = hapus properti.
export function updateProps(list, id, key, value) {
  return list.map((n) => {
    const next = n.id === id
      ? { ...n, props: { ...n.props } }
      : { ...n };
    if (n.id === id) {
      if (value === undefined) delete next.props[key];
      else next.props[key] = value;
    }
    if (n.children) next.children = updateProps(n.children, id, key, value);
    return next;
  });
}

export function removeNode(list, id) {
  return list
    .filter((n) => n.id !== id)
    .map((n) => (n.children ? { ...n, children: removeNode(n.children, id) } : n));
}

// Menyisipkan node ke dalam container parentId, atau ke akhir daftar root jika parentId null.
export function insertNode(list, parentId, node) {
  if (parentId === null) return [...list, node];
  return list.map((n) => {
    if (n.id === parentId && n.children) return { ...n, children: [...n.children, node] };
    if (n.children) return { ...n, children: insertNode(n.children, parentId, node) };
    return n;
  });
}

// Memindahkan node ke atas (-1) atau bawah (+1) di antara saudaranya.
export function moveNode(list, id, dir) {
  const i = list.findIndex((n) => n.id === id);
  if (i >= 0) {
    const j = i + dir;
    if (j < 0 || j >= list.length) return list;
    const copy = [...list];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    return copy;
  }
  return list.map((n) => (n.children ? { ...n, children: moveNode(n.children, id, dir) } : n));
}

// Kedalaman terdalam dalam daftar (root = 1). Dipakai untuk memeriksa batas LIMITS.maxDepth.
export function maxDepthOf(list, depth = 1) {
  return list.reduce((m, n) => Math.max(m, n.children && n.children.length ? maxDepthOf(n.children, depth + 1) : depth), 0);
}

// Menyisipkan node baru (atau node yang dipindah) relatif terhadap target.
// where: 'before' | 'after' (saudara), 'inside' (anak terakhir target yang berupa container).
// targetId null berarti akhir daftar root. Mengembalikan { ok, list, reason } dan memeriksa batas.
export function placeAt(list, node, targetId, where) {
  if (targetId === null) {
    return checkedResult([...list, node]);
  }
  const target = findNode(list, targetId);
  if (!target) return { ok: false, list, reason: 'Target tidak ditemukan.' };
  if (where === 'inside') {
    if (!TYPES[target.type].container) return { ok: false, list, reason: TYPES[target.type].label + ' tidak bisa berisi komponen.' };
    return checkedResult(insertNode(list, targetId, node));
  }
  return checkedResult(insertBeside(list, targetId, where, node));

  function checkedResult(next) {
    if (countNodes(next) > LIMITS.maxNodes) return { ok: false, list, reason: `Batas ${LIMITS.maxNodes} komponen tercapai.` };
    if (maxDepthOf(next) > LIMITS.maxDepth) return { ok: false, list, reason: `Kedalaman maksimal ${LIMITS.maxDepth} level.` };
    return { ok: true, list: next, reason: '' };
  }
}

function insertBeside(list, targetId, where, node) {
  const i = list.findIndex((n) => n.id === targetId);
  if (i >= 0) {
    const copy = [...list];
    copy.splice(where === 'before' ? i : i + 1, 0, node);
    return copy;
  }
  return list.map((n) => (n.children ? { ...n, children: insertBeside(n.children, targetId, where, node) } : n));
}

// Memindahkan node (beserta anaknya) ke posisi relatif terhadap target. Dipakai drag-and-drop di desktop.
// Menolak pemindahan ke dalam dirinya sendiri atau ke dalam keturunannya.
export function moveNodeTo(list, id, targetId, where) {
  const moving = findNode(list, id);
  if (!moving) return { ok: false, list, reason: 'Komponen tidak ditemukan.' };
  if (id === targetId) return { ok: false, list, reason: 'Komponen tidak bisa dijatuhkan ke dirinya sendiri.' };
  if (targetId !== null && findNode(moving.children || [], targetId)) {
    return { ok: false, list, reason: 'Komponen tidak bisa dipindah ke dalam keturunannya sendiri.' };
  }
  const without = removeNode(list, id);
  return placeAt(without, moving, targetId, where);
}

// Salinan node dengan id baru di seluruh subpohon (untuk fitur duplikat).
export function cloneWithNewIds(node) {
  const copy = { ...node, id: newId(), props: { ...node.props } };
  if (node.children) copy.children = node.children.map(cloneWithNewIds);
  return copy;
}

export function countNodes(list) {
  return list.reduce((n, c) => n + 1 + (c.children ? countNodes(c.children) : 0), 0);
}

// ---------- generate ----------

const esc = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const CSS_MAP = {
  bg: (v) => `background:${v}`,
  color: (v) => `color:${v}`,
  border: (v) => `border:1px solid ${v}`,
  padding: (v) => `padding:${v}px`,
  radius: (v) => `border-radius:${v}px`,
  gap: (v) => `gap:${v}px`,
  size: (v) => `font-size:${v}px`,
  width: (v) => `width:${v}%`,
  align: (v) => `text-align:${v}`,
};

function ruleFor(node) {
  const decl = [];
  for (const [k, v] of Object.entries(node.props)) {
    if (CSS_MAP[k]) decl.push(CSS_MAP[k](v));
  }
  if (TYPES[node.type].container) {
    decl.push('display:flex');
    decl.push(node.type === 'navbar' ? 'flex-direction:row;align-items:center;justify-content:space-between' : 'flex-direction:column');
  }
  return decl.length ? `.n-${node.id}{${decl.join(';')}}` : '';
}

function htmlFor(node, indent) {
  const pad = '  '.repeat(indent);
  const cls = `c-${node.type} n-${node.id}`;
  const p = node.props;
  switch (node.type) {
    case 'button':
      return `${pad}<button class="${cls}" type="button">${esc(p.text ?? 'Tombol')}</button>`;
    case 'text':
      return `${pad}<p class="${cls}">${esc(p.text ?? '')}</p>`;
    case 'input':
      return `${pad}<input class="${cls}" type="text" placeholder="${esc(p.placeholder ?? '')}">`;
    case 'image':
      if (!p.src) return `${pad}<div class="${cls} c-placeholder" role="img" aria-label="${esc(p.alt ?? 'Gambar')}">${esc(p.alt ?? 'Gambar')}</div>`;
      return `${pad}<img class="${cls}" src="${esc(p.src)}" alt="${esc(p.alt ?? '')}">`;
    default: {
      const tag = { card: 'section', form: 'form', navbar: 'nav', sidebar: 'aside' }[node.type];
      const attrs = node.type === 'form' ? ' action="#"' : '';
      const inner = (node.children || []).map((c) => htmlFor(c, indent + 1)).join('\n');
      return `${pad}<${tag} class="${cls}"${attrs}>${inner ? '\n' + inner + '\n' + pad : ''}</${tag}>`;
    }
  }
}

function allNodes(list) {
  return list.flatMap((n) => [n, ...(n.children ? allNodes(n.children) : [])]);
}

// Menghasilkan index.html dan styles.css dari blueprint yang sudah tervalidasi.
export function generateFiles(bp) {
  const css = [
    `:root{--accent:${bp.theme.accent}}`,
    '*{box-sizing:border-box}',
    `body{margin:0;font-family:${FONTS[bp.theme.font]};background:#0b0d10;color:#e5e7eb}`,
    `.app{max-width:${bp.theme.maxWidth}px;margin:0 auto;padding:16px;display:flex;flex-direction:column;gap:16px}`,
    '.c-button{background:var(--accent);border:0;cursor:pointer;font:inherit;font-weight:600}',
    '.c-text{margin:0}',
    '.c-input{font:inherit;color:#e5e7eb;background:#0f1116;border:1px solid #2c313a;padding:10px;border-radius:8px}',
    '.c-image{display:block;max-width:100%;height:auto}',
    '.c-placeholder{min-height:120px;display:grid;place-items:center;background:#1d2026;color:#8b93a1}',
    '.c-card,.c-form,.c-sidebar,.c-navbar{margin:0}',
    ...allNodes(bp.components).map(ruleFor).filter(Boolean),
  ].join('\n') + '\n';

  const body = bp.components.map((c) => htmlFor(c, 2)).join('\n');
  const html = [
    '<!DOCTYPE html>',
    '<html lang="id">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    `  <title>${esc(bp.name)}</title>`,
    '  <link rel="stylesheet" href="styles.css">',
    '</head>',
    '<body>',
    '  <main class="app">',
    body ? body + '\n' : '',
    '  </main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');

  return new Map([['index.html', html], ['styles.css', css]]);
}

// Laporan validasi dengan mesin validasi yang sama dengan Code Splitter.
export function buildReport(files) {
  const map = new Map(files);
  const integrity = { ok: true, detail: 'dihasilkan dari desain visual' };
  const checks = validateProject({
    files: map,
    snapshot: new Map(files),
    notes: [],
    integrity,
    analysis: analyzeText(new Map(files)),
  });
  const counts = { PASSED: 0, WARNING: 0, ERROR: 0, INFO: 0, UNSUPPORTED: 0 };
  for (const c of checks) counts[c.lvl] = (counts[c.lvl] || 0) + 1;
  return { checks, counts, ok: counts.ERROR === 0 };
}

// ---------- template ----------

export const TEMPLATES = {
  blank: {
    label: 'Aplikasi Kosong',
    blueprint: {
      name: 'Aplikasi Saya',
      theme: { ...THEME_DEFAULT },
      components: [{ id: 'hello', type: 'text', props: { text: 'Mulai susun aplikasi Anda' } }],
    },
  },
  landing: {
    label: 'Landing Page',
    blueprint: {
      name: 'Landing Page',
      theme: { ...THEME_DEFAULT },
      components: [
        { id: 'nav', type: 'navbar', props: { ...TYPES.navbar.defaults }, children: [
          { id: 'brand', type: 'text', props: { text: 'Brand Anda', size: 18 } },
          { id: 'cta', type: 'button', props: { text: 'Mulai', width: 30 } },
        ] },
        { id: 'hero', type: 'text', props: { text: 'Bangun aplikasi dari kode Anda', size: 36 } },
        { id: 'sub', type: 'text', props: { text: 'Pisahkan, periksa, lalu terbitkan dalam beberapa menit.', size: 16 } },
        { id: 'go', type: 'button', props: { text: 'Coba Gratis', width: 40, align: 'center' } },
      ],
    },
  },
  login: {
    label: 'Form Login',
    blueprint: {
      name: 'Masuk',
      theme: { ...THEME_DEFAULT },
      components: [
        { id: 'box', type: 'card', props: { ...TYPES.card.defaults, width: 60 }, children: [
          { id: 'title', type: 'text', props: { text: 'Masuk', size: 22 } },
          { id: 'mail', type: 'input', props: { placeholder: 'Email', width: 100 } },
          { id: 'pass', type: 'input', props: { placeholder: 'Password', width: 100 } },
          { id: 'login', type: 'button', props: { text: 'Masuk', width: 100 } },
        ] },
      ],
    },
  },
  dashboard: {
    label: 'Dashboard',
    blueprint: {
      name: 'Dashboard',
      theme: { ...THEME_DEFAULT },
      components: [
        { id: 'side', type: 'sidebar', props: { ...TYPES.sidebar.defaults }, children: [
          { id: 's1', type: 'text', props: { text: 'Ringkasan' } },
          { id: 's2', type: 'text', props: { text: 'Proyek' } },
          { id: 's3', type: 'text', props: { text: 'Pengaturan' } },
        ] },
        { id: 'stat', type: 'card', props: { ...TYPES.card.defaults }, children: [
          { id: 'statlabel', type: 'text', props: { text: 'Total proyek' } },
          { id: 'statval', type: 'text', props: { text: '0', size: 32 } },
        ] },
      ],
    },
  },
};

export function templateBlueprint(key) {
  const t = TEMPLATES[key];
  if (!t) return null;
  // Salinan dalam: mengubah hasilnya tidak mengubah templat asli.
  return JSON.parse(JSON.stringify(t.blueprint));
}

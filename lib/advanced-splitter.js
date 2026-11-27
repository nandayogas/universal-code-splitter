// Advanced Code Splitter (PRO): batch processing, aturan pemisahan kustom,
// analisis dependency/import-export, generator struktur folder, dan penamaan file otomatis.
// Fungsi murni: tidak menyentuh database atau jaringan.

import { splitProject, checkIntegrity, detectLanguage, safePath, resolvePath, MAX_BYTES } from './splitter.js';

export const MAX_BATCH_ITEMS = 20;
export const MAX_RULES = 50;

// --- Batch processing ------------------------------------------------------

/**
 * Memproses banyak sumber sekaligus. Setiap item diperlakukan sendiri:
 * kegagalan satu item tidak menghentikan item lain.
 * items: [{ name: string, text: string }]
 * Mengembalikan [{ name, ok, error?, mode?, files?: [{path, lang, bytes}], integrity? }]
 */
export function batchSplit(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Daftar sumber kosong.');
  }
  if (items.length > MAX_BATCH_ITEMS) {
    throw new Error(`Maksimal ${MAX_BATCH_ITEMS} sumber per batch.`);
  }
  return items.map((it) => {
    const name = typeof it?.name === 'string' ? it.name : '';
    const text = typeof it?.text === 'string' ? it.text : null;
    if (!name || text === null) {
      return { name, ok: false, error: 'Nama atau isi file tidak valid.' };
    }
    if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) {
      return { name, ok: false, error: 'File terlalu besar (maksimal 2 MB).' };
    }
    try {
      const origMap = new Map([[name, text]]);
      const sp = splitProject(origMap);
      const integrity = checkIntegrity(origMap, sp.files, sp.mode);
      return {
        name,
        ok: integrity.ok,
        mode: sp.mode,
        notes: sp.notes,
        integrity: integrity.detail,
        files: [...sp.files.entries()].map(([path, content]) => ({
          path,
          lang: detectLanguage(path, content),
          bytes: Buffer.byteLength(content, 'utf8'),
        })),
      };
    } catch (err) {
      return { name, ok: false, error: 'Gagal memproses: ' + (err?.message || 'kesalahan tidak diketahui') };
    }
  });
}

// --- Penamaan file otomatis -----------------------------------------------

const LANG_EXT = {
  HTML: 'html', CSS: 'css', SCSS: 'scss', JavaScript: 'js', JSX: 'jsx', TypeScript: 'ts', TSX: 'tsx',
  Python: 'py', Java: 'java', C: 'c', 'C++': 'cpp', 'C#': 'cs', Go: 'go', Rust: 'rs', Ruby: 'rb',
  PHP: 'php', JSON: 'json', SQL: 'sql', Markdown: 'md', YAML: 'yaml', TOML: 'toml',
};

/** Mengubah nama menjadi kebab-case aman, dengan ekstensi sesuai bahasa jika belum ada. */
export function suggestName(rawName, text = '') {
  const path = String(rawName || 'file').replace(/\\/g, '/');
  const slash = path.lastIndexOf('/');
  const dir = slash >= 0 ? path.slice(0, slash + 1) : '';
  const base = slash >= 0 ? path.slice(slash + 1) : path;
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const hadExt = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';

  const cleanStem = stem
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'file';

  let ext = hadExt;
  if (!ext) {
    const lang = detectLanguage(base, text);
    ext = LANG_EXT[lang] || 'txt';
  }
  return safePath(dir + cleanStem + '.' + ext) || ('file.' + ext);
}

// --- Aturan pemisahan kustom ----------------------------------------------

/** Mengubah pola berisi * dan ** menjadi RegExp. Pola selalu dicocokkan dari awal sampai akhir path. */
export function globToRegExp(pattern) {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        re += '.*';
        i++;
        if (pattern[i + 1] === '/') i++;
      } else {
        re += '[^/]*';
      }
    } else if ('.+?^${}()|[]\\'.includes(c)) {
      re += '\\' + c;
    } else {
      re += c;
    }
  }
  return new RegExp('^' + re + '$');
}

/**
 * Aturan: { match: "src/**\/*.js", moveTo: "app/", rename: "{name}.min.{ext}" }
 *   - match: pola path (wajib)
 *   - moveTo: folder tujuan (opsional, harus aman)
 *   - rename: pola nama baru dengan {name} (nama tanpa ekstensi) dan {ext} (ekstensi)
 * Aturan diterapkan berurutan; file cocok dengan aturan pertama yang sesuai saja.
 * Mengembalikan { files: Map, moved: [{from, to, rule}], errors: [string] }.
 */
export function applyRules(files, rules) {
  if (!Array.isArray(rules)) throw new Error('Aturan harus berupa daftar.');
  if (rules.length > MAX_RULES) throw new Error(`Maksimal ${MAX_RULES} aturan.`);

  const compiled = rules.map((r, idx) => {
    if (typeof r?.match !== 'string' || !r.match.trim()) {
      throw new Error(`Aturan #${idx + 1}: pola (match) wajib diisi.`);
    }
    if (r.moveTo !== undefined && r.moveTo !== '' && !safePath((r.moveTo.replace(/\/+$/, '') || '.') + '/x')) {
      throw new Error(`Aturan #${idx + 1}: folder tujuan tidak aman.`);
    }
    if (r.rename !== undefined && typeof r.rename !== 'string') {
      throw new Error(`Aturan #${idx + 1}: pola rename harus teks.`);
    }
    return { ...r, idx, re: globToRegExp(r.match.trim()) };
  });

  const out = new Map();
  const moved = [];
  const errors = [];

  for (const [path, content] of files) {
    const rule = compiled.find((r) => r.re.test(path));
    let target = path;
    if (rule) {
      const slash = path.lastIndexOf('/');
      const dir = slash >= 0 ? path.slice(0, slash + 1) : '';
      const base = slash >= 0 ? path.slice(slash + 1) : path;
      const dot = base.lastIndexOf('.');
      const stem = dot > 0 ? base.slice(0, dot) : base;
      const ext = dot > 0 ? base.slice(dot + 1) : '';

      const newName = rule.rename
        ? rule.rename.replaceAll('{name}', stem).replaceAll('{ext}', ext)
        : base;
      const newDir = rule.moveTo !== undefined && rule.moveTo !== ''
        ? rule.moveTo.replace(/^\/+|\/+$/g, '') + '/'
        : dir;
      target = safePath(newDir + newName) || '';
      if (!target) {
        errors.push(`${path}: hasil aturan #${rule.idx + 1} tidak aman, file dibiarkan di tempatnya.`);
        target = path;
      }
    }
    if (out.has(target)) {
      // Bentrok dengan file yang sudah ditempatkan: pakai path asli bila kosong, jika tidak beri akhiran -n.
      errors.push(`${target}: bentrok nama dengan file lain.`);
      target = out.has(path) ? uniqueIn(out, path) : path;
    }
    out.set(target, content);
    if (rule && target !== path) moved.push({ from: path, to: target, rule: rule.idx + 1 });
  }
  return { files: out, moved, errors };
}

function uniqueIn(map, p) {
  const slash = p.lastIndexOf('/');
  const dot = p.lastIndexOf('.');
  const hasExt = dot > slash;
  const base = hasExt ? p.slice(0, dot) : p;
  const ext = hasExt ? p.slice(dot) : '';
  let i = 2;
  while (map.has(`${base}-${i}${ext}`)) i++;
  return `${base}-${i}${ext}`;
}

// --- Analisis dependency dan import/export --------------------------------

// Hanya file relatif yang dilacak. Impor paket npm/URL diabaikan dan dicatat sebagai eksternal.
const JS_IMPORT = [
  /\bimport\s+(?:[\w*{}\s,$]+\s+from\s+)?(['"])([^'"]+)\1/g,
  /\bexport\s+(?:[\w*{}\s,$]+\s+)?from\s+(['"])([^'"]+)\1/g,
  /\brequire\(\s*(['"])([^'"]+)\1\s*\)/g,
  /\bimport\(\s*(['"])([^'"]+)\1\s*\)/g,
];
const JS_EXPORT_NAMED = /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g;

const JS_EXTS = /\.(?:m?js|cjs|jsx|ts|tsx)$/i;
const RESOLVE_EXT = ['', '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '/index.js', '/index.ts', '/index.jsx', '/index.tsx'];

function isRelative(spec) {
  return spec.startsWith('./') || spec.startsWith('../');
}

/**
 * Membangun graf dependency dari file-file yang diberikan.
 * Mengembalikan:
 *   nodes:      [{ id, lang, exports: [names] }]
 *   edges:      [{ from, to, spec }]           impor relatif yang berhasil diselesaikan
 *   unresolved: [{ from, spec }]               impor relatif yang tidak ada filenya
 *   external:   [{ from, spec }]               paket npm atau URL
 *   orphans:    [path]                         file yang tidak diimpor siapa pun dan bukan entry point
 *   cycles:     [[path, ...]]                  siklus dependency yang ditemukan
 */
export function analyzeDependencies(files) {
  const paths = new Set(files.keys());
  const nodes = [];
  const edges = [];
  const unresolved = [];
  const external = [];

  for (const [path, text] of files) {
    const exportsList = [];
    if (JS_EXTS.test(path)) {
      for (const m of text.matchAll(JS_EXPORT_NAMED)) exportsList.push(m[1]);
    }
    nodes.push({ id: path, lang: detectLanguage(path, text), exports: exportsList });

    if (!JS_EXTS.test(path) && !/\.css$/i.test(path)) continue;

    const specs = new Set();
    for (const re of JS_IMPORT) {
      for (const m of text.matchAll(re)) specs.add(m[2]);
    }
    for (const spec of specs) {
      if (!isRelative(spec)) {
        external.push({ from: path, spec });
        continue;
      }
      const base = resolvePath(path, spec);
      const hit = base === null ? null : RESOLVE_EXT.map((e) => base + e).find((p) => paths.has(p));
      if (hit) edges.push({ from: path, to: hit, spec });
      else unresolved.push({ from: path, spec });
    }
  }

  const imported = new Set(edges.map((e) => e.to));
  const importsOut = new Map();
  for (const e of edges) {
    if (!importsOut.has(e.from)) importsOut.set(e.from, []);
    importsOut.get(e.from).push(e.to);
  }
  const orphans = [...paths].filter((p) => !imported.has(p) && (JS_EXTS.test(p) || /\.css$/i.test(p))
    && !/^(index|main|app|server)\.[mc]?[jt]sx?$/i.test(p.split('/').pop()));

  return {
    nodes,
    edges,
    unresolved,
    external,
    orphans,
    cycles: findCycles(importsOut),
  };
}

// DFS sederhana untuk mendeteksi siklus. Setiap siklus dilaporkan sekali.
function findCycles(adj) {
  const cycles = [];
  const seen = new Set();
  const state = new Map();
  const stack = [];

  function visit(node) {
    state.set(node, 1);
    stack.push(node);
    for (const next of adj.get(node) || []) {
      if (state.get(next) === 1) {
        const i = stack.indexOf(next);
        const cyc = stack.slice(i);
        const key = [...cyc].sort().join('|');
        if (!seen.has(key)) {
          seen.add(key);
          cycles.push([...cyc, next]);
        }
      } else if (!state.get(next)) {
        visit(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  }

  for (const node of adj.keys()) {
    if (!state.get(node)) visit(node);
  }
  return cycles;
}

// --- Struktur folder ------------------------------------------------------

/**
 * Mengubah daftar path menjadi pohon bertingkat untuk pratinjau.
 * Node: { name, path, type: 'dir'|'file', children? }
 */
export function buildTree(paths) {
  const root = { name: '', path: '', type: 'dir', children: [] };
  const sorted = [...paths].sort();
  for (const p of sorted) {
    const parts = p.split('/');
    let cur = root;
    let acc = '';
    parts.forEach((part, i) => {
      acc = acc ? acc + '/' + part : part;
      const last = i === parts.length - 1;
      let child = cur.children.find((c) => c.name === part);
      if (!child) {
        child = last
          ? { name: part, path: acc, type: 'file' }
          : { name: part, path: acc, type: 'dir', children: [] };
        cur.children.push(child);
      }
      cur = child;
    });
  }
  const sortNode = (n) => {
    if (!n.children) return;
    n.children.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
    n.children.forEach(sortNode);
  };
  sortNode(root);
  return root.children;
}

/** Ringkasan folder: jumlah file per folder tingkat teratas. */
export function folderSummary(paths) {
  const counts = new Map();
  for (const p of paths) {
    const top = p.includes('/') ? p.split('/')[0] + '/' : '(root)';
    counts.set(top, (counts.get(top) || 0) + 1);
  }
  return [...counts.entries()].map(([folder, files]) => ({ folder, files }))
    .sort((a, b) => a.folder.localeCompare(b.folder));
}

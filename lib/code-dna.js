// CODE DNA: analisis statis proyek. Fungsi murni: tidak menyentuh database atau jaringan.
// Semua node dan hubungan berasal dari isi berkas. Tidak ada runtime trace.
// Parser berbasis pola (regex) dengan penghapusan komentar, jadi hasilnya perkiraan.
// Bahasa tanpa parser ditandai "belum didukung" dan tidak ikut dianalisis.

export const DNA_LIMITS = { maxFiles: 500, maxTotalChars: 4_000_000, maxFileChars: 400_000 };

export const SCORE_RULES = [
  { key: 'broken', label: 'Referensi rusak', per: 5, max: 30 },
  { key: 'cycles', label: 'Dependency sirkular', per: 5, max: 15 },
  { key: 'orphans', label: 'File yatim (tidak diimpor siapa pun)', per: 2, max: 15 },
  { key: 'unusedImports', label: 'Import tidak terpakai', per: 1, max: 15 },
  { key: 'unusedFunctions', label: 'Fungsi tidak terpakai', per: 1, max: 10 },
  { key: 'duplicates', label: 'Blok kode duplikat', per: 1, max: 15 },
  { key: 'complex', label: 'File kompleks', per: 3, max: 10 },
  { key: 'missingDeps', label: 'Dependency dipakai tapi tidak dideklarasi', per: 2, max: 10 },
];

export const COMPLEX_RULES = { lines: 400, functions: 30, imports: 15 };

const EXT_LANG = {
  '.js': 'js', '.jsx': 'js', '.mjs': 'js', '.cjs': 'js',
  '.ts': 'ts', '.tsx': 'ts',
  '.html': 'html', '.htm': 'html',
  '.css': 'css',
  '.py': 'py',
  '.json': 'json', '.md': 'md',
};
const ANALYZED = new Set(['js', 'ts', 'html', 'css', 'py']);
const CODE_LANGS = new Set(['js', 'ts']);
const RESOLVE_EXTS = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json', '.css', '.html'];
const INDEX_EXTS = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'];
const ORPHAN_EXCLUDE = /(^|\/)(package(-lock)?\.json|README[^/]*|LICENSE[^/]*|\.gitignore|\.env[^/]*|[^/]*\.md|[^/]*\.config\.(js|mjs|cjs|ts)|next\.config\.js)$/i;
const ENTRY_NAMES = /(^|\/)(index|main|app|server)\.(html|js|jsx|ts|tsx|mjs|cjs|py)$/i;

function langOf(path) {
  const m = /\.[^./]+$/.exec(path);
  return m ? (EXT_LANG[m[0].toLowerCase()] || 'other') : 'other';
}

// Menormalkan path relatif. Mengembalikan null jika keluar dari root proyek.
export function normPath(p) {
  const out = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (!out.length) return null;
      out.pop();
    } else out.push(seg);
  }
  return out.join('/');
}

function dirOf(p) {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
}

function joinRel(dir, spec) {
  return normPath((dir ? dir + '/' : '') + spec);
}

// ---------- penghapusan komentar (menjaga nomor baris) ----------

function stripJs(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') { out += ' '; i++; }
      continue;
    }
    if (c === '/' && d === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { out += src[i] === '\n' ? '\n' : ' '; i++; }
      if (i < n) { out += '  '; i += 2; }
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      out += c;
      i++;
      while (i < n && src[i] !== c) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] ?? ''); i += 2; continue; }
        if (src[i] === '\n' && c !== '`') break;
        out += src[i];
        i++;
      }
      if (i < n && src[i] === c) { out += c; i++; }
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function stripPy(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '#') {
      while (i < n && src[i] !== '\n') { out += ' '; i++; }
      continue;
    }
    if (c === '"' || c === "'") {
      out += c;
      i++;
      while (i < n && src[i] !== c && src[i] !== '\n') {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] ?? ''); i += 2; continue; }
        out += src[i];
        i++;
      }
      if (i < n && src[i] === c) { out += c; i++; }
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function stripCss(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

function stripHtml(src) {
  return src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}

function lineOf(src, idx) {
  let line = 1;
  for (let i = 0; i < idx; i++) if (src.charCodeAt(i) === 10) line++;
  return line;
}

// ---------- ekstraksi JS / TS ----------

// Mengurai klausa import: "React, { a, b as c }", "* as ns", "{ x }", atau "def".
function parseClause(clause) {
  const c = clause.trim();
  const res = { def: null, ns: null, named: [] };
  if (!c) return res;
  const braceAt = c.indexOf('{');
  const head = (braceAt >= 0 ? c.slice(0, braceAt) : c).replace(/,\s*$/, '').trim();
  if (head.startsWith('*')) {
    const m = /\*\s*as\s+([A-Za-z_$][\w$]*)/.exec(head);
    if (m) res.ns = m[1];
  } else if (head && /^[A-Za-z_$][\w$]*$/.test(head)) {
    res.def = head;
  }
  if (braceAt >= 0) {
    const inner = c.slice(braceAt + 1, c.indexOf('}', braceAt) >= 0 ? c.indexOf('}', braceAt) : undefined);
    for (const part of inner.split(',')) {
      const t = part.trim();
      if (!t) continue;
      const m = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(t);
      if (m) res.named.push({ imported: m[1], local: m[2] || m[1] });
    }
  }
  return res;
}

function extractJs(stripped, src) {
  const imports = [];
  const edges = [];
  const exportsNamed = new Set();
  const exportNames = { star: false, names: [] };
  const declared = [];

  const add = (spec, kind, idx, clause) => {
    imports.push({ spec, kind, line: lineOf(stripped, idx), ...(clause !== undefined ? { clause: parseClause(clause) } : {}) });
  };

  for (const m of stripped.matchAll(/\bimport\s+([\w*\s{},$]*?)\s*from\s*['"]([^'"\n]+)['"]/g)) {
    add(m[2], 'import', m.index, m[1]);
  }
  for (const m of stripped.matchAll(/\bimport\s*['"]([^'"\n]+)['"]/g)) {
    add(m[1], 'import', m.index, '');
  }
  for (const m of stripped.matchAll(/\bexport\s+([\w*\s{},$]*?)\s*from\s*['"]([^'"\n]+)['"]/g)) {
    const clause = parseClause(m[1]);
    if (/^\s*\*/.test(m[1])) exportNames.star = true;
    for (const nm of clause.named) exportNames.names.push(nm.local);
    if (clause.def) exportNames.names.push(clause.def);
    add(m[2], 'reexport', m.index, undefined);
  }
  for (const m of stripped.matchAll(/\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g)) add(m[1], 'require', m.index);
  for (const m of stripped.matchAll(/\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g)) add(m[1], 'dynamic', m.index);

  for (const m of stripped.matchAll(/\bexport\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) {
    exportsNamed.add(m[1]);
  }
  if (/\bexport\s+default\b/.test(stripped)) exportsNamed.add('default');
  for (const m of stripped.matchAll(/\bexport\s*\{([^}]*)\}(?!\s*from)/g)) {
    for (const part of m[1].split(',')) {
      const t = part.trim();
      if (!t) continue;
      const mm = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(t);
      if (mm) exportsNamed.add(mm[2] || mm[1]);
    }
  }
  if (/\bexport\s+\*/.test(stripped)) exportNames.star = true;
  for (const n of exportNames.names) exportsNamed.add(n);

  for (const m of stripped.matchAll(/\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g)) {
    declared.push({ name: m[1], line: lineOf(stripped, m.index), kind: 'function' });
  }
  for (const m of stripped.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g)) {
    declared.push({ name: m[1], line: lineOf(stripped, m.index), kind: 'function' });
  }

  return { imports, exports: [...exportsNamed].sort(), exportStar: exportNames.star, declared, src };
}

// Menyelesaikan spesifier JS/TS relatif. Mengembalikan { kind, target?, pkg? }.
function resolveJs(fromPath, spec, files) {
  if (!spec.startsWith('.') && !spec.startsWith('/')) {
    if (spec.startsWith('@/') || spec.startsWith('~/')) return { kind: 'alias' };
    const parts = spec.split('/');
    const pkg = spec.startsWith('@') && parts.length > 1 ? parts[0] + '/' + parts[1] : parts[0];
    return { kind: 'external', pkg };
  }
  const base = normPath((spec.startsWith('/') ? '' : dirOf(fromPath) + '/') + spec.replace(/^\//, ''));
  if (base === null) return { kind: 'broken' };
  const cands = [];
  for (const ext of RESOLVE_EXTS) cands.push(base + ext);
  for (const ext of INDEX_EXTS) cands.push(base + '/index' + ext);
  if (base.endsWith('.js')) {
    const stem = base.slice(0, -3);
    cands.push(stem + '.ts', stem + '.tsx');
  }
  for (const c of cands) if (files.has(c)) return { kind: 'local', target: c };
  return { kind: 'broken' };
}

// ---------- HTML, CSS, Python ----------

function extractHtml(stripped) {
  const refs = [];
  const tagRe = /<(script|link|img|a|source|video|audio|iframe)\b[^>]*>/gi;
  for (const m of stripped.matchAll(tagRe)) {
    const tag = m[0];
    const attr = /\b(src|href)\s*=\s*["']([^"']*)["']/i.exec(tag);
    if (!attr) continue;
    if (m[1].toLowerCase() === 'link' && !/\bstylesheet\b/i.test(tag) && !/\bicon\b/i.test(tag)) continue;
    refs.push({ spec: attr[2], kind: 'html', line: lineOf(stripped, m.index) });
  }
  return refs;
}

function extractCss(stripped) {
  const refs = [];
  for (const m of stripped.matchAll(/@import\s+(?:url\(\s*)?["']?([^"'()\s;]+)["']?/g)) {
    refs.push({ spec: m[1], kind: 'css', line: lineOf(stripped, m.index) });
  }
  for (const m of stripped.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/g)) {
    refs.push({ spec: m[1], kind: 'asset', line: lineOf(stripped, m.index) });
  }
  return refs;
}

function extractPy(stripped) {
  const imports = [];
  for (const m of stripped.matchAll(/^[ \t]*import\s+([\w.,\s]+?)(?:\s+as\s+\w+)?[ \t]*$/gm)) {
    for (const part of m[1].split(',')) {
      const mod = part.trim().split(/\s+/)[0];
      if (mod) imports.push({ module: mod, level: 0, kind: 'import', line: lineOf(stripped, m.index) });
    }
  }
  for (const m of stripped.matchAll(/^[ \t]*from\s+(\.*)([\w.]*)\s+import\s+/gm)) {
    imports.push({ module: m[2], level: m[1].length, kind: 'import', line: lineOf(stripped, m.index) });
  }
  return imports;
}

function resolvePy(fromPath, mod, level, files) {
  let base;
  if (level > 0) {
    let dir = dirOf(fromPath);
    for (let i = 1; i < level; i++) dir = dirOf(dir);
    base = normPath((dir ? dir + '/' : '') + mod.replace(/\./g, '/'));
  } else {
    base = normPath(mod.replace(/\./g, '/'));
  }
  if (base === null) return { kind: 'broken' };
  if (base === '') return { kind: 'broken' };
  for (const c of [base + '.py', base + '/__init__.py']) if (files.has(c)) return { kind: 'local', target: c };
  if (level === 0) {
    const top = mod.split('.')[0];
    const topLocal = files.has(top + '.py') || files.has(top + '/__init__.py') || files.has(top);
    if (!topLocal) return { kind: 'external', pkg: top };
  }
  return { kind: 'broken' };
}

// ---------- analisis utama ----------

function toMap(input) {
  if (input instanceof Map) return new Map(input);
  return new Map(input);
}

function tarjan(nodes, adj) {
  let index = 0;
  const idx = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  const comps = [];
  const strong = (v) => {
    idx.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) || []) {
      if (!idx.has(w)) {
        strong(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v), idx.get(w)));
      }
    }
    if (low.get(v) === idx.get(v)) {
      const comp = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      comps.push(comp);
    }
  };
  for (const v of nodes) if (!idx.has(v)) strong(v);
  return comps;
}

function duplicateBlocks(files) {
  const WIN = 6;
  const MIN_LEN = 8;
  const map = new Map();
  let windows = 0;
  for (const [path, info] of files) {
    if (!info.codeText) continue;
    const rows = [];
    info.codeText.split('\n').forEach((raw, i) => {
      const t = raw.replace(/\s+/g, ' ').trim();
      if (t.length >= MIN_LEN && !/^[\])};,]+$/.test(t)) rows.push({ t, line: i + 1 });
    });
    for (let i = 0; i + WIN <= rows.length && windows < 200000; i++, windows++) {
      const key = rows.slice(i, i + WIN).map((r) => r.t).join('\n');
      const list = map.get(key) || [];
      list.push({ file: path, line: rows[i].line });
      map.set(key, list);
    }
  }
  const groups = [];
  for (const [key, locs] of map) {
    if (locs.length < 2) continue;
    groups.push({ lines: WIN, sample: key.split('\n')[0].slice(0, 120), locations: locs.slice(0, 20), count: locs.length });
  }
  groups.sort((a, b) => b.count - a.count);
  return groups;
}

export function analyzeProject(input) {
  const files = toMap(input);
  const notes = [];
  if (files.size === 0) return { ok: false, error: 'Proyek kosong.' };

  // Ringkas dan periksa batas
  let total = 0;
  for (const [p, c] of files) {
    if (typeof c !== 'string') return { ok: false, error: 'Isi berkas harus teks: ' + p };
    total += c.length;
  }
  if (files.size > DNA_LIMITS.maxFiles) return { ok: false, error: `Maksimal ${DNA_LIMITS.maxFiles} berkas.` };
  if (total > DNA_LIMITS.maxTotalChars) return { ok: false, error: 'Total isi melebihi batas analisis.' };

  const paths = new Set(files.keys());
  const info = new Map();
  const unsupported = [];

  for (const [path, content] of files) {
    const lang = langOf(path);
    const rec = { path, lang, lines: content.split('\n').length, supported: ANALYZED.has(lang) || lang === 'json' || lang === 'md', imports: [], exports: [], declared: [], refs: [], codeText: null };
    if (!ANALYZED.has(lang)) {
      if (lang === 'other') unsupported.push(path);
      info.set(path, rec);
      continue;
    }
    if (lang === 'js' || lang === 'ts') {
      const code = stripJs(content);
      const ex = extractJs(code, content);
      rec.imports = ex.imports;
      rec.exports = ex.exports;
      rec.exportStar = ex.exportStar;
      rec.declared = ex.declared;
      rec.codeText = code;
    } else if (lang === 'html') {
      rec.codeText = stripHtml(content);
      rec.refs = extractHtml(rec.codeText);
    } else if (lang === 'css') {
      rec.codeText = stripCss(content);
      rec.refs = extractCss(rec.codeText);
    } else if (lang === 'py') {
      rec.codeText = stripPy(content);
      rec.imports = extractPy(rec.codeText);
    }
    info.set(path, rec);
  }
  for (const p of unsupported) notes.push(`${p}: bahasa belum didukung parser (dilewati dari analisis impor).`);

  // Hitung kemunculan identifier untuk unused import/function
  const globalIdent = new Map();
  for (const rec of info.values()) {
    if (!rec.codeText) continue;
    const local = new Map();
    for (const m of rec.codeText.matchAll(/[A-Za-z_$][\w$]*/g)) local.set(m[0], (local.get(m[0]) || 0) + 1);
    rec.identCounts = local;
    for (const [k, v] of local) globalIdent.set(k, (globalIdent.get(k) || 0) + v);
  }

  // Edges, referensi rusak, dan dependency eksternal
  const edges = [];
  const broken = [];
  const externalUsed = new Map(); // pkg -> Set(file)
  const addExternal = (pkg, file) => {
    if (!externalUsed.has(pkg)) externalUsed.set(pkg, new Set());
    externalUsed.get(pkg).add(file);
  };

  for (const rec of info.values()) {
    if (rec.lang === 'js' || rec.lang === 'ts') {
      for (const im of rec.imports) {
        const r = resolveJs(rec.path, im.spec, paths);
        if (r.kind === 'local') {
          edges.push({ from: rec.path, to: r.target, kind: im.kind, line: im.line });
          const target = info.get(r.target);
          if (im.clause && target && (target.lang === 'js' || target.lang === 'ts') && !target.exportStar) {
            for (const nm of im.clause.named) {
              if (!target.exports.includes(nm.imported)) {
                broken.push({ file: rec.path, line: im.line, kind: 'named-import', target: r.target, detail: `${nm.imported} tidak diekspor oleh ${r.target}` });
              }
            }
          }
        } else if (r.kind === 'external') {
          addExternal(r.pkg, rec.path);
        } else if (r.kind === 'broken') {
          broken.push({ file: rec.path, line: im.line, kind: 'import', target: im.spec, detail: `Tidak ditemukan: ${im.spec}` });
        } else {
          notes.push(`${rec.path}:${im.line}: alias "${im.spec}" tidak diselesaikan (tanpa konfigurasi tsconfig).`);
        }
      }
    } else if (rec.lang === 'py') {
      for (const im of rec.imports) {
        const r = resolvePy(rec.path, im.module, im.level, paths);
        if (r.kind === 'local') edges.push({ from: rec.path, to: r.target, kind: 'import', line: im.line });
        else if (r.kind === 'external') addExternal(r.pkg, rec.path);
        else broken.push({ file: rec.path, line: im.line, kind: 'import', target: im.module, detail: `Modul tidak ditemukan: ${im.module}` });
      }
    } else if (rec.lang === 'html' || rec.lang === 'css') {
      for (const ref of rec.refs) {
        const s = ref.spec.split('#')[0].split('?')[0];
        if (!s || /^(https?:|\/\/|data:|mailto:|tel:|javascript:)/i.test(s) || s.startsWith('#')) continue;
        const target = normPath(s.startsWith('/') ? s.slice(1) : (dirOf(rec.path) ? dirOf(rec.path) + '/' : '') + s);
        const cand = target !== null && paths.has(target) ? target : (target !== null && paths.has(target + 'index.html') ? target + 'index.html' : null);
        if (cand) {
          if (ref.kind !== 'asset') edges.push({ from: rec.path, to: cand, kind: ref.kind, line: ref.line });
        } else if (ref.kind === 'asset' || ref.kind === 'css' || ref.kind === 'html') {
          broken.push({ file: rec.path, line: ref.line, kind: ref.kind === 'asset' ? 'asset' : ref.kind, target: s, detail: `Berkas tidak ada dalam proyek: ${s}` });
        }
      }
    }
  }

  // Entry point
  const declaredDeps = new Map();
  let pkgJson = null;
  if (info.has('package.json')) {
    try {
      pkgJson = JSON.parse(files.get('package.json'));
      for (const k of Object.keys(pkgJson.dependencies || {})) declaredDeps.set(k, 'dependencies');
      for (const k of Object.keys(pkgJson.devDependencies || {})) declaredDeps.set(k, 'devDependencies');
    } catch {
      notes.push('package.json tidak bisa dibaca sebagai JSON, deklarasi dependency dilewati.');
    }
  }
  const incoming = new Map();
  for (const e of edges) {
    if (!incoming.has(e.to)) incoming.set(e.to, 0);
    incoming.set(e.to, incoming.get(e.to) + 1);
  }
  const entries = [];
  const pkgEntries = [];
  if (pkgJson) {
    for (const f of [pkgJson.main, pkgJson.module, pkgJson.bin && (typeof pkgJson.bin === 'string' ? pkgJson.bin : null)]) {
      if (typeof f === 'string') {
        const n = normPath(f);
        if (n && paths.has(n)) pkgEntries.push(n);
      }
    }
  }
  for (const p of paths) {
    if (pkgEntries.includes(p)) { entries.push(p); continue; }
    const rec = info.get(p);
    if (rec.lang === 'html' && (/(^|\/)index\.html$/i.test(p))) { entries.push(p); continue; }
    if ((rec.lang === 'js' || rec.lang === 'ts' || rec.lang === 'py') && ENTRY_NAMES.test(p) && !incoming.has(p)) entries.push(p);
  }
  for (const p of pkgEntries) if (!entries.includes(p)) entries.push(p);
  entries.sort();

  // Orphan: file analisis yang tidak diimpor dan bukan entry
  const orphans = [];
  for (const rec of info.values()) {
    if (!ANALYZED.has(rec.lang)) continue;
    if (entries.includes(rec.path) || incoming.has(rec.path) || ORPHAN_EXCLUDE.test(rec.path)) continue;
    orphans.push(rec.path);
  }

  // Cycles: SCC berukuran > 1 atau self-loop
  const adj = new Map();
  for (const p of paths) adj.set(p, []);
  for (const e of edges) adj.get(e.from).push(e.to);
  const cycles = tarjan([...paths], adj)
    .filter((c) => c.length > 1 || (adj.get(c[0]) || []).includes(c[0]))
    .map((c) => c.sort());

  // Unused imports
  const unusedImports = [];
  for (const rec of info.values()) {
    if (!rec.imports || !CODE_LANGS.has(rec.lang) || !rec.identCounts) continue;
    for (const im of rec.imports) {
      if (!im.clause) continue;
      const names = [];
      if (im.clause.def) names.push(im.clause.def);
      if (im.clause.ns) names.push(im.clause.ns);
      for (const nm of im.clause.named) names.push(nm.local);
      for (const nm of names) {
        if ((rec.identCounts.get(nm) || 0) <= 1) unusedImports.push({ file: rec.path, line: im.line, name: nm, from: im.spec });
      }
    }
  }

  // Unused functions (perkiraan): dideklarasi, tidak diekspor, dan namanya hanya muncul sekali di seluruh proyek
  const unusedFunctions = [];
  for (const rec of info.values()) {
    if (!rec.declared || rec.declared.length === 0) continue;
    for (const d of rec.declared) {
      if (rec.exports.includes(d.name)) continue;
      if ((globalIdent.get(d.name) || 0) <= 1) unusedFunctions.push({ file: rec.path, line: d.line, name: d.name, component: /^[A-Z]/.test(d.name) });
    }
  }

  // Complexity
  const complex = [];
  for (const rec of info.values()) {
    if (!ANALYZED.has(rec.lang)) continue;
    const reasons = [];
    if (rec.lines > COMPLEX_RULES.lines) reasons.push(`${rec.lines} baris`);
    const fnCount = rec.declared ? rec.declared.length : 0;
    if (fnCount > COMPLEX_RULES.functions) reasons.push(`${fnCount} fungsi`);
    const impCount = rec.imports ? rec.imports.length : 0;
    if (impCount > COMPLEX_RULES.imports) reasons.push(`${impCount} import`);
    if (reasons.length) complex.push({ file: rec.path, reasons });
  }

  // Dependency eksternal: dipakai vs dideklarasi
  const externals = [...externalUsed.entries()].map(([pkg, set]) => ({ pkg, files: [...set].sort(), declared: declaredDeps.has(pkg) }));
  const missingDeps = pkgJson ? externals.filter((x) => !x.declared).map((x) => x.pkg) : [];
  const unusedDeps = pkgJson ? [...declaredDeps.keys()].filter((k) => !externalUsed.has(k)) : [];

  const duplicates = duplicateBlocks(info);

  // Perkiraan urutan eksekusi: BFS dari setiap entry lewat edge lokal
  const out = new Map();
  for (const e of edges) {
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from).push(e.to);
  }
  const journey = [];
  const seen = new Set();
  for (const entry of entries) {
    const queue = [{ path: entry, depth: 0, via: null }];
    seen.add(entry);
    while (queue.length && journey.length < 300) {
      const cur = queue.shift();
      journey.push(cur);
      for (const nx of out.get(cur.path) || []) {
        if (!seen.has(nx)) {
          seen.add(nx);
          queue.push({ path: nx, depth: cur.depth + 1, via: cur.path });
        }
      }
    }
  }

  const counts = {
    broken: broken.length,
    cycles: cycles.length,
    orphans: orphans.length,
    unusedImports: unusedImports.length,
    unusedFunctions: unusedFunctions.length,
    duplicates: duplicates.length,
    complex: complex.length,
    missingDeps: missingDeps.length,
  };
  const health = scoreHealth(counts);

  const result = {
    ok: true,
    summary: {
      files: files.size,
      analyzed: [...info.values()].filter((r) => ANALYZED.has(r.lang)).length,
      unsupported: unsupported.length,
      edges: edges.length,
      externals: externals.length,
      lines: [...info.values()].reduce((n, r) => n + r.lines, 0),
    },
    nodes: [...info.values()].map((r) => ({
      path: r.path, lang: r.lang, lines: r.lines, supported: r.lang === 'other' ? false : true,
      exports: r.exports || [], functions: (r.declared || []).map((d) => d.name),
      imports: (r.imports || []).length,
    })),
    edges,
    entries,
    orphans,
    cycles,
    broken,
    unusedImports,
    unusedFunctions,
    complex,
    externals,
    missingDeps,
    unusedDeps,
    duplicates: duplicates.slice(0, 50),
    duplicateGroups: duplicates.length,
    journey: journey.slice(0, 300),
    health,
    notes,
    limitations: [
      'Analisis statis berbasis pola. Impor dinamis dengan variabel tidak bisa diikuti.',
      'Alur runtime tidak dipastikan. Urutan eksekusi di atas adalah perkiraan dari graph impor.',
      'Unused function dan unused import bersifat perkiraan: nama yang sama di tempat lain dihitung terpakai.',
      'Bahasa selain JS/TS, HTML, CSS, dan Python belum punya parser: ' + (unsupported.length ? unsupported.length + ' berkas dilewati.' : 'tidak ada di proyek ini.'),
    ],
  };
  return result;
}

// Skor kesehatan: mulai dari 100, setiap indikator dikurangi per temuan sampai batas maksimal.
export function scoreHealth(counts) {
  let score = 100;
  const breakdown = SCORE_RULES.map((r) => {
    const n = counts[r.key] || 0;
    const penalty = Math.min(r.max, n * r.per);
    score -= penalty;
    return { key: r.key, label: r.label, count: n, per: r.per, max: r.max, penalty };
  });
  return { score: Math.max(0, score), breakdown, method: 'Mulai dari 100. Tiap indikator dikurangi jumlah temuan dikali bobot, sampai batas maksimal per indikator. Hanya indikator yang benar-benar diperiksa analisis yang dihitung.' };
}

// Dampak perubahan: file yang secara langsung atau tidak langsung mengimpor file ini.
export function impactOf(result, path) {
  if (!result?.ok) return null;
  const rev = new Map();
  for (const e of result.edges) {
    if (!rev.has(e.to)) rev.set(e.to, []);
    rev.get(e.to).push(e.from);
  }
  const depthOf = new Map([[path, 0]]);
  const queue = [path];
  while (queue.length) {
    const cur = queue.shift();
    for (const importer of rev.get(cur) || []) {
      if (!depthOf.has(importer)) {
        depthOf.set(importer, depthOf.get(cur) + 1);
        queue.push(importer);
      }
    }
  }
  const affected = [...depthOf.entries()].filter(([p]) => p !== path).map(([p, d]) => ({ path: p, depth: d })).sort((a, b) => a.depth - b.depth || a.path.localeCompare(b.path));
  const inSet = new Set(depthOf.keys());
  const relations = result.edges.filter((e) => inSet.has(e.from) && inSet.has(e.to));
  const outgoing = result.edges.filter((e) => e.from === path).map((e) => ({ to: e.to, kind: e.kind, line: e.line }));
  return {
    path,
    affected,
    retest: affected.filter((a) => a.depth <= 2).map((a) => a.path),
    relations: relations.slice(0, 200),
    outgoing,
  };
}

// Jalur terpendek dari satu file ke file lain lewat edge impor. null jika tidak terhubung.
export function tracePath(result, from, to) {
  if (!result?.ok) return null;
  const out = new Map();
  for (const e of result.edges) {
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from).push({ to: e.to, kind: e.kind, line: e.line });
  }
  const prev = new Map([[from, null]]);
  const queue = [from];
  while (queue.length && !prev.has(to)) {
    const cur = queue.shift();
    for (const step of out.get(cur) || []) {
      if (!prev.has(step.to)) {
        prev.set(step.to, { from: cur, kind: step.kind, line: step.line });
        queue.push(step.to);
      }
    }
  }
  if (!prev.has(to)) return null;
  const path = [];
  let cur = to;
  while (cur !== from) {
    const p = prev.get(cur);
    path.unshift({ from: p.from, to: cur, kind: p.kind, line: p.line });
    cur = p.from;
  }
  return path;
}

// Blueprint dokumentasi dalam Markdown. Hanya memuat hal yang dianalisis. Tidak mengarang tujuan file.
export function blueprintMarkdown(result, projectName = 'Proyek') {
  if (!result?.ok) return '';
  const L = [];
  L.push(`# Blueprint: ${projectName}`, '');
  L.push('Dibuat otomatis oleh CODE DNA dari analisis statis. Bagian "perkiraan" tidak dijalankan.', '');
  L.push('## Ringkasan', '');
  L.push(`- Berkas: ${result.summary.files} (dianalisis: ${result.summary.analyzed}, belum didukung: ${result.summary.unsupported})`);
  L.push(`- Baris kode: ${result.summary.lines}`);
  L.push(`- Hubungan impor/referensi: ${result.summary.edges}`);
  L.push(`- Skor kesehatan: ${result.health.score}/100`, '');
  L.push('## Entry point', '');
  L.push(result.entries.length ? result.entries.map((e) => '- `' + e + '`').join('\n') : '- Tidak ditemukan entry yang jelas.', '');
  L.push('## Struktur dan fungsi file', '');
  for (const n of [...result.nodes].sort((a, b) => a.path.localeCompare(b.path))) {
    const ex = n.exports.length ? 'ekspor: ' + n.exports.join(', ') : 'tanpa ekspor bernama';
    const fn = n.functions.length ? '; fungsi: ' + n.functions.slice(0, 15).join(', ') : '';
    const sup = n.supported ? '' : ' (belum didukung parser)';
    L.push(`- \`${n.path}\` (${n.lines} baris)${sup}: ${ex}${fn}`);
  }
  L.push('', '## Hubungan modul', '');
  if (!result.edges.length) L.push('- Tidak ada hubungan impor lokal.');
  for (const e of result.edges.slice(0, 500)) L.push(`- \`${e.from}\` → \`${e.to}\` (${e.kind}, baris ${e.line})`);
  L.push('', '## Dependency eksternal', '');
  if (!result.externals.length) L.push('- Tidak ada.');
  for (const x of result.externals) L.push(`- \`${x.pkg}\`${x.declared ? '' : ' (belum dideklarasi di package.json)'}: dipakai di ${x.files.length} berkas`);
  L.push('', '## Urutan eksekusi (perkiraan)', '');
  if (!result.journey.length) L.push('- Tidak bisa ditentukan.');
  for (const j of result.journey.slice(0, 200)) L.push(`${'  '.repeat(j.depth)}- \`${j.path}\``);
  L.push('', '## Keterbatasan', '');
  for (const l of result.limitations) L.push('- ' + l);
  return L.join('\n') + '\n';
}

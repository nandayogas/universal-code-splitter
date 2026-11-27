export const MAX_BYTES = 2 * 1024 * 1024;

export const EXT = {
  html: 'HTML', htm: 'HTML', css: 'CSS', scss: 'SCSS', sass: 'SASS', less: 'LESS',
  js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JSX', ts: 'TypeScript', tsx: 'TSX',
  vue: 'Vue', svelte: 'Svelte', astro: 'Astro', py: 'Python', java: 'Java', c: 'C', h: 'C',
  cpp: 'C++', cc: 'C++', hpp: 'C++', cs: 'C#', go: 'Go', rs: 'Rust', rb: 'Ruby', php: 'PHP',
  kt: 'Kotlin', swift: 'Swift', dart: 'Dart', r: 'R', scala: 'Scala', pl: 'Perl', lua: 'Lua',
  ex: 'Elixir', exs: 'Elixir', hs: 'Haskell', clj: 'Clojure', sql: 'SQL', graphql: 'GraphQL',
  gql: 'GraphQL', sol: 'Solidity', sh: 'Shell', bash: 'Bash', ps1: 'PowerShell', json: 'JSON',
  xml: 'XML', yaml: 'YAML', yml: 'YAML', toml: 'TOML', md: 'Markdown', txt: 'Plain text',
};

export const WEB = new Set(['HTML', 'CSS', 'JavaScript']);

const SUPPORT = {
  HTML: 'Lengkap: pisah, validasi, pratinjau',
  CSS: 'Parsial: dipratinjau jika dihubungkan dari HTML',
  JavaScript: 'Parsial: berjalan jika dihubungkan dari HTML',
};

export function supportFor(lang) {
  return SUPPORT[lang] || 'Hanya deteksi: disimpan apa adanya';
}

// Tag <style>/<script>/<link rel=stylesheet> yang dibuang saat membandingkan isi.
const STRIP = /<\/?(?:style|script)\b[^>]*>|<link\b[^>]*\brel=["']?stylesheet["']?[^>]*>/gi;
// Penanda pemisah file, mis. "// FILE: src/app.js" atau "# FILE: app.py"
const MARK = /^[ \t]*(?:\/\/|#|<!--|\/\*|--)[ \t]*FILE:[ \t]*(\S+?)[ \t]*(?:-->|\*\/)?[ \t]*$/gm;

export function dirOf(p) {
  return p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '';
}

export function resolvePath(base, ref) {
  const out = [];
  for (const s of (dirOf(base) + ref).split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') {
      if (!out.length) return null;
      out.pop();
    } else out.push(s);
  }
  return out.join('/');
}

export function safePath(p) {
  if (!p) return null;
  p = p.replace(/\\/g, '/');
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p) || /[\x00-\x1f]/.test(p)) return null;
  if (p.split('/').some((s) => s === '' || s === '.' || s === '..')) return null;
  return p;
}

function unique(map, p) {
  if (!map.has(p)) return p;
  const slash = p.lastIndexOf('/');
  const d = p.lastIndexOf('.');
  const hasExt = d > slash;
  const base = hasExt ? p.slice(0, d) : p;
  const ext = hasExt ? p.slice(d) : '';
  let i = 2;
  while (map.has(base + '-' + i + ext)) i++;
  return base + '-' + i + ext;
}

export function detectLanguage(name, text) {
  const base = name.split('/').pop() || '';
  if (/^dockerfile$/i.test(base)) return 'Dockerfile';
  if (/^makefile$/i.test(base)) return 'Makefile';
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
  if (EXT[ext]) return EXT[ext];
  const head = text.slice(0, 2000);
  if (/^\s*<!doctype html|^\s*<html[\s>]/i.test(head)) return 'HTML';
  if (/^#!.*python/.test(head)) return 'Python';
  if (!ext && /<\/?(?:div|section|main|p|h[1-6]|style|script|body|span|button)\b/i.test(head)
    && !/\b(?:import|export|const|let|function|def|class)\b|=>/.test(head)) return 'HTML';
  if (!ext) return detectByContent(text);
  return 'Plain text';
}

// Deteksi dari isi untuk kode tanpa nama file (kode tempel). Skor sederhana, bukan parser penuh.
export function detectByContent(text) {
  const t = text.slice(0, 4000);
  const trimmed = t.trim();
  if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && text.length < 500000) {
    try { JSON.parse(text); return 'JSON'; } catch { /* bukan JSON */ }
  }
  const tsSig = /:\s*(?:string|number|boolean|any|void|unknown|ReactNode|never)\b|\binterface\s+\w+\s*\{|\btype\s+\w+(?:<[^>]*>)?\s*=|\bas\s+(?:const|string|number|any)\b|\bReact\.\w+/.test(t);
  const jsxSig = /<[A-Z][A-Za-z0-9.]*[\s/>]|<\/[A-Za-z][\w.]*\s*>|className=|return\s*\(\s*<|<[a-z]+[\s>][^<]*<\/[a-z]+\s*>/.test(t);
  const jsSig = /\b(?:const|let|var|function|import|export|require)\b|=>|console\.log/.test(t);
  const pySig = /^\s*(?:def \w+\(|class \w+(?:\(.*\))?:|from \w+ import |import \w+\s*$|if __name__\s*==)/m.test(t) && !/[;{]\s*$/m.test(t);
  const cssSig = /(?:^|\n)\s*[.#]?[\w\-\s,>:.#[\]="]+\{[^}]*:[^}]*\}/.test(t) && !jsSig;

  if (pySig && !jsSig) return 'Python';
  if (jsxSig) return tsSig ? 'TSX' : 'JSX';
  if (tsSig) return 'TypeScript';
  if (jsSig) return 'JavaScript';
  if (cssSig) return 'CSS';
  return 'Plain text';
}

export function splitHtml(name, html) {
  const dir = dirOf(name);
  const css = [];
  const js = [];
  const notes = [];

  let out = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi, (m, attrs, body) => {
    if (attrs.trim()) {
      notes.push('Tag <style> dengan atribut tetap inline (tidak dipisah)');
      return m;
    }
    css.push(body);
    return '\u0001C' + (css.length - 1) + '\u0001';
  });

  out = out.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (m, attrs, body) => {
    if (/\bsrc\s*=/i.test(attrs)) return m;
    if (attrs.trim()) {
      notes.push('Tag <script> dengan atribut (mis. type="module") tetap inline');
      return m;
    }
    if (!body.trim()) return m;
    js.push(body);
    return '\u0001J' + (js.length - 1) + '\u0001';
  });

  const files = new Map();
  out = out.replace(/\u0001([CJ])(\d+)\u0001/g, (m, kind, i) => {
    const isCss = kind === 'C';
    const arr = isCss ? css : js;
    const idx = Number(i);
    const base = isCss ? 'styles' : 'script';
    const rel = (arr.length === 1 ? base : base + '-' + (idx + 1)) + (isCss ? '.css' : '.js');
    files.set(dir + rel, arr[idx]);
    return isCss
      ? '<link rel="stylesheet" href="' + rel + '">'
      : '<script src="' + rel + '"></script>';
  });
  files.set(name, out);
  return { files, notes };
}

export function splitMarkers(name, text) {
  const ms = [...text.matchAll(MARK)];
  if (!ms.length) return null;
  const extOrig = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  const out = new Map();
  const notes = [];
  if (ms[0].index > 0) out.set(unique(out, 'preamble' + extOrig), text.slice(0, ms[0].index));
  ms.forEach((m, i) => {
    const end = i + 1 < ms.length ? ms[i + 1].index : text.length;
    let p = safePath(m[1]);
    if (!p) {
      notes.push('Path penanda tidak aman, ditolak: ' + m[1]);
      p = 'rejected-' + (i + 1) + extOrig;
    }
    p = unique(out, p);
    out.set(p, text.slice(m.index, end));
  });
  return { files: out, notes };
}

export function splitProject(origMap) {
  if (origMap.size !== 1) {
    return { mode: 'upload', files: new Map(origMap), notes: [] };
  }
  const [name, text] = [...origMap.entries()][0];
  if (detectLanguage(name, text) === 'HTML') {
    const r = splitHtml(name, text);
    return { mode: 'html-assets', files: r.files, notes: r.notes };
  }
  const mk = splitMarkers(name, text);
  if (mk) return { mode: 'markers', files: mk.files, notes: mk.notes };
  return { mode: 'single', files: new Map([[name, text]]), notes: [] };
}

function counts(s) {
  const m = new Map();
  for (const ch of s) if (ch.trim()) m.set(ch, (m.get(ch) || 0) + 1);
  return m;
}

function compareCounts(a, b) {
  const ca = counts(a);
  const cb = counts(b);
  let sa = 0;
  let sb = 0;
  for (const v of ca.values()) sa += v;
  for (const v of cb.values()) sb += v;
  let ok = sa === sb;
  if (ok) {
    for (const [k, v] of ca) {
      if (cb.get(k) !== v) { ok = false; break; }
    }
  }
  return {
    ok,
    detail: `karakter non-spasi: asli ${sa}, hasil ${sb} (${ok ? 'cocok' : 'TIDAK COCOK'})`,
  };
}

export function checkIntegrity(origMap, files, mode) {
  if (mode === 'html-assets') {
    return compareCounts(
      [...origMap.values()].join('').replace(STRIP, ''),
      [...files.values()].join('').replace(STRIP, ''),
    );
  }
  if (mode === 'upload') return { ok: true, detail: 'file diimpor apa adanya, tanpa pemisahan' };
  const o = [...origMap.values()].join('');
  const g = [...files.values()].join('');
  return { ok: o === g, detail: o === g ? 'identik byte per byte dengan asli' : 'TIDAK COCOK dengan asli' };
}

export function analyzeText(origMap) {
  const text = [...origMap.values()].join('\n');
  const langs = [...new Set([...origMap.entries()].map(([n, t]) => detectLanguage(n, t)))];
  const declared = [...text.matchAll(/\b(?:function|def|class|fn|func|struct|interface)\s+([A-Za-z_$][\w$]*)/g)]
    .map((m) => m[1]);
  const dupes = [...new Set(declared.filter((n, i) => declared.indexOf(n) !== i))];
  return {
    primary: langs.length === 1 ? langs[0] : 'Campuran (' + langs.join(', ') + ')',
    lines: text.split('\n').length,
    chars: text.length,
    declared: declared.length,
    dupes,
  };
}

const REMOTE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i;

/** Local references found in a CSS or JS file (remote, data:, and absolute URLs are ignored). */
function assetRefs(path, text) {
  const refs = [];
  if (/\.css$/i.test(path)) {
    for (const m of text.matchAll(/url\(\s*(['"]?)([^'")\s]+)\1\s*\)/gi)) refs.push(m[2]);
    for (const m of text.matchAll(/@import\s+(?:url\(\s*)?(['"])([^'"]+)\1/gi)) refs.push(m[2]);
  } else if (/\.(?:m?js|jsx?|tsx?|cjs)$/i.test(path)) {
    for (const m of text.matchAll(/\bfrom\s+(['"])(\.{1,2}\/[^'"]+)\1/g)) refs.push(m[2]);
    for (const m of text.matchAll(/\bimport\s*\(\s*(['"])(\.{1,2}\/[^'"]+)\1\s*\)/g)) refs.push(m[2]);
  }
  return refs.filter((r) => !REMOTE.test(r));
}

/** Checks local references inside CSS and JS files. Returns [{ lvl, m }]. */
export function checkAssetRefs(files) {
  const out = [];
  for (const p of files.keys()) {
    const isJs = /\.(?:m?js|jsx?|tsx?|cjs)$/i.test(p);
    for (const ref of assetRefs(p, files.get(p))) {
      const target = resolvePath(p, ref.split(/[?#]/)[0]);
      if (target === null) {
        out.push({ lvl: 'ERROR', m: 'Referensi keluar dari proyek di ' + p + ': ' + ref });
        continue;
      }
      // Browsers need the exact file; bundler-style extensionless JS imports are also accepted.
      const candidates = isJs ? [target, target + '.js', target + '.mjs', target + '/index.js'] : [target];
      if (!candidates.some((c) => files.has(c))) {
        out.push({ lvl: 'WARNING', m: 'Aset lokal hilang di ' + p + ': ' + ref });
      }
    }
  }
  return out;
}

export function validateProject({ files, snapshot, notes, integrity, analysis }) {
  const r = [];
  const add = (lvl, m) => r.push({ lvl, m });

  add(integrity.ok ? 'PASSED' : 'ERROR', 'Integritas karakter: ' + integrity.detail);

  const edited = [...files].some(([p, c]) => snapshot.get(p) !== c)
    || [...snapshot.keys()].some((p) => !files.has(p));
  if (edited) add('WARNING', 'File hasil sudah diedit setelah pemisahan. Pemeriksaan integritas di atas berlaku untuk hasil pemisahan awal.');

  for (const p of files.keys()) {
    if (!safePath(p)) add('ERROR', 'Path tidak aman: ' + p);
    const e = /\.([A-Za-z0-9]+)$/.exec(p);
    if (!e) add('WARNING', 'Tanpa ekstensi: ' + p);
    else if (!EXT[e[1].toLowerCase()]) add('WARNING', 'Ekstensi tidak dikenali: ' + p);
    for (const q of files.keys()) {
      if (q !== p && q.startsWith(p + '/')) {
        add('ERROR', 'Path bentrok dengan folder yang sama namanya: ' + p);
        break;
      }
    }
  }

  const htmlFiles = [...files.keys()].filter((p) => /\.html?$/i.test(p));
  if (!htmlFiles.length) add('INFO', 'Tidak ada file HTML, jadi pratinjau browser tidak tersedia');
  else add('PASSED', 'Titik masuk HTML: ' + htmlFiles[0]);

  let refsOk = 0;
  for (const p of htmlFiles) {
    for (const m of files.get(p).matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi)) {
      const ref = m[1];
      if (/^(?:[a-z]+:|\/\/|#|\/)/i.test(ref)) continue;
      const target = resolvePath(p, ref.split(/[?#]/)[0]);
      if (target === null) add('ERROR', 'Referensi keluar dari proyek di ' + p + ': ' + ref);
      else if (files.has(target)) refsOk++;
      else add('WARNING', 'Aset lokal hilang di ' + p + ': ' + ref);
    }
  }
  if (refsOk) add('PASSED', refsOk + ' referensi lokal ditemukan');
  for (const x of checkAssetRefs(files)) add(x.lvl, x.m);

  for (const n of notes) add('WARNING', n);

  if (analysis.dupes.length) add('WARNING', 'Deklarasi duplikat: ' + analysis.dupes.join(', '));
  else add('PASSED', 'Tidak ada deklarasi duplikat pada nama yang terdeteksi');

  const langSet = new Set([...files.keys()].map((p) => detectLanguage(p, files.get(p))));
  for (const l of langSet) {
    if (!WEB.has(l) && l !== 'Plain text') {
      add('INFO', l + ': tidak dijalankan di browser. Gunakan instruksi build/run milik proyek.');
    }
  }
  add('UNSUPPORTED', 'Pemeriksaan sintaks, graf import/export, dan resolusi dependensi antar file belum diimplementasikan di tahap ini.');
  return r;
}

export function buildPreview(files) {
  const entry = files.has('index.html')
    ? 'index.html'
    : [...files.keys()].find((p) => /\.html?$/i.test(p));
  if (!entry) return null;
  let html = files.get(entry);

  html = html.replace(/<link\b[^>]*>/gi, (m) => {
    const h = /\bhref\s*=\s*["']([^"']+)["']/i.exec(m);
    if (!h || !/\brel\s*=\s*["']?stylesheet/i.test(m)) return m;
    const p = resolvePath(entry, h[1].split(/[?#]/)[0]);
    return p && files.has(p) && /\.css$/i.test(p) ? '<style>' + files.get(p).replace(/<\/style/gi, '<\\/style') + '</style>' : m;
  });

  html = html.replace(/<script\b([^>]*)>\s*<\/script\s*>/gi, (m, attrs) => {
    const s = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (!s) return m;
    const p = resolvePath(entry, s[1].split(/[?#]/)[0]);
    if (!(p && files.has(p) && /\.js$/i.test(p))) return m;
    const rest = attrs.replace(/\s*\bsrc\s*=\s*["'][^"']*["']/i, '');
    return '<script' + rest + '>' + files.get(p).replace(/<\/script/gi, '<\\/script') + '</script>';
  });
  return html;
}

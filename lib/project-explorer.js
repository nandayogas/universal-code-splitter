// Project Explorer (PRO): model graf, filter, tata letak, dan ekspor peta proyek.
// Fungsi murni. Semua node dan garis berasal dari hasil analyzeProject (CODE DNA), tidak ada data dekoratif.
// Hubungan bersifat statis: impor dinamis dengan variabel dan alur runtime tidak ikut terbaca.

export const EXPLORER_LIMITS = { maxNodesShown: 300, maxLayoutIterations: 260 };
export const NODE_KINDS = ['entry', 'orphan', 'broken', 'normal'];

function folderOf(path) {
  const i = path.lastIndexOf('/');
  return i === -1 ? '.' : path.slice(0, i);
}

// Ubah hasil CODE DNA menjadi model yang siap dijelajahi.
export function buildExplorerModel(result) {
  if (!result?.ok) return null;
  const entries = new Set(result.entries);
  const orphans = new Set(result.orphans);
  const brokenBy = new Map();
  for (const b of result.broken) brokenBy.set(b.file, (brokenBy.get(b.file) || 0) + 1);
  const inCycle = new Set();
  for (const c of result.cycles) for (const p of c) inCycle.add(p);

  const paths = new Set(result.nodes.map((n) => n.path));
  const edges = result.edges.filter((e) => paths.has(e.from) && paths.has(e.to));
  const inDeg = new Map();
  const outDeg = new Map();
  for (const e of edges) {
    outDeg.set(e.from, (outDeg.get(e.from) || 0) + 1);
    inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
  }
  const nodes = result.nodes.map((n) => {
    let kind = 'normal';
    if (entries.has(n.path)) kind = 'entry';
    else if (orphans.has(n.path)) kind = 'orphan';
    if (brokenBy.has(n.path)) kind = 'broken';
    return {
      path: n.path,
      lang: n.lang,
      lines: n.lines,
      folder: folderOf(n.path),
      kind,
      supported: n.supported,
      inDeg: inDeg.get(n.path) || 0,
      outDeg: outDeg.get(n.path) || 0,
      brokenCount: brokenBy.get(n.path) || 0,
      inCycle: inCycle.has(n.path),
      exports: n.exports,
      functions: n.functions,
    };
  });
  return {
    nodes,
    edges,
    brokenRefs: result.broken,
    cycles: result.cycles,
    langs: [...new Set(nodes.map((n) => n.lang))].sort(),
    edgeKinds: [...new Set(edges.map((e) => e.kind))].sort(),
    folders: [...new Set(nodes.map((n) => n.folder))].sort(),
  };
}

// Tetangga langsung satu file: siapa yang diimpor dan siapa yang mengimpor.
export function relationsOf(model, path) {
  if (!model) return null;
  const node = model.nodes.find((n) => n.path === path);
  if (!node) return null;
  return {
    node,
    imports: model.edges.filter((e) => e.from === path).map((e) => ({ path: e.to, kind: e.kind, line: e.line })),
    importedBy: model.edges.filter((e) => e.to === path).map((e) => ({ path: e.from, kind: e.kind, line: e.line })),
    broken: model.brokenRefs.filter((b) => b.file === path),
  };
}

// Himpunan file dalam jarak `hops` dari `focus`, arah impor diabaikan.
export function neighborhood(model, focus, hops = 1) {
  const adj = new Map();
  for (const e of model.edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    if (!adj.has(e.to)) adj.set(e.to, []);
    adj.get(e.from).push(e.to);
    adj.get(e.to).push(e.from);
  }
  const depth = new Map([[focus, 0]]);
  const queue = [focus];
  while (queue.length) {
    const cur = queue.shift();
    const d = depth.get(cur);
    if (d >= hops) continue;
    for (const nx of adj.get(cur) || []) {
      if (!depth.has(nx)) {
        depth.set(nx, d + 1);
        queue.push(nx);
      }
    }
  }
  return new Set(depth.keys());
}

// Saring graf. Semua kriteria bersifat AND. Garis hanya tampil jika kedua ujungnya tampil.
// opts: { query, langs[], kinds[], edgeKinds[], folder, focus, hops, hideIsolated }
export function filterModel(model, opts = {}) {
  if (!model) return { nodes: [], edges: [], total: 0, truncated: false };
  const q = String(opts.query || '').trim().toLowerCase();
  const langs = opts.langs?.length ? new Set(opts.langs) : null;
  const kinds = opts.kinds?.length ? new Set(opts.kinds) : null;
  const edgeKinds = opts.edgeKinds?.length ? new Set(opts.edgeKinds) : null;
  const near = opts.focus ? neighborhood(model, opts.focus, Math.max(1, Math.min(6, opts.hops || 1))) : null;

  let nodes = model.nodes.filter((n) => {
    if (q && !n.path.toLowerCase().includes(q)) return false;
    if (langs && !langs.has(n.lang)) return false;
    if (kinds && !kinds.has(n.kind)) return false;
    if (opts.folder && n.folder !== opts.folder && !n.folder.startsWith(opts.folder + '/')) return false;
    if (near && !near.has(n.path)) return false;
    return true;
  });
  const shownBefore = nodes.length;
  const truncated = nodes.length > EXPLORER_LIMITS.maxNodesShown;
  if (truncated) {
    // Utamakan file yang paling terhubung agar graf tetap berguna.
    nodes = [...nodes].sort((a, b) => b.inDeg + b.outDeg - (a.inDeg + a.outDeg) || a.path.localeCompare(b.path)).slice(0, EXPLORER_LIMITS.maxNodesShown);
  }
  const set = new Set(nodes.map((n) => n.path));
  const edges = model.edges.filter((e) => set.has(e.from) && set.has(e.to) && (!edgeKinds || edgeKinds.has(e.kind)));
  if (opts.hideIsolated) {
    const used = new Set();
    for (const e of edges) { used.add(e.from); used.add(e.to); }
    nodes = nodes.filter((n) => used.has(n.path) || n.path === opts.focus);
  }
  return { nodes, edges, total: shownBefore, truncated };
}

// Tata letak gaya gaya-tolak: deterministik (tanpa acak) agar hasil sama setiap kali.
// Mengembalikan Map path -> {x, y} di dalam kotak width x height.
export function forceLayout(nodes, edges, { width = 900, height = 600, iterations } = {}) {
  const n = nodes.length;
  const pos = new Map();
  if (!n) return pos;
  const iters = Math.min(iterations ?? EXPLORER_LIMITS.maxLayoutIterations, EXPLORER_LIMITS.maxLayoutIterations);
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) * 0.38;
  const idx = new Map();
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  nodes.forEach((nd, i) => {
    idx.set(nd.path, i);
    const a = (i / n) * Math.PI * 2;
    px[i] = cx + Math.cos(a) * radius;
    py[i] = cy + Math.sin(a) * radius;
  });
  if (n === 1) {
    pos.set(nodes[0].path, { x: cx, y: cy });
    return pos;
  }
  const links = edges.map((e) => [idx.get(e.from), idx.get(e.to)]).filter(([a, b]) => a !== undefined && b !== undefined && a !== b);
  const k = Math.sqrt((width * height) / n) * 0.8; // jarak ideal antar node
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  let temp = Math.min(width, height) / 8;
  for (let it = 0; it < iters; it++) {
    dx.fill(0);
    dy.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let ex = px[i] - px[j];
        let ey = py[i] - py[j];
        let d2 = ex * ex + ey * ey;
        if (d2 < 0.01) { ex = (i - j) * 0.1; ey = 0.1; d2 = ex * ex + ey * ey; }
        const d = Math.sqrt(d2);
        const f = (k * k) / d;
        dx[i] += (ex / d) * f; dy[i] += (ey / d) * f;
        dx[j] -= (ex / d) * f; dy[j] -= (ey / d) * f;
      }
    }
    for (const [a, b] of links) {
      const ex = px[a] - px[b];
      const ey = py[a] - py[b];
      const d = Math.sqrt(ex * ex + ey * ey) || 0.01;
      const f = (d * d) / k;
      dx[a] -= (ex / d) * f; dy[a] -= (ey / d) * f;
      dx[b] += (ex / d) * f; dy[b] += (ey / d) * f;
    }
    for (let i = 0; i < n; i++) {
      // tarikan lemah ke pusat agar komponen yang terpisah tidak melayang jauh
      dx[i] += (cx - px[i]) * 0.02;
      dy[i] += (cy - py[i]) * 0.02;
      const d = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]) || 0.01;
      const m = Math.min(d, temp);
      px[i] += (dx[i] / d) * m;
      py[i] += (dy[i] / d) * m;
      px[i] = Math.max(20, Math.min(width - 20, px[i]));
      py[i] = Math.max(20, Math.min(height - 20, py[i]));
    }
    temp *= 0.97;
  }
  nodes.forEach((nd, i) => pos.set(nd.path, { x: Math.round(px[i] * 10) / 10, y: Math.round(py[i] * 10) / 10 }));
  return pos;
}

// Pohon folder dari daftar file. Folder dihitung dari path berkas yang ada, bukan dikarang.
export function folderTree(nodes) {
  const root = { name: '', path: '', folders: new Map(), files: [] };
  for (const n of nodes) {
    const parts = n.path.split('/');
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const name = parts[i];
      if (!cur.folders.has(name)) cur.folders.set(name, { name, path: parts.slice(0, i + 1).join('/'), folders: new Map(), files: [] });
      cur = cur.folders.get(name);
    }
    cur.files.push(n);
  }
  const conv = (f) => ({
    name: f.name,
    path: f.path,
    fileCount: 0,
    folders: [...f.folders.values()].map(conv).sort((a, b) => a.name.localeCompare(b.name)),
    files: f.files.sort((a, b) => a.path.localeCompare(b.path)),
  });
  const tree = conv(root);
  const count = (t) => { t.fileCount = t.files.length + t.folders.reduce((s, x) => s + count(x), 0); return t.fileCount; };
  count(tree);
  return tree;
}

function mermaidId(i) { return 'n' + i; }
function mermaidLabel(s) { return String(s).replace(/["\[\]()<>{}|]/g, ' '); }

// Ekspor peta proyek. format: 'json' | 'mermaid' | 'markdown'. Hanya memuat hasil analisis.
export function exportMap(model, format = 'json', { name = 'Proyek', view = null } = {}) {
  if (!model) return { ok: false, error: 'Belum ada hasil analisis.' };
  const nodes = view?.nodes || model.nodes;
  const set = new Set(nodes.map((n) => n.path));
  const edges = (view?.edges || model.edges).filter((e) => set.has(e.from) && set.has(e.to));
  if (format === 'json') {
    return {
      ok: true,
      mime: 'application/json',
      ext: 'json',
      content: JSON.stringify({
        project: name,
        note: 'Peta dari analisis statis CODE DNA. Alur runtime tidak dipastikan.',
        nodes: nodes.map((n) => ({ path: n.path, lang: n.lang, lines: n.lines, kind: n.kind, imports: n.outDeg, importedBy: n.inDeg })),
        edges: edges.map((e) => ({ from: e.from, to: e.to, kind: e.kind, line: e.line })),
        brokenReferences: model.brokenRefs.filter((b) => set.has(b.file)).map((b) => ({ file: b.file, line: b.line, detail: b.detail })),
        cycles: model.cycles,
      }, null, 2),
    };
  }
  if (format === 'mermaid') {
    const ids = new Map(nodes.map((n, i) => [n.path, mermaidId(i)]));
    const L = ['flowchart LR'];
    for (const n of nodes) L.push(`  ${ids.get(n.path)}["${mermaidLabel(n.path)}"]`);
    for (const e of edges) L.push(`  ${ids.get(e.from)} -->|${mermaidLabel(e.kind)}| ${ids.get(e.to)}`);
    const cls = { entry: [], orphan: [], broken: [] };
    for (const n of nodes) if (cls[n.kind]) cls[n.kind].push(ids.get(n.path));
    L.push('  classDef entry stroke:#22c55e,stroke-width:3px;');
    L.push('  classDef orphan stroke:#f59e0b,stroke-width:2px;');
    L.push('  classDef broken stroke:#ef4444,stroke-width:3px;');
    for (const [k, list] of Object.entries(cls)) if (list.length) L.push(`  class ${list.join(',')} ${k};`);
    return { ok: true, mime: 'text/plain', ext: 'mmd', content: L.join('\n') + '\n' };
  }
  if (format === 'markdown') {
    const L = [`# Peta proyek: ${name}`, '', 'Dibuat dari analisis statis CODE DNA. Alur runtime tidak dipastikan.', ''];
    L.push(`- Berkas: ${nodes.length}`, `- Hubungan: ${edges.length}`, '');
    L.push('## Berkas dan hubungannya', '');
    for (const n of [...nodes].sort((a, b) => a.path.localeCompare(b.path))) {
      const out = edges.filter((e) => e.from === n.path).map((e) => '`' + e.to + '`');
      const inn = edges.filter((e) => e.to === n.path).map((e) => '`' + e.from + '`');
      L.push(`### \`${n.path}\` (${n.kind})`);
      L.push(`- Mengimpor: ${out.length ? out.join(', ') : 'tidak ada'}`);
      L.push(`- Diimpor oleh: ${inn.length ? inn.join(', ') : 'tidak ada'}`, '');
    }
    return { ok: true, mime: 'text/markdown', ext: 'md', content: L.join('\n') };
  }
  return { ok: false, error: 'Format tidak dikenal. Pilih json, mermaid, atau markdown.' };
}

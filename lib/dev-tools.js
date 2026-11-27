// Developer Tools (PRO): diff baris dan pencarian lintas file. Fungsi murni.

export const DIFF_LIMIT = 3000; // baris per sisi, agar tabel LCS tetap kecil

// Diff berbasis LCS. Mengembalikan operasi berurutan: { type: 'eq'|'add'|'del', text }.
export function diffLines(aText, bText) {
  const a = String(aText ?? '').split('\n');
  const b = String(bText ?? '').split('\n');
  if (a.length > DIFF_LIMIT || b.length > DIFF_LIMIT) {
    throw new Error(`Diff dibatasi ${DIFF_LIMIT} baris per sisi.`);
  }
  const n = a.length;
  const m = b.length;
  // dp[i][j] = panjang LCS untuk a[i..] dan b[j..]
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ type: 'eq', text: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ type: 'del', text: a[i] }); i++; }
    else { ops.push({ type: 'add', text: b[j] }); j++; }
  }
  while (i < n) ops.push({ type: 'del', text: a[i++] });
  while (j < m) ops.push({ type: 'add', text: b[j++] });
  const stats = { added: 0, removed: 0, same: 0 };
  for (const o of ops) {
    if (o.type === 'add') stats.added++;
    else if (o.type === 'del') stats.removed++;
    else stats.same++;
  }
  return { ops, stats };
}

// Pencarian teks di banyak file. pairs: [[path, isi], ...].
export function searchFiles(pairs, query, { regex = false, caseSensitive = false, maxResults = 300 } = {}) {
  if (!query) return { matches: [], truncated: false, error: 'Kata kunci kosong.' };
  let re;
  try {
    const src = regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    re = new RegExp(src, caseSensitive ? 'g' : 'gi');
  } catch {
    return { matches: [], truncated: false, error: 'Pola regex tidak valid.' };
  }
  const matches = [];
  for (const [path, text] of pairs) {
    const lines = String(text).split('\n');
    for (let ln = 0; ln < lines.length; ln++) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(lines[ln])) !== null) {
        matches.push({ path, line: ln + 1, column: m.index + 1, text: lines[ln].slice(0, 300) });
        if (matches.length >= maxResults) return { matches, truncated: true, error: null };
        if (m[0].length === 0) re.lastIndex++;
      }
    }
  }
  return { matches, truncated: false, error: null };
}

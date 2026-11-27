export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { currentUser } from '../../../../lib/auth.js';
import { getAccessToken } from '../../../../lib/github.js';
import { logActivity } from '../../../../lib/activity.js';
import {
  gh, NAME_RE, validBranch, cleanFolder, validFiles, blobSha, encBranch, branchHead, httpError,
} from '../../../../lib/github-api.js';

const MAX_LIST = 500;

// POST /api/github/push
// body: { mode: 'review' | 'push', repo, branch, createBranch, folder, message, files: [[path, isi], ...] }
// review: hanya membandingkan, tidak menulis apa pun ke GitHub.
// push:   membuat commit baru di atas branch dan memverifikasi ref setelah itu.
export async function POST(req) {
  try {
    const u = await currentUser();
    if (!u) return NextResponse.json({ error: 'Harus masuk terlebih dahulu.' }, { status: 401 });
    const token = await getAccessToken(u.id);
    if (!token) return NextResponse.json({ error: 'GitHub belum terhubung.' }, { status: 400 });

    const body = await req.json().catch(() => ({}));
    const mode = body.mode === 'push' ? 'push' : 'review';
    const [owner, name] = String(body.repo || '').split('/');
    if (!NAME_RE.test(owner || '') || !NAME_RE.test(name || '')) throw httpError(400, 'Repositori tidak valid.');

    const createBranch = Boolean(body.createBranch);
    const targetBranch = String(body.branch || '').trim();
    if (!validBranch(targetBranch)) throw httpError(400, 'Nama branch tidak valid.');
    const folder = cleanFolder(body.folder);
    const files = validFiles(body.files);
    const message = String(body.message || '').trim().slice(0, 200) || 'Upload dari Universal Code Splitter Studio';

    const info = await gh(token, `/repos/${owner}/${name}`);
    if (!info.permissions?.push) throw httpError(403, 'Anda tidak punya izin tulis ke repositori ini.');

    // Branch dasar: untuk branch baru, dibuat dari branch default; untuk branch lama, dari head-nya sendiri.
    const baseBranch = createBranch ? info.default_branch : targetBranch;
    const headSha = await branchHead(token, owner, name, baseBranch);
    if (!headSha) throw httpError(404, `Branch dasar "${baseBranch}" tidak ditemukan.`);
    if (createBranch && (await branchHead(token, owner, name, targetBranch))) {
      throw httpError(409, `Branch "${targetBranch}" sudah ada. Pilih nama lain.`);
    }

    const commit = await gh(token, `/repos/${owner}/${name}/git/commits/${headSha}`);
    const tree = await gh(token, `/repos/${owner}/${name}/git/trees/${commit.tree.sha}?recursive=1`);
    if (tree.truncated) throw httpError(422, 'Repositori terlalu besar untuk dibandingkan dari web.');

    const remote = new Map(tree.tree.filter((t) => t.type === 'blob').map((t) => [t.path, t.sha]));
    const plan = files.map(([p, content]) => {
      const repoPath = folder ? folder + '/' + p : p;
      const sha = blobSha(content);
      const prev = remote.get(repoPath);
      const status = prev === undefined ? 'new' : prev === sha ? 'same' : 'modified';
      return { path: repoPath, content, sha, status };
    });
    const count = (s) => plan.filter((p) => p.status === s).length;
    const summary = {
      repo: `${owner}/${name}`,
      branch: targetBranch,
      baseBranch,
      createBranch,
      folder,
      defaultBranch: info.default_branch,
      total: plan.length,
      new: count('new'),
      modified: count('modified'),
      unchanged: count('same'),
      // Berkas yang ada di repo di bawah folder tujuan tapi tidak ada di hasil: tidak dihapus.
      notRemoved: folder
        ? [...remote.keys()].filter((k) => k.startsWith(folder + '/') && !plan.some((p) => p.path === k)).length
        : 0,
      items: plan.slice(0, MAX_LIST).map(({ path, status }) => ({ path, status })),
      truncated: plan.length > MAX_LIST,
    };

    if (mode === 'review') return NextResponse.json({ status: 'review', summary });

    // ---- PUSH ----
    const changed = plan.filter((p) => p.status !== 'same');
    if (changed.length === 0) {
      return NextResponse.json({ status: 'no_changes', message: 'Tidak ada perubahan. Tidak ada commit dibuat.', summary });
    }

    const entries = [];
    for (const p of changed) {
      const blob = await gh(token, `/repos/${owner}/${name}/git/blobs`, {
        method: 'POST',
        body: JSON.stringify({ content: p.content, encoding: 'utf-8' }),
      });
      entries.push({ path: p.path, mode: '100644', type: 'blob', sha: blob.sha });
    }

    const newTree = await gh(token, `/repos/${owner}/${name}/git/trees`, {
      method: 'POST',
      body: JSON.stringify({ base_tree: commit.tree.sha, tree: entries }),
    });
    const newCommit = await gh(token, `/repos/${owner}/${name}/git/commits`, {
      method: 'POST',
      body: JSON.stringify({ message, tree: newTree.sha, parents: [headSha] }),
    });

    if (createBranch) {
      await gh(token, `/repos/${owner}/${name}/git/refs`, {
        method: 'POST',
        body: JSON.stringify({ ref: 'refs/heads/' + targetBranch, sha: newCommit.sha }),
      });
    } else {
      await gh(token, `/repos/${owner}/${name}/git/refs/heads/${encBranch(targetBranch)}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: newCommit.sha, force: false }),
      });
    }

    // Verifikasi: hanya laporkan sukses jika GitHub benar-benar menunjuk ke commit baru.
    const verified = await branchHead(token, owner, name, targetBranch);
    if (verified !== newCommit.sha) {
      throw httpError(502, 'GitHub belum mengonfirmasi commit. Periksa repositori secara manual.');
    }

    await logActivity(u.id, 'github_push', `Push ke ${owner}/${name} (${targetBranch})`, {
      commitSha: newCommit.sha,
      uploaded: changed.length,
      commitUrl: newCommit.html_url,
      branch: targetBranch,
    });
    return NextResponse.json({
      status: 'pushed',
      commitSha: newCommit.sha,
      commitUrl: newCommit.html_url,
      branchUrl: `https://github.com/${owner}/${name}/tree/${encBranch(targetBranch)}`,
      repoUrl: info.html_url,
      uploaded: changed.length,
      timestamp: new Date().toISOString(),
      summary,
    });
  } catch (e) {
    const status = e.status && e.status < 600 ? e.status : 500;
    if (status === 500) console.error(e);
    return NextResponse.json({ error: status === 500 ? 'Terjadi kesalahan di server.' : e.message }, { status });
  }
}

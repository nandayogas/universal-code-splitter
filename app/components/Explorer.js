'use client';
import { useMemo, useState } from 'react';

const EXT_CLASS = new Set(['html', 'css', 'js', 'ts', 'py', 'json', 'md']);

function extOf(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

// Bangun pohon folder dari daftar path. Folder dan file diurutkan seperti IDE.
function buildTree(paths) {
  const root = { dirs: new Map(), files: [] };
  for (const p of paths) {
    const parts = p.split('/');
    let node = root;
    let acc = '';
    for (let i = 0; i < parts.length - 1; i++) {
      acc = acc ? acc + '/' + parts[i] : parts[i];
      if (!node.dirs.has(parts[i])) node.dirs.set(parts[i], { name: parts[i], path: acc, dirs: new Map(), files: [] });
      node = node.dirs.get(parts[i]);
    }
    node.files.push({ name: parts[parts.length - 1], path: p });
  }
  return root;
}

export default function Explorer({ files, active, onOpen, sizeOf }) {
  const tree = useMemo(() => buildTree([...files.keys()]), [files]);
  const [closed, setClosed] = useState(() => new Set());

  function toggle(path) {
    setClosed((prev) => {
      const next = new Set(prev);
      next.has(path) ? next.delete(path) : next.add(path);
      return next;
    });
  }

  function renderNode(node, depth) {
    const dirs = [...node.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
    const fileList = [...node.files].sort((a, b) => a.name.localeCompare(b.name));
    return (
      <ul>
        {dirs.map((d) => {
          const isOpen = !closed.has(d.path);
          return (
            <li key={'d:' + d.path}>
              <button className="tree-row" onClick={() => toggle(d.path)} aria-expanded={isOpen}>
                <span className={'chev' + (isOpen ? ' open' : '')}>▸</span>
                <span className="muted">{d.name}/</span>
              </button>
              {isOpen && renderNode(d, depth + 1)}
            </li>
          );
        })}
        {fileList.map((f) => {
          const e = extOf(f.name);
          return (
            <li key={'f:' + f.path}>
              <button
                className={'tree-row' + (f.path === active ? ' active' : '')}
                onClick={() => onOpen(f.path)}
                title={f.path}
              >
                <span className="chev" />
                <span className={'ext ' + (EXT_CLASS.has(e) ? e : '')}>{e ? e.toUpperCase().slice(0, 4) : '—'}</span>
                <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                <span className="size">{sizeOf(f.path)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return <div className="tree">{renderNode(tree, 0)}</div>;
}

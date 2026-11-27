'use client';
import { useState } from 'react';
import CodeMonaco, { monacoLangForFile } from './MonacoEditor.js';
import Explorer from './Explorer.js';
import Icon from './Icons.js';
import { detectLanguage, supportFor, EXT } from '../../lib/splitter.js';

const enc = new TextEncoder();

const VIEWPORTS = {
  desktop: { label: 'Desktop', width: '100%' },
  tablet: { label: 'Tablet', width: '768px' },
  mobile: { label: 'Mobile', width: '390px' },
};

const WS_TABS = [
  ['workspace', 'Workspace'],
  ['analisis', 'Hasil Analisis'],
  ['preview', 'Preview'],
];

function kb(n) {
  return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
}

// Ukuran per jenis file (byte UTF-8 yang sebenarnya dari isi hasil).
function groupSizes(files) {
  const g = { HTML: 0, CSS: 0, JS: 0, Assets: 0 };
  for (const [p, c] of files) {
    const i = p.lastIndexOf('.');
    const e = i > 0 ? p.slice(i + 1).toLowerCase() : '';
    const b = enc.encode(c).length;
    if (e === 'html' || e === 'htm') g.HTML += b;
    else if (e === 'css' || e === 'scss' || e === 'less') g.CSS += b;
    else if (['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx'].includes(e)) g.JS += b;
    else g.Assets += b;
  }
  return g;
}

function PreviewBlock({ preview, fallback, viewport, setViewport, previewKey, onRefresh, onOpenTab }) {
  return (
    <div>
      <div className="vp">
        {Object.entries(VIEWPORTS).map(([k, v]) => (
          <button key={k} className={'btn sm' + (viewport === k ? ' primary' : '')} onClick={() => setViewport(k)}>
            {v.label}
          </button>
        ))}
        <span className="grow" />
        <button className="btn sm" onClick={onRefresh}>Muat ulang</button>
        <button className="btn sm" onClick={onOpenTab}>Buka di tab baru</button>
      </div>
      <div className="frame-wrap">
        <iframe
          key={previewKey}
          title="Pratinjau"
          sandbox="allow-scripts"
          srcDoc={preview ?? fallback}
          style={{ width: VIEWPORTS[viewport].width }}
        />
      </div>
      <p className="hint">
        Tekan Simpan file setelah mengedit agar perubahan tampil di pratinjau. CSS dan JS lokal sudah disisipkan.
        Gambar dan aset lain mungkin tidak tampil.
      </p>
    </div>
  );
}

function AnalysisTabs({ result, validation, counts, tab, setTab }) {
  return (
    <div>
      <div className="seg">
        {[['analysis', 'Analisis'], ['validation', 'Validasi'], ['compare', 'Bandingkan'], ['languages', 'Bahasa']].map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {tab === 'analysis' && (
        <div>
          <table>
            <tbody>
              {[
                ['Mode', result.mode],
                ['File asli', result.origMap.size],
                ['File hasil', result.files.size],
                ['Bahasa utama', result.analysis.primary],
                ['Baris (asli)', result.analysis.lines],
                ['Karakter (asli)', result.analysis.chars],
                ['Deklarasi terdeteksi', result.analysis.declared],
                ['Deklarasi duplikat', result.analysis.dupes.join(', ') || 'tidak ada'],
              ].map(([k, v]) => (
                <tr key={k}><th>{k}</th><td>{String(v)}</td></tr>
              ))}
            </tbody>
          </table>
          <h3 style={{ margin: '16px 0 6px', fontSize: 12, color: 'var(--muted)', fontWeight: 500 }}>Struktur yang disarankan</h3>
          <table>
            <tbody>
              {[...result.files.keys()].sort().map((p) => {
                const l = detectLanguage(p, result.files.get(p));
                return (
                  <tr key={p}>
                    <td>{p}</td>
                    <td>{l}</td>
                    <td className="muted">{supportFor(l)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'validation' && (
        <div>
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="lvl PASSED">{counts.PASSED || 0} lulus</span>
            <span className="lvl WARNING">{counts.WARNING || 0} peringatan</span>
            <span className="lvl ERROR">{counts.ERROR || 0} error</span>
          </div>
          <div className="checks">
            {validation.map((c, i) => (
              <div className="check" key={i}>
                <span className={'lvl ' + c.lvl}>{c.lvl}</span>
                <span>{c.m}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'compare' && (
        <div className="cmp">
          <div>
            <div className="muted" style={{ fontSize: 12 }}>Asli (salinan tidak berubah)</div>
            <pre>{[...result.origMap].map(([n, t]) => '==== ' + n + ' ====\n' + t).join('\n\n')}</pre>
          </div>
          <div>
            <div className="muted" style={{ fontSize: 12 }}>Hasil</div>
            <pre>{[...result.files].map(([n, t]) => '==== ' + n + ' ====\n' + t).join('\n\n')}</pre>
          </div>
        </div>
      )}

      {tab === 'languages' && (
        <table>
          <tbody>
            {Object.values(EXT).filter((v, i, a) => a.indexOf(v) === i).sort().map((l) => (
              <tr key={l}><td>{l}</td><td className="muted">{supportFor(l)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// Ruang kerja IDE: tab atas, penjelajah, editor, status bar, dan panel samping.
export default function Workspace(props) {
  const {
    result, active, draft, openTabs, wsTab, setWsTab, tab, setTab,
    viewport, setViewport, previewKey, onRefreshPreview, preview, fallback,
    validation, counts, autoSave, onToggleAutoSave, user, sizeOf,
    onOpenFile, onSwitchTab, onCloseTab, onDraft, onSave, onRevert,
    onImport, onExport, onDownloadOriginal, onSaveNew, onSaveExisting, onOpenPreviewTab,
  } = props;

  const [q, setQ] = useState('');
  const [side, setSide] = useState('preview');
  const [cursor, setCursor] = useState({ line: 1, col: 1 });

  const filtered = new Map(
    [...result.files].filter(([p]) => !q.trim() || p.toLowerCase().includes(q.trim().toLowerCase()))
  );
  const g = groupSizes(result.files);
  const rows = [
    { k: 'HTML', label: 'HTML', bytes: g.HTML },
    { k: 'CSS', label: 'CSS', bytes: g.CSS },
    { k: 'JS', label: 'JS', bytes: g.JS },
    { k: 'Assets', label: 'Assets', bytes: g.Assets },
  ];

  return (
    <div className="ide">
      <div className="ide-top">
        <div className="ide-tabs" role="tablist">
          {WS_TABS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={wsTab === k} className={'ide-tab' + (wsTab === k ? ' on' : '')} onClick={() => setWsTab(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="ide-actions">
          <button className={'autosave' + (autoSave ? ' on' : '')} onClick={onToggleAutoSave} aria-pressed={autoSave}>
            <i />Auto Save
          </button>
          <button className="btn sm" onClick={onImport}><Icon name="upload" size={14} />Import</button>
          <button className="btn sm primary" onClick={onExport}>Export</button>
        </div>
      </div>

      {wsTab === 'workspace' && (
        <div className="ide-body">
          <aside className="ide-explorer">
            <div className="ide-head">File Explorer</div>
            <div className="ide-search">
              <Icon name="search" size={14} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari file…" aria-label="Cari file" />
            </div>
            <div className="ide-tree">
              {filtered.size === 0 ? (
                <div className="muted" style={{ padding: 8, fontSize: 13 }}>Tidak ada file yang cocok.</div>
              ) : (
                <Explorer files={filtered} active={active} onOpen={onOpenFile} sizeOf={sizeOf} />
              )}
            </div>
            <div className="ide-explorer-foot">
              {user && (result.projectId ? (
                <button className="btn sm primary" onClick={onSaveExisting}>Simpan perubahan</button>
              ) : (
                <button className="btn sm primary" onClick={onSaveNew}>Simpan sebagai proyek</button>
              ))}
              {user && result.projectId && <button className="btn sm" onClick={onSaveNew}>Simpan sebagai baru</button>}
              <button className="btn sm" onClick={onDownloadOriginal}>Unduh asli</button>
            </div>
          </aside>

          <div className="ide-editor">
            <div className="tabbar">
              {openTabs.map((p) => (
                <div key={p} className={'tab' + (p === active ? ' on' : '')}>
                  <button className="tabname" onClick={() => onSwitchTab(p)} title={p}>{p}</button>
                  <button className="x" aria-label={'Tutup ' + p} onClick={() => onCloseTab(p)}>×</button>
                </div>
              ))}
            </div>
            <div className="editor-toolbar">
              <span className="path" title={active ?? ''}>{active ?? 'Tidak ada file dipilih'}</span>
              <span className="grow" />
              {active !== null && (
                <>
                  <button className="btn sm" onClick={onSave}>Simpan file</button>
                  <button className="btn sm" onClick={onRevert}>Kembalikan</button>
                </>
              )}
            </div>
            {active !== null ? (
              <div className="ide-code">
                <CodeMonaco
                  className="tall"
                  ariaLabel={'Editor ' + active}
                  value={draft}
                  language={monacoLangForFile(active)}
                  onChange={onDraft}
                  onSave={onSave}
                  onCursor={(l, c) => setCursor({ line: l, col: c })}
                />
              </div>
            ) : (
              <div className="empty" style={{ margin: 12 }}>Pilih file dari penjelajah untuk mulai mengedit.</div>
            )}
            <div className="statusbar">
              <span>{active !== null ? detectLanguage(active, draft) : '—'}</span>
              <span>Ln {cursor.line}, Col {cursor.col}</span>
              <span>Spaces: 2</span>
              <span>UTF-8</span>
            </div>
          </div>

          <aside className="ide-side">
            <div className="seg">
              <button className={side === 'preview' ? 'on' : ''} onClick={() => setSide('preview')}>Preview</button>
              <button className={side === 'split' ? 'on' : ''} onClick={() => setSide('split')}>Hasil Split</button>
            </div>
            {side === 'preview' ? (
              <PreviewBlock
                preview={preview}
                fallback={fallback}
                viewport={viewport}
                setViewport={setViewport}
                previewKey={previewKey}
                onRefresh={onRefreshPreview}
                onOpenTab={onOpenPreviewTab}
              />
            ) : (
              <div className="ide-card">
                <div className="ide-card-head">
                  <span className="ide-check"><Icon name="check" size={16} /></span>
                  <div className="grow">
                    <b>Analisis Berhasil!</b>
                    <div className="muted" style={{ fontSize: 12 }}>Kode berhasil dipisahkan menjadi {result.files.size} file.</div>
                  </div>
                  <button className="btn sm primary" onClick={onExport}>Download ZIP</button>
                </div>
                <div className="ide-size-grid">
                  {rows.map((r) => (
                    <div className="ide-size" key={r.k}>
                      <b>{r.label}</b>
                      {kb(r.bytes)}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {wsTab === 'analisis' && (
        <div className="ide-pane">
          <AnalysisTabs result={result} validation={validation} counts={counts} tab={tab} setTab={setTab} />
        </div>
      )}

      {wsTab === 'preview' && (
        <div className="ide-pane">
          <PreviewBlock
            preview={preview}
            fallback={fallback}
            viewport={viewport}
            setViewport={setViewport}
            previewKey={previewKey}
            onRefresh={onRefreshPreview}
            onOpenTab={onOpenPreviewTab}
          />
        </div>
      )}
    </div>
  );
}

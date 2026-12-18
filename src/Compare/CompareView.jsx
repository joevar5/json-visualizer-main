import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useDeferredValue } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import { diffJson, formatPath, normalizeJsonText, compileIgnore, lineOfPath, locatePaths } from '../utils/jsonDiff';
import { encodeShare, packCompare, NOTE_MAX } from '../utils/shareLink';
import { repairJson } from '../utils/jsonRepair';
import './CompareView.css';
import Icon from '../components/Icon';
import { themeName, defineTraceTheme } from '../Editor/monacoTheme';
import { useTheme, toggleTheme } from '../utils/theme';

const MAX_LISTED = 1000;
const MAX_HIGHLIGHTED = 2000; // decorations past this slow the editor down more than they help
const RULER_COLORS = { added: '#4cc38a', removed: '#e5484d', changed: '#e5a23b', moved: '#6ea8fe' };
const OVERVIEW_RIGHT = 4; // monaco.editor.OverviewRulerLane.Right
const MAX_LINK_LENGTH = 200000; // long URLs get cut off by chat apps and some browsers
const SETTINGS_KEY = 'jsonTrace.compareSettings';
const TEXTS_KEY = 'jsonTrace.compareTexts';

const loadSettings = () => {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
};

const tryParse = (text) => {
  if (!text.trim()) return { empty: true };
  try {
    return { value: JSON.parse(text) };
  } catch (e) {
    return { error: e.message };
  }
};

// Formatting and key order never change what JSON means, so both sides are always
// pretty-printed with keys sorted, and line up. List order can matter, so lists keep theirs
// and reordered items show as "moved".
const tidy = (text) => {
  try {
    return normalizeJsonText(text);
  } catch {
    return text; // leave invalid input untouched so the user can fix it
  }
};

const preview = (v) => {
  const s = JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
};

const last = (path) => path[path.length - 1];

const hoverText = (c, side) => {
  const code = (v) => `\n\n\`\`\`json\n${preview(v)}\n\`\`\``;
  if (c.type === 'changed') return side === 'left' ? `**Changed** — now:${code(c.after)}` : `**Changed** — was:${code(c.before)}`;
  if (c.type === 'moved') return side === 'left' ? `**Moved** to position ${last(c.rightPath)}` : `**Moved** from position ${last(c.leftPath)}`;
  return c.type === 'added' ? '**Added**' : '**Removed**';
};

// Highlights exactly what changed (a value, or a whole added/removed/moved entry) instead of
// whole lines. Returns monaco decorations for one side.
const buildDecorations = (model, text, changes, side) => {
  const pathOf = (c) => (side === 'left' ? c.leftPath : c.rightPath);
  const relevant = changes.filter((c) => pathOf(c));
  const hits = locatePaths(text, relevant.map(pathOf));
  return relevant.flatMap((c) => {
    const hit = hits.get(JSON.stringify(pathOf(c)));
    if (!hit) return [];
    const from = model.getPositionAt(c.type === 'changed' ? hit.start : hit.keyStart);
    const to = model.getPositionAt(hit.end);
    return [{
      range: { startLineNumber: from.lineNumber, startColumn: from.column, endLineNumber: to.lineNumber, endColumn: to.column },
      options: {
        inlineClassName: `sd-mark sd-${c.type}`,
        hoverMessage: { value: hoverText(c, side) },
        overviewRuler: { color: RULER_COLORS[c.type], position: OVERVIEW_RIGHT },
      },
    }];
  });
};

const SIDES = ['left', 'right'];
const SIDE_LABEL = { left: 'Original', right: 'Changed' };

const loadTexts = () => {
  try {
    const t = JSON.parse(localStorage.getItem(TEXTS_KEY));
    return { left: t?.left ?? '', right: t?.right ?? '' };
  } catch {
    return { left: '', right: '' };
  }
};

// One side's buttons: fill it from the current document, a recent document or a file; fix or clear it.
const SideBar = ({ side, text, invalid, currentDocument, recentDocuments, onSet }) => {
  const fileRef = useRef(null);
  return (
    <div className="compare-side">
      <span className="compare-side-name">{SIDE_LABEL[side]}</span>
      <div className="compare-side-actions">
        <button className="toolbar-btn" onClick={() => onSet(currentDocument)} title="Put the document from the editor on this side">
          Use current document
        </button>
        <select
          className="compare-select"
          value=""
          onChange={(e) => {
            const entry = recentDocuments.find((d) => d.id === e.target.value);
            if (entry) onSet(entry.content);
          }}
          disabled={recentDocuments.length === 0}
          aria-label={`Load a recent document on the ${SIDE_LABEL[side]} side`}
        >
          <option value="">Recent</option>
          {recentDocuments.map((d) => (
            <option key={d.id} value={d.id}>{d.preview}</option>
          ))}
        </select>
        <button className="toolbar-btn" onClick={() => fileRef.current?.click()}>Upload</button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files[0];
            if (file) file.text().then(onSet);
            e.target.value = '';
          }}
          style={{ display: 'none' }}
        />
        {invalid && (
          <button
            className="toolbar-btn toolbar-btn-attention"
            onClick={() => {
              const fixed = repairJson(text);
              if (!fixed.error) onSet(fixed.text);
            }}
            title="Repair this side: quotes, commas, brackets, comments, missing values"
          >
            Fix JSON
          </button>
        )}
        {text && (
          <button className="toolbar-btn" onClick={() => onSet('')} title="Empty this side">Clear</button>
        )}
      </div>
    </div>
  );
};

// Compare is its own section: paste any two JSON documents. `initial` comes from a share
// link ({ left, right, matchKey, ignore }); `currentDocument` is the editor's document, which
// Compare never changes.
const CompareView = ({ currentDocument, initial = null, recentDocuments = [], onClose }) => {
  const theme = useTheme();
  const [texts, setTexts] = useState(() => {
    const t = initial ? { left: initial.left, right: initial.right } : loadTexts();
    return { left: tidy(t.left), right: tidy(t.right) };
  });
  // Monaco owns the text while you type; these only seed it. Later changes go through setSide.
  const [seed] = useState(texts);
  const [matchKey, setMatchKey] = useState(() => initial?.matchKey ?? loadSettings().matchKey ?? 'id');
  const [ignoreText, setIgnoreText] = useState(() => initial?.ignore ?? loadSettings().ignore ?? '');
  const [copiedPath, setCopiedPath] = useState(null);
  const [activeIndex, setActiveIndex] = useState(null);
  const [shareState, setShareState] = useState(null); // null | 'copied' | 'too-large' | 'failed'
  const [sharing, setSharing] = useState(false); // the note box under Share link is open
  const [note, setNote] = useState('');
  const [receivedNote, setReceivedNote] = useState(() => initial?.note || '');
  const diffEditorRef = useRef(null);
  const decorationsRef = useRef(null);
  const listRef = useRef(null);
  const [editorReady, setEditorReady] = useState(false);

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ matchKey, ignore: ignoreText }));
  }, [matchKey, ignoreText]);

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(TEXTS_KEY, JSON.stringify(texts));
      } catch {
        // Over the storage quota (very large JSON): the texts just aren't remembered.
      }
    }, 500);
    return () => clearTimeout(id);
  }, [texts]);

  const deferred = useDeferredValue(texts);
  const ignore = useMemo(() => compileIgnore(ignoreText), [ignoreText]);
  const parsed = useMemo(() => ({ left: tryParse(deferred.left), right: tryParse(deferred.right) }), [deferred]);
  const result = useMemo(() => {
    const { left: a, right: b } = parsed;
    if (a.empty && b.empty) return { message: 'Paste a JSON document on each side to compare them' };
    if (a.empty) return { message: 'Paste JSON on the Original side' };
    if (b.empty) return { message: 'Paste JSON on the Changed side' };
    if (a.error) return { message: `The Original side is not valid JSON: ${a.error}` };
    if (b.error) return { message: `The Changed side is not valid JSON: ${b.error}` };
    const changes = diffJson(a.value, b.value, { arrayKey: matchKey.trim(), ignore });
    const counts = { added: 0, removed: 0, changed: 0, moved: 0 };
    changes.forEach((c) => { counts[c.type] += 1; });
    return { changes, counts };
  }, [parsed, matchKey, ignore]);

  useEffect(() => setActiveIndex(null), [result]);

  // The library disposes the texts before the diff view on unmount, and Monaco throws
  // ("TextModel got disposed before DiffEditorWidget model got reset"). Detach first:
  // layout-effect cleanups run before the library's own cleanup.
  useLayoutEffect(() => () => {
    try {
      diffEditorRef.current?.setModel(null);
    } catch {
      // already disposed
    }
  }, []);

  const editorFor = (side) => {
    const de = diffEditorRef.current;
    if (!de) return null;
    return side === 'left' ? de.getOriginalEditor() : de.getModifiedEditor();
  };

  // Paint the semantic highlights once the editors hold the texts that were diffed.
  useEffect(() => {
    if (!editorReady) return;
    const changes = (result.changes || []).slice(0, MAX_HIGHLIGHTED);
    SIDES.forEach((side) => {
      const ed = editorFor(side);
      if (!decorationsRef.current) decorationsRef.current = {};
      if (!decorationsRef.current[side]) decorationsRef.current[side] = ed.createDecorationsCollection();
      const text = ed.getValue();
      const fresh = text === deferred[side];
      decorationsRef.current[side].set(fresh ? buildDecorations(ed.getModel(), text, changes, side) : []);
    });
  }, [result, deferred, editorReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Replace one side's text as an edit, so Undo brings the old text back.
  const setSide = (side, text) => {
    const ed = editorFor(side);
    const next = tidy(text);
    if (!ed) {
      setTexts((t) => ({ ...t, [side]: next }));
      return;
    }
    ed.executeEdits('compare', [{ range: ed.getModel().getFullModelRange(), text: next, forceMoveMarkers: true }]);
    ed.pushUndoStop();
  };

  const handleMount = (diffEditor) => {
    diffEditorRef.current = diffEditor;
    SIDES.forEach((side) => {
      const ed = side === 'left' ? diffEditor.getOriginalEditor() : diffEditor.getModifiedEditor();
      ed.onDidChangeModelContent(() => setTexts((t) => ({ ...t, [side]: ed.getValue() })));
      // A paste is the common way in: tidy it right away so both sides line up.
      ed.onDidPaste(() => {
        const text = ed.getValue();
        const tidied = tidy(text);
        if (tidied !== text) setSide(side, tidied);
      });
    });
    setEditorReady(true);
    (texts.left ? diffEditor.getModifiedEditor() : diffEditor.getOriginalEditor()).focus();
  };

  // Scroll both sides to the change and put the cursor on it.
  const jumpTo = (change, index) => {
    if (!diffEditorRef.current) return;
    setActiveIndex(index);
    const reveal = (side, path) => {
      const ed = editorFor(side);
      const line = path && lineOfPath(ed.getValue(), path);
      if (!line) return false;
      ed.revealLineInCenter(line);
      ed.setPosition({ lineNumber: line, column: 1 });
      return true;
    };
    reveal('left', change.leftPath);
    const onRight = reveal('right', change.rightPath);
    editorFor(onRight ? 'right' : 'left').focus();
    listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  };

  const handleShare = async () => {
    try {
      const encoded = await encodeShare(packCompare({ left: texts.left, right: texts.right, matchKey, ignore: ignoreText, note }));
      const base = `${window.location.origin}${window.location.pathname}`;
      // Short link if the share service is up (it isn't under plain `npm start`), else the long self-contained one.
      const id = await fetch('/api/share', { method: 'POST', body: encoded })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d?.id)
        .catch(() => null);
      const url = id ? `${base}#s=${id}` : `${base}#c=${encoded}`;
      if (url.length > MAX_LINK_LENGTH) {
        setShareState('too-large');
      } else {
        await navigator.clipboard.writeText(url);
        setShareState('copied');
        setSharing(false);
      }
    } catch {
      setShareState('failed');
    }
    setTimeout(() => setShareState(null), 2500);
  };

  // Step through the semantic changes (not the editor's line diff), wrapping at the ends.
  const step = (dir) => {
    const n = Math.min(result.changes?.length || 0, MAX_LISTED);
    if (!n) return;
    const next = activeIndex === null ? (dir > 0 ? 0 : n - 1) : (activeIndex + dir + n) % n;
    jumpTo(result.changes[next], next);
  };

  const copyPath = async (path) => {
    const text = formatPath(path);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard unavailable (insecure context): the path is still visible in the list.
    }
    setCopiedPath(text);
    setTimeout(() => setCopiedPath(null), 1200);
  };

  const { changes, counts, message } = result;

  return (
    <div className="compare-view">
      <div className="compare-header">
        <button className="toolbar-btn compare-back" onClick={onClose} title="Back to the editor (Esc)">
          ← Editor
        </button>
        <span className="compare-title">Compare JSON</span>
        <span className="compare-side-label">Paste any two JSON documents to see what changed</span>

        <div className="compare-actions">
          <div className="compare-share">
            <button
              className="toolbar-btn"
              onClick={() => setSharing((open) => !open)}
              disabled={!texts.left.trim() || !texts.right.trim()}
              aria-expanded={sharing}
              title="Copy a link that opens this comparison, with an optional note"
            >
              {{ copied: 'Link copied', 'too-large': 'Too large for a link', failed: 'Could not copy' }[shareState] || 'Share link'}
            </button>
            {sharing && (
              <div className="compare-share-panel">
                <label className="compare-share-label" htmlFor="compare-share-note">
                  Note for the person you send it to <span>(optional)</span>
                </label>
                <textarea
                  id="compare-share-note"
                  className="compare-share-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation(); // close the box, not Compare
                      setSharing(false);
                    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleShare();
                  }}
                  maxLength={NOTE_MAX}
                  rows={3}
                  placeholder="e.g. Can you check why age changed?"
                  autoFocus
                />
                <div className="compare-share-row">
                  <span className="compare-share-count">{note.length}/{NOTE_MAX}</span>
                  <button className="toolbar-btn" onClick={() => setSharing(false)}>Cancel</button>
                  <button className="toolbar-btn compare-share-copy" onClick={handleShare}>Copy link</button>
                </div>
              </div>
            )}
          </div>
          <button
            className="theme-toggle"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            <Icon key={theme} name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>

        <div className="compare-options">
          <label className="compare-field" title="List items with the same value for this field are compared with each other, wherever they are in the list. Leave empty to compare by position.">
            Match list items by
            <input
              className="compare-input compare-input-short"
              value={matchKey}
              onChange={(e) => setMatchKey(e.target.value)}
              placeholder="position"
              spellCheck={false}
            />
          </label>
          <label className="compare-field compare-field-grow" title="Comma-separated. A bare name ignores that key everywhere. * matches one level, ** any depth.">
            Ignore
            <input
              className="compare-input"
              value={ignoreText}
              onChange={(e) => setIgnoreText(e.target.value)}
              placeholder="e.g. updatedAt, requestId, items[*].etag"
              spellCheck={false}
            />
          </label>
        </div>
      </div>

      {receivedNote && (
        <div className="compare-note" role="note">
          <span className="compare-note-label">Note from the sender</span>
          <p className="compare-note-text">{receivedNote}</p>
          <button className="compare-note-close" onClick={() => setReceivedNote('')} aria-label="Dismiss note">×</button>
        </div>
      )}

      <div className="compare-body">
        <div className="compare-main">
          <div className="compare-sides">
            {SIDES.map((side) => (
              <SideBar
                key={side}
                side={side}
                text={texts[side]}
                invalid={Boolean(parsed[side].error)}
                currentDocument={currentDocument}
                recentDocuments={recentDocuments}
                onSet={(text) => setSide(side, text)}
              />
            ))}
          </div>
          <div className="compare-editor">
            {SIDES.map((side) => !texts[side] && (
              <div key={side} className={`compare-empty-hint compare-empty-${side}`}>
                Paste JSON here <kbd>⌘V</kbd>
              </div>
            ))}
            <DiffEditor
              height="100%"
              language="json"
              theme={themeName(theme)}
              beforeMount={defineTraceTheme}
              original={seed.left}
              modified={seed.right}
              onMount={handleMount}
              options={{
                renderSideBySide: true,
                originalEditable: true,
                readOnly: false,
                minimap: { enabled: false },
                bracketPairColorization: { enabled: false },
                scrollBeyondLastLine: false,
                wordWrap: 'off',
                // The editor's own line diff stays only to line the two sides up; its colours are
                // hidden in CSS and replaced by the semantic highlights above.
                renderIndicators: false,
                renderOverviewRuler: false,
                renderMarginRevertIcon: false,
                renderGutterMenu: false,
                ignoreTrimWhitespace: true,
                fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, monospace",
                fontSize: 15,
              }}
            />
          </div>
        </div>

        <aside className="compare-changes" aria-live="polite">
          {message ? (
            <div className="compare-message">{message}</div>
          ) : (
            <>
              {changes.length === 0 ? (
                <div className="compare-same">
                  <span className="compare-same-badge"><Icon name="check" size={20} /></span>
                  <strong className="compare-same-title">No differences</strong>
                  <span className="compare-same-text">Both documents have the same keys and values.</span>
                  {ignoreText.trim() && (
                    <span className="compare-same-meta">Ignoring <code>{ignoreText.trim()}</code></span>
                  )}
                </div>
              ) : (
                <div className="compare-summary">
                  <span className="chg-added">+{counts.added} added</span>
                  <span className="chg-removed">−{counts.removed} removed</span>
                  <span className="chg-changed">~{counts.changed} changed</span>
                  {counts.moved > 0 && <span className="chg-moved">↕{counts.moved} moved</span>}
                </div>
              )}
              {changes.length > 0 && (
                <div className="compare-nav">
                  <button className="toolbar-btn" onClick={() => step(-1)}><Icon name="arrow-up" size={14} />Previous</button>
                  <button className="toolbar-btn" onClick={() => step(1)}><Icon name="arrow-down" size={14} />Next</button>
                </div>
              )}
              <ul className="compare-list" ref={listRef}>
                {changes.slice(0, MAX_LISTED).map((c, i) => {
                  const p = formatPath(c.path);
                  return (
                    <li key={i} className={`compare-row ${activeIndex === i ? 'active' : ''}`}>
                      <button
                        className={`compare-item chg-${c.type}`}
                        onClick={() => jumpTo(c, i)}
                        title="Show in editor"
                      >
                        <span className="compare-item-path">{p}</span>
                        <span className="compare-item-values">
                          {c.type === 'added' && preview(c.after)}
                          {c.type === 'removed' && preview(c.before)}
                          {c.type === 'changed' && `${preview(c.before)} → ${preview(c.after)}`}
                          {c.type === 'moved' && `position ${last(c.leftPath)} → ${last(c.rightPath)}`}
                        </span>
                      </button>
                      <button
                        className="compare-copy"
                        onClick={() => copyPath(c.path)}
                        title={`Copy path ${p}`}
                        aria-label={`Copy path ${p}`}
                      >
                        {copiedPath === p ? 'Copied' : 'Copy'}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {changes.length > MAX_LISTED && (
                <div className="compare-message">{(changes.length - MAX_LISTED).toLocaleString()} more not listed</div>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
};

export default CompareView;

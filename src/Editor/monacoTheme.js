// Monaco can't read CSS variables, so these mirror the tokens in index.css.
const PALETTES = {
  dark: {
    base: 'vs-dark',
    key: '9fb7d0', string: 'a8c58a', number: '7fb8c9', keyword: 'c49bd1', delimiter: '85858b',
    bg: '#0f0f10', fg: '#ededed', line: '#4a4a4f', lineActive: '#a1a1a6', lineHighlight: '#19191b',
    widget: '#19191b', border: '#ededed24', scroll: '#ededed14', scrollHover: '#ededed24', guide: '#ededed10',
    selection: '#e5a23b33', selectionInactive: '#e5a23b1f', inserted: '#4cc38a24', removed: '#e5484d24',
  },
  light: {
    base: 'vs',
    key: '3d6a99', string: '4d7a2e', number: '1f7a8c', keyword: '8a4fa0', delimiter: '737373',
    bg: '#f4f4f5', fg: '#171717', line: '#a3a3a8', lineActive: '#525252', lineHighlight: '#ececee',
    widget: '#ffffff', border: '#17171724', scroll: '#17171714', scrollHover: '#17171724', guide: '#17171712',
    selection: '#e5a23b40', selectionInactive: '#e5a23b26', inserted: '#16a34a1f', removed: '#dc26261f',
  },
};

export const themeName = (theme) => `trace-${theme}`;

export const defineTraceTheme = (monaco) => {
  Object.entries(PALETTES).forEach(([name, p]) => {
    monaco.editor.defineTheme(themeName(name), {
      base: p.base,
      inherit: true,
      rules: [
        { token: 'string.key.json', foreground: p.key },
        { token: 'string.value.json', foreground: p.string },
        { token: 'number', foreground: p.number },
        { token: 'keyword.json', foreground: p.keyword },
        { token: 'delimiter', foreground: p.delimiter },
      ],
      colors: {
        'editor.background': p.bg,
        'editor.foreground': p.fg,
        'editorLineNumber.foreground': p.line,
        'editorLineNumber.activeForeground': p.lineActive,
        'editor.lineHighlightBackground': p.lineHighlight,
        'editor.lineHighlightBorder': '#00000000',
        'editorCursor.foreground': '#e5a23b',
        'editor.selectionBackground': p.selection,
        'editor.inactiveSelectionBackground': p.selectionInactive,
        'editorIndentGuide.background1': p.guide,
        'editorGutter.background': p.bg,
        'editorWidget.background': p.widget,
        'editorWidget.border': p.border,
        'scrollbarSlider.background': p.scroll,
        'scrollbarSlider.hoverBackground': p.scrollHover,
        'diffEditor.insertedTextBackground': p.inserted,
        'diffEditor.removedTextBackground': p.removed,
        // Brackets stay one quiet color at every depth
        'editorBracketHighlight.foreground1': `#${p.delimiter}`,
        'editorBracketHighlight.foreground2': `#${p.delimiter}`,
        'editorBracketHighlight.foreground3': `#${p.delimiter}`,
        'editorBracketHighlight.foreground4': `#${p.delimiter}`,
        'editorBracketHighlight.foreground5': `#${p.delimiter}`,
        'editorBracketHighlight.foreground6': `#${p.delimiter}`,
      },
    });
  });
};

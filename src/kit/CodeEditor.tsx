import { useEffect, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { python } from '@codemirror/lang-python';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { theme } from '../theme';

export interface CodeEditorProps {
  value: string;
  onChange: (v: string) => void;
  language?: 'python';
  /** Reserved for later; not implemented. */
  readOnlyRanges?: never;
  /** Minimum height in CSS px (default 160). */
  minHeight?: number;
  ariaLabel: string;
}

const darkTheme = EditorView.theme(
  {
    '&': { backgroundColor: theme.dark, color: '#E6E6E6', fontSize: '14px', borderRadius: '10px' },
    '.cm-content': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', caretColor: '#FFFFFF' },
    '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' },
    '.cm-gutters': { backgroundColor: theme.dark, color: theme.muted, border: 'none' },
    '.cm-activeLine': { backgroundColor: '#ffffff0d' },
    '.cm-activeLineGutter': { backgroundColor: '#ffffff0d' },
    '&.cm-focused .cm-cursor': { borderLeftColor: '#FFFFFF' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#3D6BF266' },
    '&.cm-focused': { outline: `2px solid ${theme.blue}` },
  },
  { dark: true },
);

const darkHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#F59AC8' },
  { tag: [t.definition(t.variableName), t.function(t.variableName)], color: '#8FB0FF' },
  { tag: [t.string, t.special(t.string)], color: '#9BE3B8' },
  { tag: [t.number, t.bool, t.null], color: '#F5C542' },
  { tag: t.comment, color: '#8A8F98', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation], color: '#C9CCD1' },
  { tag: t.className, color: '#F5C542' },
]);

/**
 * A CodeMirror 6 editor for Python, controlled: `value` in, `onChange` out.
 * The document is only replaced when `value` differs from it, so typing never resets the cursor.
 * It does NOT run code.
 */
export function CodeEditor({ value, onChange, minHeight = 160, ariaLabel }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const view = new EditorView({
      parent: hostRef.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          python(),
          darkTheme,
          syntaxHighlighting(darkHighlight),
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Created once (per label); `value` changes are applied by the effect below.
  }, [ariaLabel]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  return <div className="kit-code" ref={hostRef} style={{ minHeight }} />;
}

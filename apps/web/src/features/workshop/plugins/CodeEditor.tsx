/**
 * Code editor for plugins and vault notes (CodeMirror 6). Loaded only when needed (React.lazy), so the game does
 * not carry it. A problem with a line ("… (Zeile 3)") shows as a marker in that line.
 */
import { useEffect, useRef } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState, Compartment } from '@codemirror/state'
import { javascript } from '@codemirror/lang-javascript'
import { html } from '@codemirror/lang-html'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { oneDark } from '@codemirror/theme-one-dark'
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint'

export type CodeLanguage = 'javascript' | 'html' | 'json' | 'markdown'

const LANGUAGE = { javascript: () => javascript(), html: () => html(), json: () => json(), markdown: () => [markdown(), EditorView.lineWrapping] }

/** The line a problem text names ("… (Zeile 3)"), if any. */
export const problemLine = (text: string): number | null => {
  const m = /Zeile (\d+)/.exec(text)
  return m ? Number(m[1]) : null
}

export default function CodeEditor({
  value,
  onChange,
  language,
  problem,
  label,
}: {
  value: string
  onChange: (v: string) => void
  language: CodeLanguage
  /** A problem to mark (the line comes from its text; without one, the first line). */
  problem?: string | null
  label: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const changed = useRef(onChange)
  changed.current = onChange
  const lang = useRef(new Compartment())

  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches
    view.current = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          lang.current.of(LANGUAGE[language]()),
          lintGutter(),
          ...(dark ? [oneDark] : []),
          EditorView.contentAttributes.of({ 'aria-label': label }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) changed.current(u.state.doc.toString())
          }),
        ],
      }),
    })
    return () => view.current?.destroy()
    // The editor is created once; value, language and problem follow below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A new text from outside (another plugin, reset): replace the document
  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])

  useEffect(() => {
    view.current?.dispatch({ effects: lang.current.reconfigure(LANGUAGE[language]()) })
  }, [language])

  useEffect(() => {
    const v = view.current
    if (!v) return
    const diagnostics: Diagnostic[] = []
    if (problem) {
      const n = Math.min(Math.max(problemLine(problem) ?? 1, 1), v.state.doc.lines)
      const line = v.state.doc.line(n)
      diagnostics.push({ from: line.from, to: line.to, severity: 'error', message: problem })
    }
    v.dispatch(setDiagnostics(v.state, diagnostics))
  }, [problem, value])

  return <div ref={host} className="code-editor" />
}

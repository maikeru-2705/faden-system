/**
 * Workshop: exchange content (E-141). Export as a single JSON file (selection or everything, optionally with images),
 * import with a preview: new, already present (different) or identical. Validated the same way as on save.
 */
import { useMemo, useState } from 'react'
import { OWN_PREFIX, BUILT_IN_PLUGINS } from '@faden/content'
import type { ImportStatus } from '@faden/shared'
import { api, ApiError, type ImportResponse } from '../../lib/api.ts'
import { content, useContentVersion } from '../../lib/content.ts'
import { EmptyState } from '../../components/EmptyState.tsx'
import { Help } from '../../components/Help.tsx'

const KINDS = [
  ['encounters', 'Begegnungen'],
  ['maps', 'Karten'],
  ['scenes', 'Szenen'],
  ['characters', 'Figuren'],
  ['enemies', 'Gegnervorlagen'],
  ['categories', 'Kategorien'],
  ['abilities', 'Eigene Fähigkeiten'],
  ['combatArts', 'Eigene Techniken'],
  ['weapons', 'Eigene Waffen'],
  ['items', 'Eigene Gegenstände'],
  ['classes', 'Eigene und geänderte Klassen'],
] as const
const KIND_NAME: Record<string, string> = Object.fromEntries(KINDS)
const STATUS_NAME: Record<ImportStatus, string> = { new: 'neu', existing: 'schon da (anders)', same: 'schon da (gleich)' }

const k = (kind: string, id: string) => `${kind}:${id}`

export function ExchangeEditor() {
  useContentVersion()
  // The content object is replaced as a whole when new content arrives (useContentVersion re-renders us)
  const current = content
  // ── Export ──
  const groups = useMemo(
    () =>
      KINDS.map(([kind, trackTitle]) => ({
        kind,
        title: trackTitle,
        entries: [...(current[kind] as ReadonlyMap<string, { id: string; name?: string; title?: string }>).values()]
          .filter((x) =>
            kind === 'classes'
              ? current.ownClasses.has(x.id)
              : (kind !== 'abilities' && kind !== 'combatArts' && kind !== 'weapons' && kind !== 'items') || x.id.startsWith(OWN_PREFIX),
          )
          .map((x) => ({ id: x.id, name: x.name ?? x.title ?? x.id }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      })).filter((g) => g.entries.length > 0),
    [current],
  )
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [withImages, setWithImages] = useState(true)
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const shown = groups
    .map((g) => ({ ...g, entries: g.entries.filter((e) => !needle || `${e.name} ${e.id}`.toLowerCase().includes(needle)) }))
    .filter((g) => g.entries.length > 0)
  const [exportMessage, setExportMessage] = useState<{ text: string; good: boolean } | null>(null)
  const toggle = (key: string[], an: boolean) =>
    setSelected((old) => {
      const isNew = new Set(old)
      for (const s of key) an ? isNew.add(s) : isNew.delete(s)
      return isNew
    })
  const exportContent = async (everything: boolean) => {
    setExportMessage(null)
    try {
      const selection = everything ? undefined : [...selected].map((s) => ({ kind: s.slice(0, s.indexOf(':')), id: s.slice(s.indexOf(':') + 1) }))
      const { blob, name } = await api.exportContent(selection, withImages)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportMessage({ text: `${name} heruntergeladen (${Math.max(1, Math.round(blob.size / 1024))} KB).`, good: true })
    } catch (err) {
      setExportMessage({ text: (err as Error).message, good: false })
    }
  }

  // ── Import ──
  const [file, setFile] = useState<{ name: string; content: unknown } | null>(null)
  const [preview, setPreview] = useState<ImportResponse | null>(null)
  const [importChoice, setImportChoice] = useState<Set<string>>(new Set())
  const [importMessage, setImportMessage] = useState<{ text: string; good: boolean; problems?: string[] } | null>(null)
  const [running, setRunning] = useState(false)

  const check = async (contentData: unknown, choice?: string[]) => {
    const r = await api.importContent(contentData, choice)
    setPreview(r)
    if (!choice) setImportChoice(new Set(r.selection ?? []))
  }
  const fileChosen = async (f: File | undefined) => {
    setImportMessage(null)
    setPreview(null)
    setFile(null)
    if (!f) return
    try {
      const contentData = JSON.parse(await f.text()) as unknown
      setFile({ name: f.name, content: contentData })
      await check(contentData)
    } catch (err) {
      setImportMessage({ text: err instanceof SyntaxError ? 'Die Datei ist kein gültiges JSON.' : (err as Error).message, good: false })
    }
  }
  const chooseImport = async (key: string, an: boolean) => {
    const isNew = new Set(importChoice)
    an ? isNew.add(key) : isNew.delete(key)
    setImportChoice(isNew)
    if (file) await check(file.content, [...isNew]).catch((err: Error) => setImportMessage({ text: err.message, good: false }))
  }
  const take = async () => {
    if (!file) return
    setRunning(true)
    setImportMessage(null)
    try {
      const r = await api.importContent(file.content, [...importChoice], true)
      setImportMessage({
        text: `${r.taken} ${r.taken === 1 ? 'Eintrag' : 'Einträge'} übernommen.${r.imageError?.length ? ' Einige Bilder nicht:' : ''}`,
        good: !r.imageError?.length,
        problems: r.imageError,
      })
      await check(file.content)
    } catch (err) {
      setImportMessage({ text: (err as Error).message, good: false, problems: err instanceof ApiError ? err.problemList : [] })
    } finally {
      setRunning(false)
    }
  }
  const lines = preview?.preview ?? []
  const toDo = lines.filter((z) => z.status !== 'same' && importChoice.has(k(z.kind, z.id))).length

  return (
    <main className="characters-content exchange">
      <section className="panel">
        <div className="section-head">
          <h1>Inhalte austauschen</h1>
          <Help>
            Um Begegnungen, Figuren oder Karten an andere Runden weiterzugeben – oder von ihnen zu bekommen –, exportierst du sie als Datei und importierst sie
            dort. Was ein Eintrag braucht (Karte, Gegnervorlagen, Kategorien, eigene Fähigkeiten), kommt von selbst mit.
          </Help>
        </div>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Exportieren</h2>
          {groups.length > 0 && (
            <input
              className="exchange-search"
              type="search"
              placeholder="Name oder ID suchen …"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Export-Liste durchsuchen"
            />
          )}
        </div>
        {groups.length === 0 ? (
          <EmptyState icon="object">Noch nichts angelegt.</EmptyState>
        ) : shown.length === 0 ? (
          <p className="muted">Nichts gefunden.</p>
        ) : (
          <div className="exchange-groups">
            {shown.map((g) => {
              const all = g.entries.map((e) => k(g.kind, e.id))
              const allIncluded = all.every((s) => selected.has(s))
              return (
                <fieldset key={g.kind} className="exchange-group">
                  <legend>
                    <label className="check">
                      <input type="checkbox" checked={allIncluded} onChange={(e) => toggle(all, e.target.checked)} /> {g.title} ({g.entries.length})
                    </label>
                  </legend>
                  {g.entries.map((e) => (
                    <label key={e.id} className="check exchange-entry">
                      <input type="checkbox" checked={selected.has(k(g.kind, e.id))} onChange={(ev) => toggle([k(g.kind, e.id)], ev.target.checked)} />
                      <span>
                        {e.name} <span className="muted small">{e.id}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              )
            })}
          </div>
        )}
        <label className="check">
          <input type="checkbox" checked={withImages} onChange={(e) => setWithImages(e.target.checked)} /> Bilder mitnehmen (Porträts, Kartenbilder,
          Szenenbilder)
        </label>
        <div className="button-strip">
          <button disabled={selected.size === 0} onClick={() => void exportContent(false)}>
            Auswahl exportieren ({selected.size})
          </button>
          <button disabled={groups.length === 0} onClick={() => void exportContent(true)}>
            Alles exportieren
          </button>
        </div>
        {exportMessage && <p className={exportMessage.good ? 'message-setting' : 'message-setting error'}>{exportMessage.text}</p>}
      </section>

      <section className="panel">
        <h2>Importieren</h2>
        <label>
          Datei (faden-content-….json)
          <input type="file" accept=".json,application/json" onChange={(e) => void fileChosen(e.target.files?.[0])} />
        </label>
        {lines.length > 0 && (
          <>
            <p className="muted small">Neues ist vorausgewählt; Vorhandenes wird nur ersetzt, wenn du es anhakst.</p>
            <table className="exchange-table">
              <thead>
                <tr>
                  <th></th>
                  <th>Art</th>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Bilder</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((z) => (
                  <tr key={k(z.kind, z.id)} className={`status-${z.status}`}>
                    <td>
                      <input
                        type="checkbox"
                        disabled={z.status === 'same' || running}
                        checked={z.status !== 'same' && importChoice.has(k(z.kind, z.id))}
                        onChange={(e) => void chooseImport(k(z.kind, z.id), e.target.checked)}
                      />
                    </td>
                    <td>{KIND_NAME[z.kind] ?? z.kind}</td>
                    <td>
                      {z.name} <span className="muted small">{z.id}</span>
                    </td>
                    <td>{STATUS_NAME[z.status]}</td>
                    <td>{z.images || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview?.addPacks?.length ? (
              <p className="hint">
                Die Inhalte brauchen das Plugin {preview.addPacks.map((p) => `„${preview.pluginNames?.[p] ?? BUILT_IN_PLUGINS.get(p)?.name ?? p}“`).join(', ')}.
                Es wird für diese Kampagne eingeschaltet.
              </p>
            ) : null}
            {preview?.check && !preview.check.ok && (
              <div className="message-setting error">
                So passt es nicht zusammen: {preview.check.error}
                {preview.check.problems && (
                  <ul>
                    {preview.check.problems.slice(0, 20).map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="button-strip">
              <button disabled={running || toDo === 0 || preview?.check?.ok === false} onClick={() => void take()}>
                Übernehmen ({toDo})
              </button>
            </div>
          </>
        )}
        {importMessage && (
          <div className={importMessage.good ? 'message-setting' : 'message-setting error'}>
            {importMessage.text}
            {importMessage.problems && importMessage.problems.length > 0 && (
              <ul>
                {importMessage.problems.slice(0, 20).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </main>
  )
}

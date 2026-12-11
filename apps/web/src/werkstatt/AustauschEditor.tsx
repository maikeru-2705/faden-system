/**
 * Werkstatt: Inhalte austauschen (E-141). Export als eine JSON-Datei (Auswahl oder alles, optional mit Bildern),
 * Import mit Vorschau: neu, schon vorhanden (anders) oder gleich. Geprüft wird wie beim Speichern.
 */
import { useMemo, useState } from 'react'
import { OWN_PREFIX } from '@faden/content'
import { api, ApiError, type ImportResponse } from '../api.ts'
import { content } from '../inhalt.ts'

const KINDS = [
  ['begegnungen', 'Begegnungen'],
  ['karten', 'Karten'],
  ['szenen', 'Szenen'],
  ['figuren', 'Figuren'],
  ['gegner', 'Gegnervorlagen'],
  ['kategorien', 'Kategorien'],
  ['faehigkeiten', 'Eigene Fähigkeiten'],
  ['kampfkuenste', 'Eigene Techniken'],
] as const
const KIND_NAME: Record<string, string> = Object.fromEntries(KINDS)
const STATUS_NAME = { neu: 'neu', vorhanden: 'schon da (anders)', gleich: 'schon da (gleich)' } as const

const k = (kind: string, id: string) => `${kind}:${id}`

export function ExchangeEditor(_: { inhaltVersion: number }) {
  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const current = content
  // ── Export ──
  const groups = useMemo(
    () =>
      KINDS.map(([kind, trackTitle]) => ({
        art: kind,
        titel: trackTitle,
        eintraege: [...(current[kind] as ReadonlyMap<string, { id: string; name?: string; titel?: string }>).values()]
          .filter((x) => (kind !== 'faehigkeiten' && kind !== 'kampfkuenste') || x.id.startsWith(OWN_PREFIX))
          .map((x) => ({ id: x.id, name: x.name ?? x.titel ?? x.id }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      })).filter((g) => g.eintraege.length > 0),
    [current],
  )
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [withImages, setWithImages] = useState(true)
  const [exportMessage, setExportMessage] = useState<{ text: string; gut: boolean } | null>(null)
  const toggle = (key: string[], an: boolean) =>
    setSelected((old) => {
      const isNew = new Set(old)
      for (const s of key) an ? isNew.add(s) : isNew.delete(s)
      return isNew
    })
  const exportContent = async (everything: boolean) => {
    setExportMessage(null)
    try {
      const selection = everything ? undefined : [...selected].map((s) => ({ art: s.slice(0, s.indexOf(':')), id: s.slice(s.indexOf(':') + 1) }))
      const { blob, name } = await api.inhalteExport(selection, withImages)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportMessage({ text: `${name} heruntergeladen (${Math.max(1, Math.round(blob.size / 1024))} KB).`, gut: true })
    } catch (err) {
      setExportMessage({ text: (err as Error).message, gut: false })
    }
  }

  // ── Import ──
  const [file, setFile] = useState<{ name: string; inhalt: unknown } | null>(null)
  const [preview, setPreview] = useState<ImportResponse | null>(null)
  const [importChoice, setImportChoice] = useState<Set<string>>(new Set())
  const [importMessage, setImportMessage] = useState<{ text: string; gut: boolean; probleme?: string[] } | null>(null)
  const [running, setRunning] = useState(false)

  const check = async (contentData: unknown, choice?: string[]) => {
    const r = await api.inhalteImport(contentData, choice)
    setPreview(r)
    if (!choice) setImportChoice(new Set(r.auswahl ?? []))
  }
  const fileChosen = async (f: File | undefined) => {
    setImportMessage(null)
    setPreview(null)
    setFile(null)
    if (!f) return
    try {
      const contentData = JSON.parse(await f.text()) as unknown
      setFile({ name: f.name, inhalt: contentData })
      await check(contentData)
    } catch (err) {
      setImportMessage({ text: err instanceof SyntaxError ? 'Die Datei ist kein gültiges JSON.' : (err as Error).message, gut: false })
    }
  }
  const chooseImport = async (key: string, an: boolean) => {
    const isNew = new Set(importChoice)
    an ? isNew.add(key) : isNew.delete(key)
    setImportChoice(isNew)
    if (file) await check(file.inhalt, [...isNew]).catch((err: Error) => setImportMessage({ text: err.message, gut: false }))
  }
  const take = async () => {
    if (!file) return
    setRunning(true)
    setImportMessage(null)
    try {
      const r = await api.inhalteImport(file.inhalt, [...importChoice], true)
      setImportMessage({
        text: `${r.uebernommen} ${r.uebernommen === 1 ? 'Eintrag' : 'Einträge'} übernommen.${r.bildFehler?.length ? ' Einige Bilder nicht:' : ''}`,
        gut: !r.bildFehler?.length,
        probleme: r.bildFehler,
      })
      await check(file.inhalt)
    } catch (err) {
      setImportMessage({ text: (err as Error).message, gut: false, probleme: err instanceof ApiError ? err.problemList : [] })
    } finally {
      setRunning(false)
    }
  }
  const lines = preview?.vorschau ?? []
  const toDo = lines.filter((z) => z.status !== 'gleich' && importChoice.has(k(z.art, z.id))).length

  return (
    <main className="figuren-inhalt austausch">
      <section className="panel">
        <h1>Inhalte austauschen</h1>
        <p className="hinweis">
          Alles, was du hier baust, liegt in der Datenbank (daten/faden.db). Um Begegnungen, Figuren oder Karten an andere Runden weiterzugeben – oder von ihnen
          zu bekommen –, exportierst du sie als Datei und importierst sie dort. Was ein Eintrag braucht (Karte, Gegnervorlagen, Kategorien, eigene Fähigkeiten),
          kommt von selbst mit.
        </p>
      </section>

      <section className="panel">
        <h2>Exportieren</h2>
        {groups.length === 0 ? (
          <p className="hinweis">Noch nichts angelegt.</p>
        ) : (
          <div className="austausch-gruppen">
            {groups.map((g) => {
              const all = g.eintraege.map((e) => k(g.art, e.id))
              const allIncluded = all.every((s) => selected.has(s))
              return (
                <fieldset key={g.art} className="austausch-gruppe">
                  <legend>
                    <label className="check">
                      <input type="checkbox" checked={allIncluded} onChange={(e) => toggle(all, e.target.checked)} /> {g.titel} ({g.eintraege.length})
                    </label>
                  </legend>
                  {g.eintraege.map((e) => (
                    <label key={e.id} className="check austausch-eintrag">
                      <input type="checkbox" checked={selected.has(k(g.art, e.id))} onChange={(ev) => toggle([k(g.art, e.id)], ev.target.checked)} />
                      <span>
                        {e.name} <span className="hinweis">{e.id}</span>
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
        <div className="knopfreihe">
          <button disabled={selected.size === 0} onClick={() => void exportContent(false)}>
            Auswahl exportieren ({selected.size})
          </button>
          <button disabled={groups.length === 0} onClick={() => void exportContent(true)}>
            Alles exportieren
          </button>
        </div>
        {exportMessage && <p className={exportMessage.gut ? 'meldung-einstellung' : 'meldung-einstellung fehler'}>{exportMessage.text}</p>}
      </section>

      <section className="panel">
        <h2>Importieren</h2>
        <label>
          Datei (faden-inhalte-….json)
          <input type="file" accept=".json,application/json" onChange={(e) => void fileChosen(e.target.files?.[0])} />
        </label>
        {lines.length > 0 && (
          <>
            <p className="hinweis">Neues ist vorausgewählt. Was es hier schon gibt, wird nur ersetzt, wenn du es anhakst; Unverändertes bleibt, wie es ist.</p>
            <table className="austausch-tabelle">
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
                  <tr key={k(z.art, z.id)} className={`status-${z.status}`}>
                    <td>
                      <input
                        type="checkbox"
                        disabled={z.status === 'gleich' || running}
                        checked={z.status !== 'gleich' && importChoice.has(k(z.art, z.id))}
                        onChange={(e) => void chooseImport(k(z.art, z.id), e.target.checked)}
                      />
                    </td>
                    <td>{KIND_NAME[z.art] ?? z.art}</td>
                    <td>
                      {z.name} <span className="hinweis">{z.id}</span>
                    </td>
                    <td>{STATUS_NAME[z.status]}</td>
                    <td>{z.bilder || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview?.pruefung && !preview.pruefung.ok && (
              <div className="meldung-einstellung fehler">
                So passt es nicht zusammen: {preview.pruefung.fehler}
                {preview.pruefung.probleme && (
                  <ul>
                    {preview.pruefung.probleme.slice(0, 20).map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="knopfreihe">
              <button disabled={running || toDo === 0 || preview?.pruefung?.ok === false} onClick={() => void take()}>
                Übernehmen ({toDo})
              </button>
            </div>
          </>
        )}
        {importMessage && (
          <div className={importMessage.gut ? 'meldung-einstellung' : 'meldung-einstellung fehler'}>
            {importMessage.text}
            {importMessage.probleme && importMessage.probleme.length > 0 && (
              <ul>
                {importMessage.probleme.slice(0, 20).map((p) => (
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

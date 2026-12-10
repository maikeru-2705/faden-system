/**
 * Werkstatt: Inhalte austauschen (E-141). Export als eine JSON-Datei (Auswahl oder alles, optional mit Bildern),
 * Import mit Vorschau: neu, schon vorhanden (anders) oder gleich. Geprüft wird wie beim Speichern.
 */
import { useMemo, useState } from 'react'
import { EIGEN_PRAEFIX } from '@faden/content'
import { api, ApiFehler, type ImportAntwort } from '../api.ts'
import { content } from '../inhalt.ts'

const ARTEN = [
  ['begegnungen', 'Begegnungen'],
  ['karten', 'Karten'],
  ['szenen', 'Szenen'],
  ['figuren', 'Figuren'],
  ['gegner', 'Gegnervorlagen'],
  ['kategorien', 'Kategorien'],
  ['faehigkeiten', 'Eigene Fähigkeiten'],
  ['kampfkuenste', 'Eigene Techniken'],
] as const
const ART_NAME: Record<string, string> = Object.fromEntries(ARTEN)
const STATUS_NAME = { neu: 'neu', vorhanden: 'schon da (anders)', gleich: 'schon da (gleich)' } as const

const k = (art: string, id: string) => `${art}:${id}`

export function AustauschEditor(_: { inhaltVersion: number }) {
  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const aktuell = content
  // ── Export ──
  const gruppen = useMemo(
    () =>
      ARTEN.map(([art, titel]) => ({
        art,
        titel,
        eintraege: [...(aktuell[art] as ReadonlyMap<string, { id: string; name?: string; titel?: string }>).values()]
          .filter((x) => (art !== 'faehigkeiten' && art !== 'kampfkuenste') || x.id.startsWith(EIGEN_PRAEFIX))
          .map((x) => ({ id: x.id, name: x.name ?? x.titel ?? x.id }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      })).filter((g) => g.eintraege.length > 0),
    [aktuell],
  )
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set())
  const [mitBildern, setMitBildern] = useState(true)
  const [exportMeldung, setExportMeldung] = useState<{ text: string; gut: boolean } | null>(null)
  const umschalten = (schluessel: string[], an: boolean) =>
    setGewaehlt((alt) => {
      const neu = new Set(alt)
      for (const s of schluessel) an ? neu.add(s) : neu.delete(s)
      return neu
    })
  const exportieren = async (alles: boolean) => {
    setExportMeldung(null)
    try {
      const auswahl = alles ? undefined : [...gewaehlt].map((s) => ({ art: s.slice(0, s.indexOf(':')), id: s.slice(s.indexOf(':') + 1) }))
      const { blob, name } = await api.inhalteExport(auswahl, mitBildern)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportMeldung({ text: `${name} heruntergeladen (${Math.max(1, Math.round(blob.size / 1024))} KB).`, gut: true })
    } catch (err) {
      setExportMeldung({ text: (err as Error).message, gut: false })
    }
  }

  // ── Import ──
  const [datei, setDatei] = useState<{ name: string; inhalt: unknown } | null>(null)
  const [vorschau, setVorschau] = useState<ImportAntwort | null>(null)
  const [importWahl, setImportWahl] = useState<Set<string>>(new Set())
  const [importMeldung, setImportMeldung] = useState<{ text: string; gut: boolean; probleme?: string[] } | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  const pruefen = async (inhalt: unknown, wahl?: string[]) => {
    const r = await api.inhalteImport(inhalt, wahl)
    setVorschau(r)
    if (!wahl) setImportWahl(new Set(r.auswahl ?? []))
  }
  const dateiGewaehlt = async (f: File | undefined) => {
    setImportMeldung(null)
    setVorschau(null)
    setDatei(null)
    if (!f) return
    try {
      const inhalt = JSON.parse(await f.text()) as unknown
      setDatei({ name: f.name, inhalt })
      await pruefen(inhalt)
    } catch (err) {
      setImportMeldung({ text: err instanceof SyntaxError ? 'Die Datei ist kein gültiges JSON.' : (err as Error).message, gut: false })
    }
  }
  const importWaehlen = async (schluessel: string, an: boolean) => {
    const neu = new Set(importWahl)
    an ? neu.add(schluessel) : neu.delete(schluessel)
    setImportWahl(neu)
    if (datei) await pruefen(datei.inhalt, [...neu]).catch((err: Error) => setImportMeldung({ text: err.message, gut: false }))
  }
  const uebernehmen = async () => {
    if (!datei) return
    setLaeuft(true)
    setImportMeldung(null)
    try {
      const r = await api.inhalteImport(datei.inhalt, [...importWahl], true)
      setImportMeldung({
        text: `${r.uebernommen} ${r.uebernommen === 1 ? 'Eintrag' : 'Einträge'} übernommen.${r.bildFehler?.length ? ' Einige Bilder nicht:' : ''}`,
        gut: !r.bildFehler?.length,
        probleme: r.bildFehler,
      })
      await pruefen(datei.inhalt)
    } catch (err) {
      setImportMeldung({ text: (err as Error).message, gut: false, probleme: err instanceof ApiFehler ? err.probleme : [] })
    } finally {
      setLaeuft(false)
    }
  }
  const zeilen = vorschau?.vorschau ?? []
  const zuTun = zeilen.filter((z) => z.status !== 'gleich' && importWahl.has(k(z.art, z.id))).length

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
        {gruppen.length === 0 ? (
          <p className="hinweis">Noch nichts angelegt.</p>
        ) : (
          <div className="austausch-gruppen">
            {gruppen.map((g) => {
              const alle = g.eintraege.map((e) => k(g.art, e.id))
              const alleDrin = alle.every((s) => gewaehlt.has(s))
              return (
                <fieldset key={g.art} className="austausch-gruppe">
                  <legend>
                    <label className="check">
                      <input type="checkbox" checked={alleDrin} onChange={(e) => umschalten(alle, e.target.checked)} /> {g.titel} ({g.eintraege.length})
                    </label>
                  </legend>
                  {g.eintraege.map((e) => (
                    <label key={e.id} className="check austausch-eintrag">
                      <input type="checkbox" checked={gewaehlt.has(k(g.art, e.id))} onChange={(ev) => umschalten([k(g.art, e.id)], ev.target.checked)} />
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
          <input type="checkbox" checked={mitBildern} onChange={(e) => setMitBildern(e.target.checked)} /> Bilder mitnehmen (Porträts, Kartenbilder,
          Szenenbilder)
        </label>
        <div className="knopfreihe">
          <button disabled={gewaehlt.size === 0} onClick={() => void exportieren(false)}>
            Auswahl exportieren ({gewaehlt.size})
          </button>
          <button disabled={gruppen.length === 0} onClick={() => void exportieren(true)}>
            Alles exportieren
          </button>
        </div>
        {exportMeldung && <p className={exportMeldung.gut ? 'meldung-einstellung' : 'meldung-einstellung fehler'}>{exportMeldung.text}</p>}
      </section>

      <section className="panel">
        <h2>Importieren</h2>
        <label>
          Datei (faden-inhalte-….json)
          <input type="file" accept=".json,application/json" onChange={(e) => void dateiGewaehlt(e.target.files?.[0])} />
        </label>
        {zeilen.length > 0 && (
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
                {zeilen.map((z) => (
                  <tr key={k(z.art, z.id)} className={`status-${z.status}`}>
                    <td>
                      <input
                        type="checkbox"
                        disabled={z.status === 'gleich' || laeuft}
                        checked={z.status !== 'gleich' && importWahl.has(k(z.art, z.id))}
                        onChange={(e) => void importWaehlen(k(z.art, z.id), e.target.checked)}
                      />
                    </td>
                    <td>{ART_NAME[z.art] ?? z.art}</td>
                    <td>
                      {z.name} <span className="hinweis">{z.id}</span>
                    </td>
                    <td>{STATUS_NAME[z.status]}</td>
                    <td>{z.bilder || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {vorschau?.pruefung && !vorschau.pruefung.ok && (
              <div className="meldung-einstellung fehler">
                So passt es nicht zusammen: {vorschau.pruefung.fehler}
                {vorschau.pruefung.probleme && (
                  <ul>
                    {vorschau.pruefung.probleme.slice(0, 20).map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="knopfreihe">
              <button disabled={laeuft || zuTun === 0 || vorschau?.pruefung?.ok === false} onClick={() => void uebernehmen()}>
                Übernehmen ({zuTun})
              </button>
            </div>
          </>
        )}
        {importMeldung && (
          <div className={importMeldung.gut ? 'meldung-einstellung' : 'meldung-einstellung fehler'}>
            {importMeldung.text}
            {importMeldung.probleme && importMeldung.probleme.length > 0 && (
              <ul>
                {importMeldung.probleme.slice(0, 20).map((p) => (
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

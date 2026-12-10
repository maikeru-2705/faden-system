/**
 * Kampfgespräche bearbeiten (E-133): je Gegner ein allgemeines Gespräch und besondere mit einzelnen Helden.
 * Genutzt in der Gegnervorlage (Figuren, E-136) und je Gegner in der Begegnung.
 */
import type { Gespraech } from '@faden/content'
import { Symbol } from '../Symbol.tsx'

type Zeile = Gespraech['zeilen'][number]

export function GespraecheEditor({
  wert,
  setze,
  figuren,
  gegnerName,
  hinweis,
}: {
  wert: Gespraech[]
  setze: (g: Gespraech[]) => void
  /** Wählbare Helden für besondere Gespräche. */
  figuren: Array<{ id: string; name: string }>
  gegnerName: string
  hinweis?: string
}) {
  const vergeben = new Set(wert.map((g) => g.mit ?? ''))
  const frei = [{ id: '', name: 'Alle (allgemein)' }, ...figuren].filter((f) => !vergeben.has(f.id))
  const aendern = (i: number, g: Gespraech) => setze(wert.map((x, j) => (j === i ? g : x)))
  const zeileAendern = (i: number, k: number, z: Zeile | null) => {
    const g = wert[i]!
    const zeilen = z ? g.zeilen.map((x, j) => (j === k ? z : x)) : g.zeilen.filter((_, j) => j !== k)
    aendern(i, { ...g, zeilen })
  }
  const verschieben = (i: number, k: number, d: -1 | 1) => {
    const z = [...wert[i]!.zeilen]
    const n = k + d
    if (n < 0 || n >= z.length) return
    ;[z[k], z[n]] = [z[n]!, z[k]!]
    aendern(i, { ...wert[i]!, zeilen: z })
  }
  const name = (id: string | undefined) => (id ? (figuren.find((f) => f.id === id)?.name ?? id) : 'Alle (allgemein)')

  return (
    <div className="gespraeche-editor">
      <p className="hinweis">
        {hinweis ??
          'Läuft vor dem ersten Kampf eines Helden mit diesem Gegner in einer Begegnung, egal wer angreift. Ein Gespräch mit genau diesem Helden geht dem allgemeinen vor. „Held“ ist, wer gerade kämpft.'}
      </p>
      {wert.map((g, i) => (
        <fieldset key={g.mit ?? '*'} className="gespraech-karte">
          <legend>
            {gegnerName} ↔ {name(g.mit)}
          </legend>
          <label>
            Mit wem
            <select
              value={g.mit ?? ''}
              onChange={(e) => {
                const { mit: _alt, ...rest } = g
                aendern(i, e.target.value ? { ...rest, mit: e.target.value } : rest)
              }}
            >
              {[{ id: g.mit ?? '', name: name(g.mit) }, ...frei].map((f) => (
                <option key={f.id || '*'} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          {g.zeilen.map((z, k) => (
            <div key={k} className="gespraech-zeile">
              <select aria-label="Sprecher" value={z.sprecher} onChange={(e) => zeileAendern(i, k, { ...z, sprecher: e.target.value as Zeile['sprecher'] })}>
                <option value="gegner">{gegnerName}</option>
                <option value="held">{g.mit ? name(g.mit) : 'Held'}</option>
              </select>
              <textarea
                aria-label="Text"
                rows={2}
                value={z.text}
                placeholder="Was gesagt wird …"
                onChange={(e) => zeileAendern(i, k, { ...z, text: e.target.value })}
              />
              <div className="gespraech-zeile-knoepfe">
                <button className="leise symbol" aria-label="Nach oben" disabled={k === 0} onClick={() => verschieben(i, k, -1)}>
                  ↑
                </button>
                <button className="leise symbol" aria-label="Nach unten" disabled={k === g.zeilen.length - 1} onClick={() => verschieben(i, k, 1)}>
                  ↓
                </button>
                <button className="leise symbol" aria-label="Zeile entfernen" disabled={g.zeilen.length === 1} onClick={() => zeileAendern(i, k, null)}>
                  <Symbol name="schliessen" />
                </button>
              </div>
            </div>
          ))}
          <div className="knopf-reihe">
            <button
              className="leise"
              onClick={() => aendern(i, { ...g, zeilen: [...g.zeilen, { sprecher: g.zeilen.at(-1)?.sprecher === 'gegner' ? 'held' : 'gegner', text: '' }] })}
            >
              + Zeile
            </button>
            <button className="leise" onClick={() => setze(wert.filter((_, j) => j !== i))}>
              Gespräch entfernen
            </button>
          </div>
        </fieldset>
      ))}
      {frei.length > 0 && (
        <div className="knopf-reihe">
          <button
            onClick={() => {
              const f = frei[0]!
              setze([...wert, { ...(f.id ? { mit: f.id } : {}), zeilen: [{ sprecher: 'gegner', text: '' }] }])
            }}
          >
            + Gespräch
          </button>
        </div>
      )}
    </div>
  )
}

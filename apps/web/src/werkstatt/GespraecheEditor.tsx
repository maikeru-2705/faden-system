/**
 * Kampfgespräche bearbeiten (E-133): je Gegner ein allgemeines Gespräch und besondere mit einzelnen Helden.
 * Genutzt in der Gegnervorlage (Figuren, E-136) und je Gegner in der Begegnung.
 */
import type { Dialogue } from '@faden/content'
import { Symbol } from '../Symbol.tsx'

type Line = Dialogue['zeilen'][number]

export function DialoguesEditor({
  wert: value,
  setze: set,
  figuren: characters,
  gegnerName: enemyName,
  hinweis: hint,
}: {
  wert: Dialogue[]
  setze: (g: Dialogue[]) => void
  /** Wählbare Helden für besondere Gespräche. */
  figuren: Array<{ id: string; name: string }>
  gegnerName: string
  hinweis?: string
}) {
  const assigned = new Set(value.map((g) => g.mit ?? ''))
  const free = [{ id: '', name: 'Alle (allgemein)' }, ...characters].filter((f) => !assigned.has(f.id))
  const change = (i: number, g: Dialogue) => set(value.map((x, j) => (j === i ? g : x)))
  const changeLine = (i: number, k: number, z: Line | null) => {
    const g = value[i]!
    const lines = z ? g.zeilen.map((x, j) => (j === k ? z : x)) : g.zeilen.filter((_, j) => j !== k)
    change(i, { ...g, zeilen: lines })
  }
  const shift = (i: number, k: number, d: -1 | 1) => {
    const z = [...value[i]!.zeilen]
    const n = k + d
    if (n < 0 || n >= z.length) return
    ;[z[k], z[n]] = [z[n]!, z[k]!]
    change(i, { ...value[i]!, zeilen: z })
  }
  const name = (id: string | undefined) => (id ? (characters.find((f) => f.id === id)?.name ?? id) : 'Alle (allgemein)')

  return (
    <div className="gespraeche-editor">
      <p className="hinweis">
        {hint ??
          'Läuft vor dem ersten Kampf eines Helden mit diesem Gegner in einer Begegnung, egal wer angreift. Ein Gespräch mit genau diesem Helden geht dem allgemeinen vor. „Held“ ist, wer gerade kämpft.'}
      </p>
      {value.map((g, i) => (
        <fieldset key={g.mit ?? '*'} className="gespraech-karte">
          <legend>
            {enemyName} ↔ {name(g.mit)}
          </legend>
          <label>
            Mit wem
            <select
              value={g.mit ?? ''}
              onChange={(e) => {
                const { mit: _old, ...rest } = g
                change(i, e.target.value ? { ...rest, mit: e.target.value } : rest)
              }}
            >
              {[{ id: g.mit ?? '', name: name(g.mit) }, ...free].map((f) => (
                <option key={f.id || '*'} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          {g.zeilen.map((z, k) => (
            <div key={k} className="gespraech-zeile">
              <select aria-label="Sprecher" value={z.sprecher} onChange={(e) => changeLine(i, k, { ...z, sprecher: e.target.value as Line['sprecher'] })}>
                <option value="gegner">{enemyName}</option>
                <option value="held">{g.mit ? name(g.mit) : 'Held'}</option>
              </select>
              <textarea
                aria-label="Text"
                rows={2}
                value={z.text}
                placeholder="Was gesagt wird …"
                onChange={(e) => changeLine(i, k, { ...z, text: e.target.value })}
              />
              <div className="gespraech-zeile-knoepfe">
                <button className="leise symbol" aria-label="Nach oben" disabled={k === 0} onClick={() => shift(i, k, -1)}>
                  ↑
                </button>
                <button className="leise symbol" aria-label="Nach unten" disabled={k === g.zeilen.length - 1} onClick={() => shift(i, k, 1)}>
                  ↓
                </button>
                <button className="leise symbol" aria-label="Zeile entfernen" disabled={g.zeilen.length === 1} onClick={() => changeLine(i, k, null)}>
                  <Symbol name="schliessen" />
                </button>
              </div>
            </div>
          ))}
          <div className="knopf-reihe">
            <button
              className="leise"
              onClick={() => change(i, { ...g, zeilen: [...g.zeilen, { sprecher: g.zeilen.at(-1)?.sprecher === 'gegner' ? 'held' : 'gegner', text: '' }] })}
            >
              + Zeile
            </button>
            <button className="leise" onClick={() => set(value.filter((_, j) => j !== i))}>
              Gespräch entfernen
            </button>
          </div>
        </fieldset>
      ))}
      {free.length > 0 && (
        <div className="knopf-reihe">
          <button
            onClick={() => {
              const f = free[0]!
              set([...value, { ...(f.id ? { mit: f.id } : {}), zeilen: [{ sprecher: 'gegner', text: '' }] }])
            }}
          >
            + Gespräch
          </button>
        </div>
      )}
    </div>
  )
}

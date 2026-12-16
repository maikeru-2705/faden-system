/**
 * Edit combat dialogues (E-133): per enemy one general dialogue and special ones with individual heroes.
 * Used in the enemy template (characters, E-136) and per enemy in the encounter.
 */
import type { Dialogue } from '@faden/content'
import { Select } from '../../components/Select.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Help } from '../../components/Help.tsx'

type Line = Dialogue['rows'][number]

export function DialoguesEditor({
  value,
  set,
  characters,
  enemyName,
  hint,
}: {
  value: Dialogue[]
  set: (g: Dialogue[]) => void
  /** Selectable heroes for special dialogues. */
  characters: Array<{ id: string; name: string }>
  enemyName: string
  hint?: string
}) {
  const assigned = new Set(value.map((g) => g.withValue ?? ''))
  const free = [{ id: '', name: 'Alle (allgemein)' }, ...characters].filter((f) => !assigned.has(f.id))
  const change = (i: number, g: Dialogue) => set(value.map((x, j) => (j === i ? g : x)))
  const changeLine = (i: number, k: number, z: Line | null) => {
    const g = value[i]!
    const lines = z ? g.rows.map((x, j) => (j === k ? z : x)) : g.rows.filter((_, j) => j !== k)
    change(i, { ...g, rows: lines })
  }
  const shift = (i: number, k: number, d: -1 | 1) => {
    const z = [...value[i]!.rows]
    const n = k + d
    if (n < 0 || n >= z.length) return
    ;[z[k], z[n]] = [z[n]!, z[k]!]
    change(i, { ...value[i]!, rows: z })
  }
  const name = (id: string | undefined) => (id ? (characters.find((f) => f.id === id)?.name ?? id) : 'Alle (allgemein)')

  return (
    <div className="dialogues-editor">
      <Help align="start">
        {hint ??
          'Läuft vor dem ersten Kampf einer Spielerfigur mit diesem Gegner in einer Begegnung, egal wer angreift. Ein Gespräch mit genau dieser Figur geht dem allgemeinen vor. „Spielerfigur“ ist, wer gerade kämpft.'}
      </Help>
      {value.map((g, i) => (
        <fieldset key={g.withValue ?? '*'} className="dialogue-card">
          <legend>
            {enemyName} ↔ {name(g.withValue)}
          </legend>
          <label>
            Mit wem
            <Select
              value={g.withValue ?? ''}
              onChange={(e) => {
                const { withValue: _old, ...rest } = g
                change(i, e.target.value ? { ...rest, withValue: e.target.value } : rest)
              }}
            >
              {[{ id: g.withValue ?? '', name: name(g.withValue) }, ...free].map((f) => (
                <option key={f.id || '*'} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </label>
          {g.rows.map((z, k) => (
            <div key={k} className="dialogue-line-row">
              <Select aria-label="Sprecher" value={z.speaker} onChange={(e) => changeLine(i, k, { ...z, speaker: e.target.value as Line['speaker'] })}>
                <option value="enemy">{enemyName}</option>
                <option value="hero">{g.withValue ? name(g.withValue) : 'Spielerfigur'}</option>
              </Select>
              <textarea
                aria-label="Text"
                rows={2}
                value={z.text}
                placeholder="Was gesagt wird …"
                onChange={(e) => changeLine(i, k, { ...z, text: e.target.value })}
              />
              <div className="dialogue-line-row-buttons">
                <button className="quiet symbol" aria-label="Nach oben" disabled={k === 0} onClick={() => shift(i, k, -1)}>
                  ↑
                </button>
                <button className="quiet symbol" aria-label="Nach unten" disabled={k === g.rows.length - 1} onClick={() => shift(i, k, 1)}>
                  ↓
                </button>
                <button className="quiet symbol" aria-label="Zeile entfernen" disabled={g.rows.length === 1} onClick={() => changeLine(i, k, null)}>
                  <Icon name="close" />
                </button>
              </div>
            </div>
          ))}
          <div className="button-row">
            <button
              className="quiet"
              onClick={() => change(i, { ...g, rows: [...g.rows, { speaker: g.rows.at(-1)?.speaker === 'enemy' ? 'hero' : 'enemy', text: '' }] })}
            >
              + Zeile
            </button>
            <button className="quiet" onClick={() => set(value.filter((_, j) => j !== i))}>
              Gespräch entfernen
            </button>
          </div>
        </fieldset>
      ))}
      {free.length > 0 && (
        <div className="button-row">
          <button
            onClick={() => {
              const f = free[0]!
              set([...value, { ...(f.id ? { withValue: f.id } : {}), rows: [{ speaker: 'enemy', text: '' }] }])
            }}
          >
            + Gespräch
          </button>
        </div>
      )}
    </div>
  )
}

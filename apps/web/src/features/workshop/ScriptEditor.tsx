/** Edit the script of a scene: lines, answers for a player and rolls, with jumps. Used in the scene editor. */
import type { ScriptStep } from '@faden/content'
import { Select } from '../../components/Select.tsx'
import { CHECK_DIFFICULTY_LABEL, MENTAL_LABEL } from '@faden/content'
import { MENTAL_KEYS, type Difficulty } from '@faden/rules'
import { Help } from '../../components/Help.tsx'

const VALUES: Array<[string, string]> = [
  ...MENTAL_KEYS.map((k): [string, string] => [k, MENTAL_LABEL[k]]),
  ['str', 'Str'],
  ['spd', 'Spd'],
  ['dex', 'Dex'],
  ['cha', 'Cha'],
]
const DIFFICULTIES = Object.keys(CHECK_DIFFICULTY_LABEL) as Difficulty[]

const newId = (steps: ScriptStep[]) => {
  let n = steps.length + 1
  while (steps.some((x) => x.id === `s${n}`)) n++
  return `s${n}`
}

export function ScriptEditor({
  steps,
  set,
  characters,
}: {
  steps: ScriptStep[]
  set: (s: ScriptStep[]) => void
  characters: Array<{ id: string; name: string }>
}) {
  const first = characters[0]?.id ?? ''
  const change = (i: number, step: ScriptStep) => set(steps.map((x, j) => (j === i ? step : x)))
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= steps.length) return
    const z = [...steps]
    ;[z[i], z[j]] = [z[j]!, z[i]!]
    set(z)
  }
  const jump = (value: string | undefined, onChange: (v: string | undefined) => void, label: string) => (
    <label>
      {label}
      <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">der Schritt darunter</option>
        <option value="end">Ende des Drehbuchs</option>
        {steps.map((x) => (
          <option key={x.id} value={x.id}>
            Schritt {steps.indexOf(x) + 1}
          </option>
        ))}
      </Select>
    </label>
  )
  const who = (value: string | null, onChange: (v: string | null) => void, narrator: boolean) => (
    <label>
      {narrator ? 'Spricht' : 'Angesprochen'}
      <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        {narrator && <option value="">Erzähler</option>}
        {characters.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </Select>
    </label>
  )
  return (
    <div className="script-editor">
      <h3>Drehbuch fürs Gespräch</h3>
      <Help align="start">
        Läuft im Gespräch Schritt für Schritt: Du drückst „Weiter“. Eine Zeile wird gesprochen, bei einer Antwort wählt der Spieler der angesprochenen Figur,
        bei einer Probe würfelt sie. Ohne Sprung geht es mit dem Schritt darunter weiter.
      </Help>
      {steps.map((st, i) => (
        <fieldset key={st.id} className="dialogue-card">
          <legend>
            {i + 1}. {st.type === 'line' ? 'Zeile' : st.type === 'choice' ? 'Antwort des Spielers' : 'Probe'}
          </legend>
          {st.type === 'line' && (
            <>
              {who(st.who, (v) => change(i, { ...st, who: v }), true)}
              <label>
                Text
                <textarea rows={2} value={st.text} onChange={(e) => change(i, { ...st, text: e.target.value })} />
              </label>
              {jump(st.next, (v) => change(i, { ...st, next: v }), 'Danach')}
            </>
          )}
          {st.type === 'choice' && (
            <>
              {who(st.who, (v) => change(i, { ...st, who: v ?? first }), false)}
              {st.options.map((o, k) => (
                <div key={k} className="script-option">
                  <label>
                    Antwort {k + 1}
                    <input
                      value={o.text}
                      onChange={(e) => change(i, { ...st, options: st.options.map((x, j) => (j === k ? { ...x, text: e.target.value } : x)) })}
                    />
                  </label>
                  {jump(o.next, (v) => change(i, { ...st, options: st.options.map((x, j) => (j === k ? { ...x, next: v } : x)) }), 'Danach')}
                  {st.options.length > 1 && (
                    <button className="quiet" onClick={() => change(i, { ...st, options: st.options.filter((_, j) => j !== k) })}>
                      Antwort entfernen
                    </button>
                  )}
                </div>
              ))}
              {st.options.length < 4 && (
                <button className="quiet" onClick={() => change(i, { ...st, options: [...st.options, { text: '' }] })}>
                  Weitere Antwort
                </button>
              )}
            </>
          )}
          {st.type === 'check' && (
            <>
              {who(st.who, (v) => change(i, { ...st, who: v ?? first }), false)}
              <div className="raster-2">
                <label>
                  Wert
                  <Select value={st.value} onChange={(e) => change(i, { ...st, value: e.target.value })}>
                    {VALUES.map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </Select>
                </label>
                <label>
                  Schwierigkeit
                  <Select value={st.difficulty} onChange={(e) => change(i, { ...st, difficulty: e.target.value as Difficulty })}>
                    {DIFFICULTIES.map((d) => (
                      <option key={d} value={d}>
                        {CHECK_DIFFICULTY_LABEL[d]}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
              {jump(st.onSuccess, (v) => change(i, { ...st, onSuccess: v }), 'Bei Erfolg')}
              {jump(st.onFailure, (v) => change(i, { ...st, onFailure: v }), 'Bei Fehlschlag')}
            </>
          )}
          <div className="button-row">
            <button className="quiet" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Nach oben">
              ↑
            </button>
            <button className="quiet" disabled={i === steps.length - 1} onClick={() => move(i, 1)} aria-label="Nach unten">
              ↓
            </button>
            <button className="quiet" onClick={() => set(steps.filter((_, j) => j !== i))}>
              Schritt löschen
            </button>
          </div>
        </fieldset>
      ))}
      <div className="button-row">
        <button disabled={steps.length >= 80} onClick={() => set([...steps, { id: newId(steps), type: 'line', who: null, text: '' }])}>
          + Zeile
        </button>
        <button
          disabled={!first || steps.length >= 80}
          onClick={() => set([...steps, { id: newId(steps), type: 'choice', who: first, options: [{ text: '' }] }])}
        >
          + Antwort
        </button>
        <button
          disabled={!first || steps.length >= 80}
          onClick={() => set([...steps, { id: newId(steps), type: 'check', who: first, value: 'wisdom', difficulty: 'normal' }])}
        >
          + Probe
        </button>
      </div>
    </div>
  )
}

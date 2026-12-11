/** Protokoll aller Ereignisse und Chat; darunter Proben würfeln. */
import { useEffect, useRef, useState } from 'react'
import { SKILL_BONUS, SKILLS, characterUnit, characterMental } from '@faden/content'
import type { Difficulty } from '@faden/rules'
import { requestedCheck, skillsOf, type Command, type StoredEvent, type GameState } from '@faden/game'
import type { Presence } from './verbindung.ts'
import type { Me } from './api.ts'
import { describe, contentFor } from './inhalt.ts'
import { readSceneSetting, writeSceneSetting, type SceneSetting } from './kampf/Kampfszene.tsx'

interface Props {
  stand: GameState
  protokoll: StoredEvent[]
  ich: Me
  befehl: (b: Command) => Promise<string | null>
  meldung: (t: string | null) => void
  anwesenheit: Presence
}

export function LogPanel({ stand: gameState, protokoll: log, ich: me, befehl: command, meldung: message, anwesenheit: presence }: Props) {
  const [text, setText] = useState('')
  /** '' = an alle, 'sl' = nur SL, sonst Spieler-ID (Flüstern, E-103). */
  const [an, setAn] = useState('')
  const others = presence.spieler.filter((p) => !p.widerrufen && p.id !== me.id)
  const end = useRef<HTMLLIElement | null>(null)
  // Block-Body: scrollIntoView liefert in neuen Browsern ein Promise, das React sonst als Cleanup aufrufen würde
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [log.length])

  return (
    <div className="protokoll-panel">
      <ol className="protokoll" aria-live="polite">
        {log.map((e) => {
          const ev = e.ereignis
          const kind = ev.typ === 'chat' ? (ev.nurSl || ev.an ? 'chat verdeckt' : 'chat') : ev.typ === 'kampf' || ev.typ === 'probe' ? 'wurf' : 'system'
          return (
            <li key={e.seq} className={kind}>
              {ev.typ === 'chat' && <strong>{ev.von}: </strong>}
              {describe(e, gameState)}
            </li>
          )
        })}
        <li ref={end} aria-hidden="true" />
      </ol>
      <form
        className="zeile"
        onSubmit={async (ev) => {
          ev.preventDefault()
          if (!text.trim()) return
          const target = others.find((p) => p.id === an)
          const f = await command({ typ: 'chat', text, ...(an === 'sl' ? { nurSl: true } : target ? { an: [target.id], anNamen: [target.name] } : {}) })
          message(f)
          if (!f) setText('')
        }}
      >
        <input id="chat-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={an ? 'Flüstern …' : 'Nachricht an alle'} maxLength={1000} />
        <select id="chat-an" value={an} onChange={(e) => setAn(e.target.value)} aria-label="An wen?">
          <option value="">an alle</option>
          <option value="sl">{me.rolle === 'sl' ? 'verdeckt (nur SL)' : 'nur an die SL'}</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              an {p.name}
            </option>
          ))}
        </select>
        <button type="submit">Senden</button>
      </form>
      <CheckForm stand={gameState} ich={me} befehl={command} meldung={message} />
      <SceneSelect />
    </div>
  )
}

const STATS: Array<[string, string]> = [
  ['wissen', 'Wissen'],
  ['weisheit', 'Weisheit'],
  ['wille', 'Wille'],
  ['wunsch', 'Wunsch'],
  ['str', 'Str'],
  ['spd', 'Spd'],
  ['dex', 'Dex'],
  ['cha', 'Cha'],
]

function CheckForm({ stand: gameState, ich: me, befehl: command, meldung: message }: Omit<Props, 'protokoll' | 'anwesenheit'>) {
  const c = contentFor(gameState)
  const own = [...c.figuren.values()].filter((f) => me.rolle === 'sl' || gameState.zuteilung[f.id] === me.id)
  const [character, setCharacter] = useState(own[0]?.id ?? '')
  const [value, setValue] = useState('weisheit')
  const [difficulty, setDifficulty] = useState<Difficulty>('normal')
  const [bonus, setBonus] = useState(0)
  const [skill, setSkill] = useState('')
  const sf = gameState.figuren[character]
  const practiced = !!skill && !!sf && skillsOf(sf.erschaffung).includes(skill)
  const num = (() => {
    if (!character) return 0
    const m = characterMental(c, character) as unknown as Record<string, number>
    const s = characterUnit(c, character).stats as unknown as Record<string, number>
    return m[value] ?? s[value] ?? 0
  })()
  if (own.length === 0) return null
  return (
    <details className="probe">
      <summary>Probe würfeln</summary>
      <div className="raster-2">
        <label>
          Figur
          <select id="probe-figur" value={character} onChange={(e) => setCharacter(e.target.value)}>
            {own.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name.split(' ')[0]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Wert ({num})
          <select id="probe-wert" value={value} onChange={(e) => setValue(e.target.value)}>
            {STATS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Schwierigkeit
          <select id="probe-schwierigkeit" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            <option value="leicht">Leicht (+30)</option>
            <option value="normal">Normal</option>
            <option value="schwer">Schwer (−20)</option>
            <option value="sehr_schwer">Sehr schwer (−40)</option>
            <option value="heroisch">Heroisch (−60)</option>
          </select>
        </label>
        <label>
          Fertigkeit{skill ? (practiced ? ` (geübt, +${SKILL_BONUS})` : ' (nicht geübt)') : ''}
          <select id="probe-fertigkeit" value={skill} onChange={(e) => setSkill(e.target.value)}>
            <option value="">(keine)</option>
            {SKILLS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sonstiges (±)
          <input id="probe-bonus" type="number" value={bonus} onChange={(e) => setBonus(Number(e.target.value) || 0)} />
        </label>
      </div>
      <button
        className="primaer"
        onClick={async () =>
          message(
            await command({
              typ: 'probe',
              wer: c.figuren.get(character)!.name.split(' ')[0]!,
              wert: STATS.find(([k]) => k === value)![1],
              zahl: num,
              schwierigkeit: difficulty,
              bonus,
              ...(practiced ? { fertigkeit: SKILL_BONUS } : {}),
              ...(skill ? { notiz: SKILLS.find((f) => f.id === skill)!.name } : {}),
            }),
          )
        }
      >
        W100 würfeln
      </button>
      {me.rolle === 'sl' && (
        <button
          title="Der Spieler dieser Figur sieht die Chance und würfelt selbst"
          onClick={async () =>
            message(
              await command({
                typ: 'probe_anfordern',
                figur: character,
                wert: value,
                schwierigkeit: difficulty,
                ...(bonus ? { bonus } : {}),
                ...(skill ? { fertigkeit: skill } : {}),
              }),
            )
          }
        >
          Beim Spieler anfordern
        </button>
      )}
      {me.rolle === 'sl' && (gameState.probenAnfragen ?? []).length > 0 && (
        <ul className="liste klein">
          {gameState.probenAnfragen!.map((a) => {
            const p = requestedCheck(c, gameState, a)
            return (
              <li key={a.id} className="zeile">
                <span className="wachsen">
                  offen: {p.wer} – {p.wertName} ({p.chance} %)
                </span>
                <button className="leise" onClick={async () => message(await command({ typ: 'probe_abbrechen', id: a.id }))}>
                  zurückziehen
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </details>
  )
}

/** Kampfszene an/aus – gilt nur für diesen Browser (E-82). */
function SceneSelect() {
  const [value, setValue] = useState<SceneSetting>(readSceneSetting)
  return (
    <label className="szenen-wahl">
      Kampfszenen
      <select
        value={value}
        onChange={(e) => {
          const v = e.target.value as SceneSetting
          writeSceneSetting(v)
          setValue(v)
        }}
      >
        <option value="an">immer zeigen</option>
        <option value="bosse">nur bei Bossen</option>
        <option value="aus">nicht zeigen</option>
      </select>
    </label>
  )
}

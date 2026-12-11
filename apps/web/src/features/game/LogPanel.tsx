/** Log of all events and chat; below it, roll checks. */
import { useEffect, useRef, useState } from 'react'
import { SKILL_BONUS, SKILLS, characterUnit, characterMental } from '@faden/content'
import type { Difficulty } from '@faden/rules'
import { requestedCheck, skillsOf, type Command, type StoredEvent, type GameState } from '@faden/game'
import type { Presence } from '../../lib/useGame.ts'
import type { Me } from '../../lib/api.ts'
import { describe, contentFor } from '../../lib/content.ts'
import { readSceneSetting, writeSceneSetting, type SceneSetting } from '../combat/CombatScene.tsx'

interface Props {
  state: GameState
  log: StoredEvent[]
  me: Me
  command: (b: Command) => Promise<string | null>
  message: (t: string | null) => void
  presence: Presence
}

export function LogPanel({ state: gameState, log: log, me: me, command: command, message: message, presence: presence }: Props) {
  const [text, setText] = useState('')
  /** '' = to everyone, 'gm' = GM only, otherwise player ID (whisper, E-103). */
  const [an, setAn] = useState('')
  const others = presence.player.filter((p) => !p.revoked && p.id !== me.id)
  const end = useRef<HTMLLIElement | null>(null)
  // Block body: scrollIntoView returns a promise in new browsers, which React would otherwise call as cleanup
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [log.length])

  return (
    <div className="protokoll-panel">
      <ol className="protokoll" aria-live="polite">
        {log.map((e) => {
          const ev = e.event
          const kind = ev.type === 'chat' ? (ev.gmOnly || ev.on ? 'chat verdeckt' : 'chat') : ev.type === 'combat' || ev.type === 'check' ? 'wurf' : 'system'
          return (
            <li key={e.seq} className={kind}>
              {ev.type === 'chat' && <strong>{ev.from}: </strong>}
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
          const f = await command({ type: 'chat', text, ...(an === 'gm' ? { gmOnly: true } : target ? { on: [target.id], toNames: [target.name] } : {}) })
          message(f)
          if (!f) setText('')
        }}
      >
        <input id="chat-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={an ? 'Flüstern …' : 'Nachricht an alle'} maxLength={1000} />
        <select id="chat-an" value={an} onChange={(e) => setAn(e.target.value)} aria-label="An wen?">
          <option value="">an alle</option>
          <option value="gm">{me.role === 'gm' ? 'verdeckt (nur SL)' : 'nur an die SL'}</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              an {p.name}
            </option>
          ))}
        </select>
        <button type="submit">Senden</button>
      </form>
      <CheckForm state={gameState} me={me} command={command} message={message} />
      <SceneSelect />
    </div>
  )
}

const STATS: Array<[string, string]> = [
  ['knowledge', 'Wissen'],
  ['wisdom', 'Weisheit'],
  ['will', 'Wille'],
  ['wish', 'Wunsch'],
  ['str', 'Str'],
  ['spd', 'Spd'],
  ['dex', 'Dex'],
  ['cha', 'Cha'],
]

function CheckForm({ state: gameState, me: me, command: command, message: message }: Omit<Props, 'log' | 'presence'>) {
  const c = contentFor(gameState)
  const own = [...c.characters.values()].filter((f) => me.role === 'gm' || gameState.assignment[f.id] === me.id)
  const [character, setCharacter] = useState(own[0]?.id ?? '')
  const [value, setValue] = useState('wisdom')
  const [difficulty, setDifficulty] = useState<Difficulty>('normal')
  const [bonus, setBonus] = useState(0)
  const [skill, setSkill] = useState('')
  const sf = gameState.characters[character]
  const practiced = !!skill && !!sf && skillsOf(sf.creation).includes(skill)
  const num = (() => {
    if (!character) return 0
    const m = characterMental(c, character) as unknown as Record<string, number>
    const s = characterUnit(c, character).stats as unknown as Record<string, number>
    return m[value] ?? s[value] ?? 0
  })()
  if (own.length === 0) return null
  return (
    <details className="check">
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
            <option value="easy">Leicht (+30)</option>
            <option value="normal">Normal</option>
            <option value="hard">Schwer (−20)</option>
            <option value="very_hard">Sehr schwer (−40)</option>
            <option value="heroic">Heroisch (−60)</option>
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
              type: 'check',
              who: c.characters.get(character)!.name.split(' ')[0]!,
              value: STATS.find(([k]) => k === value)![1],
              number: num,
              difficulty: difficulty,
              bonus,
              ...(practiced ? { skill: SKILL_BONUS } : {}),
              ...(skill ? { note: SKILLS.find((f) => f.id === skill)!.name } : {}),
            }),
          )
        }
      >
        W100 würfeln
      </button>
      {me.role === 'gm' && (
        <button
          title="Der Spieler dieser Figur sieht die Chance und würfelt selbst"
          onClick={async () =>
            message(
              await command({
                type: 'request_check',
                character: character,
                value: value,
                difficulty: difficulty,
                ...(bonus ? { bonus } : {}),
                ...(skill ? { skill: skill } : {}),
              }),
            )
          }
        >
          Beim Spieler anfordern
        </button>
      )}
      {me.role === 'gm' && (gameState.checkRequests ?? []).length > 0 && (
        <ul className="liste klein">
          {gameState.checkRequests!.map((a) => {
            const p = requestedCheck(c, gameState, a)
            return (
              <li key={a.id} className="zeile">
                <span className="wachsen">
                  offen: {p.who} – {p.statName} ({p.chance} %)
                </span>
                <button className="leise" onClick={async () => message(await command({ type: 'cancel_check', id: a.id }))}>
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

/** Combat scene on/off – applies only to this browser (E-82). */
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
        <option value="on">immer zeigen</option>
        <option value="bosses">nur bei Bossen</option>
        <option value="off">nicht zeigen</option>
      </select>
    </label>
  )
}

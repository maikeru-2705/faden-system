/** Log of all events and chat; below it, roll checks. */
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { useEffect, useRef, useState } from 'react'
import { MENTAL_LABEL, SKILL_BONUS, characterUnit, characterMental } from '@faden/content'
import { MENTAL_KEYS, type Difficulty } from '@faden/rules'
import { controllerOf, requestedCheck, skillsOf, type StoredEvent, type GameState } from '@faden/game'
import type { Presence } from '../../lib/useGame.ts'
import type { Me } from '../../lib/api.ts'
import { describe, contentFor, content } from '../../lib/content.ts'
import { SaveToVaultButton, VAULT_FOLDER } from '../vault/SaveToVault.tsx'
import { logNote, today } from '../vault/logNote.ts'
import { safeName } from '../vault/vaultFs.ts'

type Filter = 'all' | 'combat' | 'chat'

/** Name for the saved log: the running encounter, else "Protokoll". */
const encounterName = (s: GameState) => (s.encounter && content.encounters.get(s.encounter)?.name) || 'Protokoll'
const FILTERS: Array<[Filter, string]> = [
  ['all', 'Alle'],
  ['combat', 'Würfe'],
  ['chat', 'Chat'],
]

interface Props {
  state: GameState
  log: StoredEvent[]
  me: Me
  presence: Presence
}

export function LogPanel({ state: gameState, log, me, presence }: Props) {
  const command = useCommand()
  const message = useNotify()
  const [text, setText] = useState('')
  /** '' = to everyone, 'gm' = GM only, otherwise player ID (whisper, E-103). */
  const [an, setAn] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const others = presence.player.filter((p) => !p.revoked && p.id !== me.id)
  const end = useRef<HTMLLIElement | null>(null)
  // Block body: scrollIntoView returns a promise in new browsers, which React would otherwise call as cleanup
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [log.length, filter])

  return (
    <div className="log-panel">
      <nav className="log-filter" aria-label="Protokoll filtern">
        {FILTERS.map(([k, name]) => (
          <button key={k} className="quiet" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {name}
          </button>
        ))}
        <SaveToVaultButton
          label="In den Vault"
          replace={false}
          path={`${VAULT_FOLDER}/Protokolle/${today()} ${safeName(encounterName(gameState))}.md`}
          text={() =>
            logNote(
              `${encounterName(gameState)} – ${today()}`,
              log.map((e) => ({ time: e.time, text: describe(e, gameState), ...(e.event.type === 'chat' ? { from: e.event.from } : {}) })),
            )
          }
        />
      </nav>
      <ol className="log" aria-live="polite">
        {log.map((e) => {
          const ev = e.event
          const group: Filter = ev.type === 'chat' ? 'chat' : ev.type === 'combat' || ev.type === 'check' ? 'combat' : 'all'
          if (filter !== 'all' && group !== filter) return null
          const kind = ev.type === 'chat' ? (ev.gmOnly || ev.on ? 'chat hidden' : 'chat') : group === 'combat' ? 'throw' : 'system'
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
        className="line-row log-chat"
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
        <select id="chat-to" value={an} onChange={(e) => setAn(e.target.value)} aria-label="An wen?">
          <option value="">an alle</option>
          <option value="gm">{me.role === 'gm' ? 'verdeckt (nur SL)' : 'nur an die Spielleitung'}</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              an {p.name}
            </option>
          ))}
        </select>
        <button type="submit">Senden</button>
      </form>
      <CheckForm state={gameState} me={me} />
    </div>
  )
}

const STATS = (): Array<[string, string]> => [
  ...MENTAL_KEYS.map((k): [string, string] => [k, MENTAL_LABEL[k]]),
  ['str', 'Str'],
  ['spd', 'Spd'],
  ['dex', 'Dex'],
  ['cha', 'Cha'],
]

function CheckForm({ state: gameState, me }: Omit<Props, 'log' | 'presence'>) {
  const command = useCommand()
  const message = useNotify()
  const c = contentFor(gameState)
  const own = [...c.characters.values()].filter((f) => me.role === 'gm' || controllerOf(gameState, f.id) === me.id)
  const [character, setCharacter] = useState(own[0]?.id ?? '')
  const [value, setValue] = useState('wisdom')
  const [difficulty, setDifficulty] = useState<Difficulty>('normal')
  const [bonus, setBonus] = useState(0)
  const [skill, setSkill] = useState('')
  const sf = gameState.characters[character]
  const practiced = !!skill && !!sf && skillsOf(c, sf.creation).includes(skill)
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
          <select id="check-character" value={character} onChange={(e) => setCharacter(e.target.value)}>
            {own.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name.split(' ')[0]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Wert ({num})
          <select id="check-value" value={value} onChange={(e) => setValue(e.target.value)}>
            {STATS().map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Schwierigkeit
          <select id="check-difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            <option value="easy">Leicht (+30)</option>
            <option value="normal">Normal</option>
            <option value="hard">Schwer (−20)</option>
            <option value="very_hard">Sehr schwer (−40)</option>
            <option value="heroic">Heroisch (−60)</option>
          </select>
        </label>
        <label>
          Fertigkeit{skill ? (practiced ? ` (geübt, +${SKILL_BONUS})` : ' (nicht geübt)') : ''}
          <select id="check-skill" value={skill} onChange={(e) => setSkill(e.target.value)}>
            <option value="">(keine)</option>
            {[...c.skills.values()].map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sonstiges (±)
          <input id="check-bonus" type="number" value={bonus} onChange={(e) => setBonus(Number(e.target.value) || 0)} />
        </label>
      </div>
      <button
        className="primary"
        onClick={async () =>
          message(
            await command({
              type: 'check',
              character,
              who: c.characters.get(character)!.name.split(' ')[0]!,
              value: STATS().find(([k]) => k === value)![1],
              number: num,
              difficulty,
              bonus,
              ...(practiced ? { skill: SKILL_BONUS } : {}),
              ...(skill ? { note: c.skills.get(skill)?.name ?? skill } : {}),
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
                character,
                value,
                difficulty,
                ...(bonus ? { bonus } : {}),
                ...(skill ? { skill } : {}),
              }),
            )
          }
        >
          Beim Spieler anfordern
        </button>
      )}
      {me.role === 'gm' && (gameState.checkRequests ?? []).length > 0 && (
        <ul className="list small">
          {gameState.checkRequests!.map((a) => {
            const p = requestedCheck(c, gameState, a)
            return (
              <li key={a.id} className="line-row">
                <span className="grow">
                  offen: {p.who} – {p.statName} ({p.chance} %)
                </span>
                <button className="quiet" onClick={async () => message(await command({ type: 'cancel_check', id: a.id }))}>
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

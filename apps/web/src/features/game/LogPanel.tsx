/** Log of all events and chat; below it, roll checks. */
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { Select } from '../../components/Select.tsx'
import { useEffect, useRef, useState } from 'react'
import { CHECK_DIFFICULTY_LABEL, MENTAL_LABEL, SKILL_BONUS, characterUnit, characterMental } from '@faden/content'
import { MENTAL_KEYS, probeChance, type Difficulty } from '@faden/rules'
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
          const group: Filter =
            ev.type === 'chat'
              ? 'chat'
              : ev.type === 'combat' || ev.type === 'check' || ev.type === 'check/opposed' || ev.type === 'dice/rolled'
                ? 'combat'
                : 'all'
          if (filter !== 'all' && group !== filter) return null
          const text = describe(e, gameState)
          if (!text) return null
          const kind = ev.type === 'chat' ? (ev.gmOnly || ev.on ? 'chat hidden' : 'chat') : group === 'combat' ? 'throw' : 'system'
          return (
            <li key={e.seq} className={kind}>
              {ev.type === 'chat' && <strong>{ev.from}: </strong>}
              {text}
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
        <Select id="chat-to" value={an} onChange={(e) => setAn(e.target.value)} aria-label="An wen?">
          <option value="">an alle</option>
          <option value="gm">{me.role === 'gm' ? 'verdeckt (nur SL)' : 'nur an die Spielleitung'}</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              an {p.name}
            </option>
          ))}
        </Select>
        <button type="submit">Senden</button>
      </form>
      <CheckForm state={gameState} me={me} />
      {me.role === 'gm' && <GroupAndOpposed state={gameState} />}
      <DiceRoller />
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
          <Select id="check-character" value={character} onChange={(e) => setCharacter(e.target.value)}>
            {own.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name.split(' ')[0]}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Wert ({num})
          <Select id="check-value" value={value} onChange={(e) => setValue(e.target.value)}>
            {STATS().map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </label>
        <fieldset className="difficulty-choice">
          <legend>Schwierigkeit – Chance</legend>
          {(['easy', 'normal', 'hard', 'very_hard', 'heroic'] as Difficulty[]).map((d) => (
            <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}>
              {CHECK_DIFFICULTY_LABEL[d]}
              <small>{probeChance({ value: num, difficulty: d, skill: practiced ? SKILL_BONUS : 0, bonus })} %</small>
            </button>
          ))}
        </fieldset>
        <label>
          Fertigkeit{skill ? (practiced ? ` (geübt, +${SKILL_BONUS})` : ' (nicht geübt)') : ''}
          <Select id="check-skill" value={skill} onChange={(e) => setSkill(e.target.value)}>
            <option value="">(keine)</option>
            {[...c.skills.values()].map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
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
                  offen: {p.who} – {p.statName} ({p.chance} %){a.group ? ' · Gruppe' : ''}
                  {(a.helpers ?? []).map((h) => (
                    <button
                      key={h}
                      className="quiet"
                      title="Hilfe entfernen"
                      onClick={async () => message(await command({ type: 'help_check', request: a.id, helper: h, remove: true }))}
                    >
                      + {c.characters.get(h)?.name.split(' ')[0] ?? h} ✕
                    </button>
                  ))}
                </span>
                <button
                  title="Selbst würfeln, z. B. für Figuren ohne Spieler"
                  onClick={async () =>
                    message(await command({ type: 'check', request: a.id, who: p.who, value: p.statName, number: p.number, difficulty: a.difficulty }))
                  }
                >
                  würfeln
                </button>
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

const DICE = [4, 6, 8, 10, 12, 20, 100]

/** Free dice for the table: everyone sees the roll in the log and on the roll card. */
function DiceRoller() {
  const command = useCommand()
  const message = useNotify()
  const [count, setCount] = useState(1)
  return (
    <details className="check">
      <summary>Würfel</summary>
      <label>
        Anzahl
        <input type="number" min={1} max={10} value={count} onChange={(e) => setCount(Math.min(10, Math.max(1, Number(e.target.value) || 1)))} />
      </label>
      <div className="button-row">
        {DICE.map((d) => (
          <button key={d} onClick={async () => message(await command({ type: 'roll_dice', sides: d, count }))}>
            W{d}
          </button>
        ))}
      </div>
    </details>
  )
}

/** GM: a group check (everyone asked rolls; at least half must succeed) and an opposed check against another figure. */
function GroupAndOpposed({ state: gameState }: { state: GameState }) {
  const command = useCommand()
  const message = useNotify()
  const c = contentFor(gameState)
  const people = [...c.characters.values()]
  const [chosen, setChosen] = useState<string[]>([])
  const [value, setValue] = useState('wisdom')
  const [difficulty, setDifficulty] = useState<Difficulty>('normal')
  const [a, setA] = useState('')
  const [against, setAgainst] = useState('')
  const [valueB, setValueB] = useState('wisdom')
  if (people.length < 2) return null
  return (
    <details className="check">
      <summary>Gruppen- und Vergleichsprobe</summary>
      <fieldset className="statuses-choice">
        <legend>Gruppenprobe: wer würfelt?</legend>
        {people.map((f) => (
          <label key={f.id} className="check">
            <input
              type="checkbox"
              checked={chosen.includes(f.id)}
              onChange={(e) => setChosen(e.target.checked ? [...chosen, f.id] : chosen.filter((x) => x !== f.id))}
            />
            {f.name.split(' ')[0]}
          </label>
        ))}
      </fieldset>
      <div className="raster-2">
        <label>
          Wert
          <Select value={value} onChange={(e) => setValue(e.target.value)}>
            {STATS().map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Schwierigkeit
          <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            {(['easy', 'normal', 'hard', 'very_hard', 'heroic'] as Difficulty[]).map((d) => (
              <option key={d} value={d}>
                {CHECK_DIFFICULTY_LABEL[d]}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <button disabled={chosen.length < 2} onClick={async () => message(await command({ type: 'request_group_check', characters: chosen, value, difficulty }))}>
        Gruppenprobe fordern (die Hälfte muss gelingen)
      </button>
      <fieldset className="statuses-choice">
        <legend>Vergleichsprobe: beide würfeln, der größere Abstand gewinnt (Gleichstand: der Verteidiger)</legend>
        <div className="raster-2">
          <label>
            Wer fordert heraus?
            <Select value={a} onChange={(e) => setA(e.target.value)}>
              <option value="">–</option>
              {people.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name.split(' ')[0]}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Gegen
            <Select value={against} onChange={(e) => setAgainst(e.target.value)}>
              <option value="">–</option>
              {people.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name.split(' ')[0]}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Wert (Angreifer)
            <Select value={value} onChange={(e) => setValue(e.target.value)}>
              {STATS().map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Wert (Verteidiger)
            <Select value={valueB} onChange={(e) => setValueB(e.target.value)}>
              {STATS().map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <button
          disabled={!a || !against || a === against}
          onClick={async () => message(await command({ type: 'opposed_check', character: a, value, against, againstValue: valueB }))}
        >
          Vergleichsprobe würfeln
        </button>
      </fieldset>
    </details>
  )
}

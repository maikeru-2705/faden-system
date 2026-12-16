/** GM tools during an encounter: barriers, announcements, enemy turn, outcome, victory and reinforcements. */
import { type UnitState, type GameState, type Command, gambitAnnounceable, openEnemies, enemySuggestion, victoryState } from '@faden/game'
import { Select } from '../../../components/Select.tsx'
import { useState } from 'react'
import { content, contentFor } from '../../../lib/content.ts'
import { Help } from '../../../components/Help.tsx'

/** Circles of a barrier (E-124): display, release seals (the turn), break a circle (a spoken sentence). */
export function BarrierTool({ e, state: gameState, execute }: { e: UnitState; state: GameState; execute: (b: Command) => Promise<void> | void }) {
  const b = e.barrier!
  const total = content.enemies.get(e.source.kind === 'enemy' ? e.source.template : '')?.barrier?.circles ?? b.circles
  const heirs = Object.values(gameState.units).filter((u) => u.side === 'player' && u.active)
  const [who, setWho] = useState('')
  return (
    <fieldset>
      <legend>Kreise (Barriere)</legend>
      <div className="barrier-display" aria-label={`${b.circles} von ${total} Kreisen`}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`circle ${i >= b.circles ? 'broken' : b.sealed ? 'sealed' : ''}`} />
        ))}
        <span className="muted small">{b.sealed ? 'versiegelt – Treffer bewirken nichts' : `äußerer Kreis ${b.points}/${b.max}`}</span>
      </div>
      <div className="button-row">
        {b.sealed && <button onClick={() => execute({ type: 'open_barrier', id: e.id })}>Siegel lösen (die Wende)</button>}
        <Select value={who} onChange={(x) => setWho(x.target.value)} aria-label="Wer spricht den Satz?">
          <option value="">ohne Grund</option>
          {heirs.map((u) => (
            <option key={u.id} value={u.name}>
              {u.name} spricht den Satz
            </option>
          ))}
        </Select>
        <button disabled={b.circles <= 0} onClick={() => execute({ type: 'break_circle', id: e.id, ...(who ? { reason: `${who} spricht den Satz` } : {}) })}>
          Kreis brechen
        </button>
      </div>
    </fieldset>
  )
}
/** Announce a gambit (E-124): the tiles glow for everyone until the GM executes the side. */
export function Announce({ e, state: gameState, execute }: { e: UnitState; state: GameState; execute: (b: Command) => Promise<void> | void }) {
  const c = contentFor(gameState)
  const gambits = [...c.abilities.values()]
    .filter((f) => f.effects.some((x) => x.type === 'gambit'))
    .filter(
      (f) =>
        gambitAnnounceable(c, gameState, e, f.id).length > 0 &&
        (e.source.kind === 'enemy' ? c.enemies.get(e.source.template)?.abilities.includes(f.id) : false),
    )
  if (!gambits.length) return null
  return (
    <details>
      <summary>Gambit ankündigen</summary>
      {gambits.map((f) => (
        <div key={f.id}>
          <strong>{f.name}</strong>
          <div className="button-row">
            {gambitAnnounceable(c, gameState, e, f.id).map((o) => (
              <button key={o.id} onClick={() => execute({ type: 'announce', id: e.id, ability: f.id, option: o.id })}>
                {o.text}
              </button>
            ))}
          </div>
        </div>
      ))}
    </details>
  )
}
/** Announced sides (E-124): execute (in the phase of the unit) or discard. */
export function Announcements({ state: gameState, execute }: { state: GameState; execute: (b: Command) => Promise<void> | void }) {
  return (
    <>
      <h2>Angekündigt</h2>
      <ul className="announcements">
        {(gameState.announcements ?? []).map((a) => {
          const from = gameState.units[a.from]
          const turnOf = from && from.side === gameState.phase && !from.hasActed
          return (
            <li key={a.id}>
              <span>
                {from?.name}: <strong>{content.abilities.get(a.ability)?.name ?? a.ability}</strong> · {a.tiles.length} Felder
              </span>
              <button
                className="primary"
                disabled={!turnOf}
                title={turnOf ? '' : 'In der Phase der Einheit, solange sie handeln kann'}
                onClick={() => execute({ type: 'execute_announced', announcement: a.id })}
              >
                Ausführen
              </button>
              <button className="quiet" onClick={() => execute({ type: 'discard_announcement', announcement: a.id })}>
                Verwerfen
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}
/** Enemy phase (E-78): proposal per enemy, execute individually or all. Dragging by hand still works. */
export function EnemyTurn({ state: gameState, execute }: { state: GameState; execute: (b: Command) => Promise<void> | void }) {
  const [running, setRunning] = useState(false)
  const c = contentFor(gameState)
  const open = openEnemies(c, gameState)
  if (open.length === 0) return <p className="hint">Alle Gegner haben gehandelt. Jetzt die Gegnerphase beenden.</p>
  const go = async (b: Command) => {
    setRunning(true)
    await execute(b)
    setRunning(false)
  }
  return (
    <div className="enemy-turn">
      <div className="line-row">
        <strong className="grow">Gegnerzug ({open.length} offen)</strong>
        <button className="primary" disabled={running} onClick={() => go({ type: 'enemy_turn' })}>
          Alle ausführen
        </button>
      </div>
      <ul className="list small">
        {open.map((e) => {
          const v = enemySuggestion(c, gameState, e.id)
          return (
            <li key={e.id} className="enemy-turn-line-row">
              <span>
                <strong>{e.name}</strong>
                {v && (v.tile[0] !== e.x || v.tile[1] !== e.y) ? ` → [${v.tile[0]}, ${v.tile[1]}]` : ''}
                <br />
                <span className="muted">{v?.text ?? '–'}</span>
              </span>
              <button disabled={running || !v} onClick={() => go({ type: 'enemy_turn', id: e.id })}>
                Ausführen
              </button>
            </li>
          )
        })}
      </ul>
      <p className="hint">Lieber selbst ziehen? Gegner auf der Karte anklicken und wie eine eigene Einheit bewegen.</p>
    </div>
  )
}
/**
 * Victory, defeat, abort (E-138). Once the outcome is set, everyone sees the overlay above the map;
 * "Abschließen" ends the encounter with it, "Weiterkämpfen" takes it back (then no longer automatic).
 */
export function OutcomeControls({ state: gameState, execute }: { state: GameState; execute: (b: Command) => void }) {
  const a = gameState.outcome
  if (a)
    return (
      <div className={`outcome-controls ${a.kind}`} role="status">
        <p>
          <strong>{a.kind === 'victory' ? 'Sieg' : 'Niederlage'}</strong>
          {a.auto ? ' – von selbst erkannt' : ''}
          {a.reason ? `: ${a.reason}` : ''}. Alle sehen die Einblendung; die Karte ist gesperrt.
        </p>
        <div className="button-row">
          <button className="primary" onClick={() => execute({ type: 'end_encounter' })}>
            Abschließen
          </button>
          <button
            className="quiet"
            title="Ausgang zurücknehmen; in dieser Begegnung dann nicht mehr von selbst"
            onClick={() => execute({ type: 'encounter_outcome', kind: null })}
          >
            Zurücknehmen, weiterkämpfen
          </button>
        </div>
      </div>
    )
  return (
    <div className="button-row">
      <button title="Sieg ausrufen: Einblendung für alle, dann abschließen" onClick={() => execute({ type: 'encounter_outcome', kind: 'victory' })}>
        Gewonnen
      </button>
      <button title="Niederlage ausrufen: Einblendung für alle, dann abschließen" onClick={() => execute({ type: 'encounter_outcome', kind: 'defeat' })}>
        Verloren
      </button>
      <button className="quiet" title="Abrupt beenden, ohne Sieg oder Niederlage" onClick={() => execute({ type: 'end_encounter' })}>
        Begegnung abbrechen
      </button>
    </div>
  )
}
/** Victory notice (E-80): condition met but no outcome (the GM took it back, E-138). */
export function Victory({ state: gameState, execute }: { state: GameState; execute: (b: Command) => void }) {
  const s = victoryState(contentFor(gameState), gameState)
  if (!s?.fulfilled || gameState.outcome) return null
  const b = gameState.encounter ? content.encounters.get(gameState.encounter) : undefined
  return (
    <div className="victory" role="status">
      <strong>
        Sieg?{' '}
        {s.rows
          .filter((z) => z.fulfilled)
          .map((z) => z.text)
          .join(' · ')}{' '}
        – erfüllt.
      </strong>
      {b && <p className="hint">Siegbedingung: {b.victoryCondition}</p>}
      <button
        className="primary"
        onClick={() =>
          execute({
            type: 'encounter_outcome',
            kind: 'victory',
            reason: s.rows
              .filter((z) => z.fulfilled)
              .map((z) => z.text)
              .join(' · '),
          })
        }
      >
        Gewonnen
      </button>
    </div>
  )
}
export function Reinforcement({ state: gameState, execute }: { state: GameState; execute: (b: Command) => void }) {
  const waitingOnes = Object.values(gameState.units).filter((e) => !e.active && e.status === 'awaiting_deployment')
  if (waitingOnes.length === 0) return null
  return (
    <div>
      <Help align="start">Verstärkung: ohne Bedingung kommt sie von selbst zu Beginn der Gegnerphase ihrer Runde; mit Bedingung lässt du sie erscheinen.</Help>
      <ul className="list small">
        {waitingOnes.map((e) => (
          <li key={e.id} className="enemy-turn-line-row">
            <span>
              {e.name}{' '}
              <span className="muted">{e.use ? `Runde ${e.use.round}${e.use.condition ? ` · Bedingung: ${e.use.condition}` : ' · automatisch'}` : ''}</span>
            </span>
            <button onClick={() => execute({ type: 'gm_unit', id: e.id, patch: { active: true, status: 'ready' } })}>Jetzt</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

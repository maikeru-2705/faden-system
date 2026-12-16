/** "Eingreifen" area of the GM panel: change the selected unit directly (HP, counters, statuses, position, turn, downed, on/off the field). */
import { content } from '../../../lib/content.ts'
import { Select } from '../../../components/Select.tsx'
import { GameIcon } from '../../../components/GameIcon.tsx'
import { STATUS_ICON } from '../../../lib/gameIcons.ts'
import {
  counterOf,
  withCounter,
  thisPhaseEnd,
  hasStatus,
  withStatus,
  nextPhaseEnd,
  STATUS_NAME,
  type Command,
  type UnitState,
  type GameState,
  type StatusKind,
} from '@faden/game'
import { BarrierTool, Announce } from './EncounterControls.tsx'
import { GiveItem } from './ExplorationControls.tsx'
import { EmptyState } from '../../../components/EmptyState.tsx'

const STATUSES: StatusKind[] = ['rooted', 'incapacitated', 'burdened', 'marked', 'empowered']

export function InterveneArea({
  state: gameState,
  execute,
  selection,
  relocate,
  setRelocate,
}: {
  state: GameState
  execute: (x: Command) => Promise<void>
  selection: UnitState | null
  relocate: boolean
  setRelocate: (v: boolean) => void
}) {
  if (!selection) return <EmptyState icon="person">Eine Einheit auf der Karte anklicken.</EmptyState>
  return (
    <section className="panel">
      <h2>Eingreifen: {selection.name}</h2>
      {selection.barrier && <BarrierTool e={selection} state={gameState} execute={execute} />}
      <Announce e={selection} state={gameState} execute={execute} />
      <GiveItem id={selection.id} execute={execute} />
      <div className="raster-2">
        <label>
          HP
          <input
            id="gm-hp"
            type="number"
            min={0}
            max={selection.maxHp}
            defaultValue={selection.hp}
            key={`${selection.id}-${selection.hp}`}
            onBlur={(e) => execute({ type: 'gm_unit', id: selection.id, patch: { hp: Math.max(0, Math.min(selection.maxHp, Number(e.target.value))) } })}
          />
        </label>
        {[...content.counters.values()].map((def) => (
          <label key={def.id}>
            {def.name}
            <Select
              id={`gm-counter-${def.id}`}
              value={counterOf(selection, def.id)}
              onChange={(e) =>
                execute({ type: 'gm_unit', id: selection.id, patch: { counters: withCounter(content, selection, def.id, Number(e.target.value)) } })
              }
            >
              {Array.from({ length: def.max + 1 }, (_, n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </label>
        ))}
      </div>
      <fieldset className="statuses-choice">
        <legend>Zustände</legend>
        {STATUSES.map((kind) => (
          <label key={kind} className="check" title={kind === 'empowered' ? 'bis Ende dieser Phase' : 'bis Ende der nächsten eigenen Phase'}>
            <input
              type="checkbox"
              checked={hasStatus(selection, kind)}
              onChange={(ev) =>
                execute({
                  type: 'gm_unit',
                  id: selection.id,
                  patch: {
                    statuses: ev.target.checked
                      ? withStatus(selection.statuses, {
                          kind,
                          source: 'SL',
                          until: kind === 'empowered' ? thisPhaseEnd(gameState) : nextPhaseEnd(gameState, selection.side),
                        })
                      : (selection.statuses ?? []).filter((z) => z.kind !== kind),
                  },
                })
              }
            />
            <GameIcon name={STATUS_ICON[kind]} size={16} /> {STATUS_NAME[kind]}
          </label>
        ))}
      </fieldset>
      <div className="button-row">
        <button className={relocate ? 'primary' : ''} onClick={() => setRelocate(!relocate)}>
          {relocate ? 'Feld anklicken …' : 'Versetzen'}
        </button>
        <button onClick={() => execute({ type: 'gm_unit', id: selection.id, patch: { hasMoved: false, hasActed: false } })}>Zug zurückgeben</button>
        {selection.downed ? (
          <button onClick={() => execute({ type: 'gm_unit', id: selection.id, patch: { downed: null, hp: Math.max(1, selection.hp) } })}>
            Aufstehen lassen
          </button>
        ) : (
          selection.side === 'player' && (
            <button
              onClick={() => execute({ type: 'gm_unit', id: selection.id, patch: { hp: 0, downed: { kind: 'countdown', remaining: 2, carried: false } } })}
            >
              Zu Boden
            </button>
          )
        )}
        <button
          onClick={() => execute({ type: 'gm_unit', id: selection.id, patch: { active: !selection.active, status: selection.active ? 'retreated' : 'ready' } })}
        >
          {selection.active ? 'Vom Feld nehmen' : 'Aufs Feld'}
        </button>
      </div>
    </section>
  )
}

/** "Eingreifen" area of the GM panel: change the selected unit directly (HP, torpor, statuses, position, turn, downed, on/off the field). */
import { thisPhaseEnd, hasStatus, withStatus, nextPhaseEnd, STATUS_NAME, type Command, type UnitState, type GameState, type StatusKind } from '@faden/game'
import { BarrierTool, Announce } from './EncounterControls.tsx'
import { GiveItem } from './ExplorationControls.tsx'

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
  if (!selection)
    return (
      <section className="panel empty-hint">
        <p className="hint">Eine Einheit auf der Karte anklicken: HP, Erstarrung, Versetzen, Zug zurückgeben, Gegenstände.</p>
      </section>
    )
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
        <label>
          Erstarrung
          <select
            id="gm-torpor"
            value={selection.torpor}
            onChange={(e) => execute({ type: 'gm_unit', id: selection.id, patch: { torpor: Number(e.target.value) } })}
          >
            {[0, 1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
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
            {STATUS_NAME[kind]}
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

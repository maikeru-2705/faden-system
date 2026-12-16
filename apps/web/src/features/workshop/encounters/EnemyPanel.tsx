/** Enemy panel of the encounter editor: what a click on a free tile places, or the selected enemy's fields. */
import { BEHAVIORS, type Encounter, ENEMY_ROLE_LABEL } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import type { GameState } from '@faden/game'
import { content } from '../../../lib/content.ts'
import { EnemyFields } from './EnemyFields.tsx'
import { Enemy, BEHAVIOR_NAME, enemyName } from './model.ts'

/** Template, level and behavior of the next enemy placed with a click. */
export type Placement = Pick<Enemy, 'template' | 'level' | 'behavior'>

export function EnemyPanel({
  b,
  change,
  selected,
  setSelected,
  placement,
  setPlacement,
  state: gameState,
}: {
  b: Encounter
  change: (f: (b: Encounter) => Encounter, step?: boolean) => void
  selected: number | null
  setSelected: (i: number | null) => void
  placement: Placement
  setPlacement: (p: Placement) => void
  state: GameState
}) {
  const gw = selected !== null ? b.enemies[selected] : undefined
  const { template, level, behavior } = placement
  return (
    <section className="panel">
      <h2>Gegner</h2>
      {gw ? (
        <div className="actions">
          <p className="hint">Ausgewählt. Freies Feld anklicken = versetzen, Entf = löschen, Esc = abwählen.</p>
          <EnemyFields
            state={gameState}
            g={gw}
            set={(newEnemy) => change((x) => ({ ...x, enemies: x.enemies.map((g, i) => (i === selected ? newEnemy : g)) }), false)}
          />
          <div className="button-row">
            <button
              onClick={() => {
                change((x) => ({ ...x, enemies: x.enemies.filter((_, i) => i !== selected) }))
                setSelected(null)
              }}
            >
              Löschen
            </button>
            <button className="quiet" onClick={() => setSelected(null)}>
              Fertig
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <p className="hint">Freies Feld anklicken setzt einen Gegner. Gegner anklicken wählt ihn aus.</p>
          <div className="raster-2">
            <label>
              Vorlage
              <Select value={template} onChange={(e) => setPlacement({ ...placement, template: e.target.value })}>
                {[...content.enemies.values()].map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({ENEMY_ROLE_LABEL[g.role] ?? g.role})
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Stufe
              <input
                type="number"
                min={1}
                max={60}
                value={level}
                onChange={(e) => setPlacement({ ...placement, level: Math.max(1, Number(e.target.value) || 1) })}
              />
            </label>
            <label>
              Verhalten
              <Select value={behavior} onChange={(e) => setPlacement({ ...placement, behavior: e.target.value as Enemy['behavior'] })}>
                {BEHAVIORS.map((v) => (
                  <option key={v} value={v}>
                    {BEHAVIOR_NAME[v]}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        </div>
      )}
      {b.enemies.length > 0 && (
        <ul className="list small">
          {b.enemies.map((g, i) => (
            <li key={i}>
              <button className={`zones-button ${i === selected ? 'selected' : ''}`} onClick={() => setSelected(i === selected ? null : i)}>
                {enemyName(g)} · Stufe {g.level} · [{g.tile[0]}, {g.tile[1]}]{g.behavior !== 'attack' ? ` · ${BEHAVIOR_NAME[g.behavior]}` : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

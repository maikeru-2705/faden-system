/** Enemies of an encounter: the fields of one enemy and the list of reinforcements. */
import { BEHAVIORS, type Encounter, ENEMY_ROLE_LABEL } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import type { GameState } from '@faden/game'
import { content, heroOptions } from '../../../lib/content.ts'
import { DialoguesEditor } from '../DialoguesEditor.tsx'
import { Enemy, BEHAVIOR_NAME, Reinforcement } from './model.ts'

export function EnemyFields({ g, set, state: gameState }: { g: Enemy; set: (g: Enemy) => void; state: GameState }) {
  const template = content.enemies.get(g.template)
  const ownName = g.name ?? template?.name ?? g.template
  return (
    <>
      <div className="raster-2">
        <label>
          Vorlage
          <Select value={g.template} onChange={(e) => set({ ...g, template: e.target.value })}>
            {[...content.enemies.values()].map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({ENEMY_ROLE_LABEL[x.role] ?? x.role})
              </option>
            ))}
          </Select>
        </label>
        <label>
          Stufe
          <input type="number" min={1} max={60} value={g.level} onChange={(e) => set({ ...g, level: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
        <label>
          Eigener Name
          <input value={g.name ?? ''} placeholder="leer = Name der Vorlage" onChange={(e) => set({ ...g, name: e.target.value || undefined })} />
        </label>
        <label>
          Verhalten
          <Select value={g.behavior} onChange={(e) => set({ ...g, behavior: e.target.value as Enemy['behavior'] })}>
            {BEHAVIORS.map((v) => (
              <option key={v} value={v}>
                {BEHAVIOR_NAME[v]}
              </option>
            ))}
          </Select>
        </label>
        <label className="full">
          Notiz (nur SL)
          <input value={g.note ?? ''} onChange={(e) => set({ ...g, note: e.target.value || undefined })} />
        </label>
      </div>
      <details className="fold" open={(g.dialogues?.length ?? 0) > 0 || undefined}>
        <summary>
          Kampfgespräche ({g.dialogues?.length ?? 0} eigene, {template?.dialogues.length ?? 0} aus der Vorlage)
        </summary>
        <DialoguesEditor
          value={g.dialogues ?? []}
          set={(gs) => set({ ...g, dialogues: gs.length ? gs : undefined })}
          characters={heroOptions(gameState)}
          enemyName={ownName}
          hint={`Nur in dieser Begegnung. Ersetzt das Gespräch der Vorlage mit derselben Spielerfigur (bzw. das allgemeine); die übrigen der Vorlage gelten weiter.${template?.dialogues.length ? ` Vorlage: ${template.dialogues.map((x) => (x.withValue ? (content.characters.get(x.withValue)?.name ?? x.withValue) : 'allgemein')).join(', ')}.` : ''}`}
        />
      </details>
    </>
  )
}
export function ReinforcementList({ b, change }: { b: Encounter; change: (f: (b: Encounter) => Encounter, step?: boolean) => void }) {
  const map = content.maps.get(b.map)
  const zones = map?.zones ?? []
  const set = (i: number, v: Reinforcement, step = false) => change((x) => ({ ...x, reinforcement: x.reinforcement.map((y, j) => (j === i ? v : y)) }), step)
  return (
    <details className="panel fold" open={b.reinforcement.length > 0 || undefined}>
      <summary>Verstärkung ({b.reinforcement.length})</summary>
      {b.reinforcement.map((v, i) => (
        <div key={i} className="reinforcements-line-row">
          <div className="raster-2">
            <label>
              Runde
              <input type="number" min={1} value={v.round} onChange={(e) => set(i, { ...v, round: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Anzahl
              <input type="number" min={1} value={v.count} onChange={(e) => set(i, { ...v, count: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Vorlage
              <Select value={v.template} onChange={(e) => set(i, { ...v, template: e.target.value })}>
                {[...content.enemies.values()].map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Stufe
              <input type="number" min={1} max={60} value={v.level} onChange={(e) => set(i, { ...v, level: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Zone
              <Select value={v.zone ?? ''} onChange={(e) => set(i, { ...v, zone: e.target.value || undefined }, true)}>
                <option value="">(keine)</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Bedingung (nur SL)
              <input value={v.condition ?? ''} onChange={(e) => set(i, { ...v, condition: e.target.value || undefined })} />
            </label>
          </div>
          <button className="quiet" onClick={() => change((x) => ({ ...x, reinforcement: x.reinforcement.filter((_, j) => j !== i) }))}>
            Welle entfernen
          </button>
        </div>
      ))}
      <button
        onClick={() =>
          change((x) => ({
            ...x,
            reinforcement: [
              ...x.reinforcement,
              {
                round: 2,
                template: x.enemies[0]?.template ?? [...content.enemies.keys()][0]!,
                level: x.enemies[0]?.level ?? 10,
                count: 1,
                tiles: [],
                zone: zones.find((z) => z.kind === 'reinforcement')?.id,
              },
            ],
          }))
        }
      >
        Welle hinzufügen
      </button>
      {b.reinforcement.some((v) => !v.zone && v.tiles.length === 0) && <p className="warn">Jede Welle braucht eine Zone (oder Felder).</p>}
    </details>
  )
}

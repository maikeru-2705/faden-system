/** Basic data of an encounter: name, place, map, difficulty, and the budget against the heroes' levels. */
import { useState } from 'react'
import { Select } from '../../../components/Select.tsx'
import type { GameState } from '@faden/game'
import { budgetOf, DIFFICULTY_TARGET, type Encounter } from '@faden/content'
import { content } from '../../../lib/content.ts'
import { DIFFICULTIES } from './model.ts'

/** Changing the map clears enemies, reinforcements and victory conditions (their tiles and zones belong to the old map). */
export function EncounterBasics({
  b,
  change,
  onMapChange,
  state: gameState,
}: {
  b: Encounter
  change: (f: (b: Encounter) => Encounter, step?: boolean) => void
  onMapChange: () => void
  state: GameState
}) {
  // The levels of the released characters, until the GM types others
  const released = Object.values(gameState.characters)
    .filter((x) => x.status === 'released')
    .map((x) => x.level)
  const [typed, setHeroText] = useState<string | null>(null)
  const heroText = typed ?? released.join(', ')
  const heroLevels = heroText
    .split(/[ ,;]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
  const budget = budgetOf(content, b, heroLevels)
  const target = b.difficulty !== 'special' ? DIFFICULTY_TARGET[b.difficulty] : null
  return (
    <>
      <div className="raster-2">
        <label>
          Name
          <input value={b.name} onChange={(e) => change((x) => ({ ...x, name: e.target.value }), false)} />
        </label>
        <label>
          Ort im Abenteuer
          <input value={b.place} placeholder="z. B. Arc 1, Session 3" onChange={(e) => change((x) => ({ ...x, place: e.target.value }), false)} />
        </label>
        <label>
          Karte
          <Select
            value={b.map}
            onChange={(e) => {
              const k = e.target.value
              const start =
                content.maps
                  .get(k)
                  ?.zones.filter((z) => z.kind === 'start')
                  .map((z) => z.id) ?? []
              change((x) => ({ ...x, map: k, startZones: start.slice(0, 1), enemies: [], reinforcement: [], victory: [{ kind: 'defeat_all' }] }))
              onMapChange()
            }}
          >
            {[...content.maps.values()].map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Schwierigkeit
          <Select value={b.difficulty} onChange={(e) => change((x) => ({ ...x, difficulty: e.target.value as Encounter['difficulty'] }))}>
            {DIFFICULTIES.map(([s, n]) => (
              <option key={s} value={s}>
                {n}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {budget && (
        <div className="budget">
          <label>
            Stufen der Gruppe
            <input value={heroText} placeholder="Stufe je Figur, z. B. 12, 12, 10" onChange={(e) => setHeroText(e.target.value)} />
          </label>
          <p>
            Gegnerkraft {Math.round(budget.enemyPower)} ÷ Gruppenkraft {Math.round(budget.groupPower)} ={' '}
            <strong className={target && Math.abs(budget.ratio - target) > 0.25 ? 'warn' : ''}>
              {Number.isFinite(budget.ratio) ? budget.ratio.toFixed(2) : '–'}
            </strong>
            {target && ` (Ziel ${DIFFICULTIES.find(([s]) => s === b.difficulty)?.[1] ?? b.difficulty}: ≈ ${target.toFixed(1)})`}
          </p>
        </div>
      )}
    </>
  )
}

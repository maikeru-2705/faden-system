/** "Neue Begegnung" as three steps: pick the map, pick the enemies (counts fit the difficulty), name it. It only builds a draft. */
import { useState } from 'react'
import { Select } from '../../../components/Select.tsx'
import { budgetOf, DIFFICULTY_TARGET, ENEMY_ROLE_LABEL, type Encounter } from '@faden/content'
import { content } from '../../../lib/content.ts'
import { GameIcon } from '../../../components/GameIcon.tsx'
import { familyIcon } from '../../../lib/gameIcons.ts'
import { idFromName } from '../maps/mapTools.ts'
import { DIFFICULTIES, emptyEncounter } from './model.ts'
import { layOut, suggestCount, type Wanted } from './quickEncounter.ts'

type Step = 'map' | 'enemies' | 'name'
const STEPS: Array<[Step, string]> = [
  ['map', '1 Karte'],
  ['enemies', '2 Gegner'],
  ['name', '3 Fertig'],
]

interface Pick {
  on: boolean
  level: number
  count: number
}

export function QuickEncounter({
  ids,
  heroLevels,
  onCreate,
  cancel,
}: {
  ids: string[]
  heroLevels: number[]
  onCreate: (b: Encounter) => void
  cancel: () => void
}) {
  const [step, setStep] = useState<Step>('map')
  const [map, setMap] = useState('')
  const [difficulty, setDifficulty] = useState<Encounter['difficulty']>('medium')
  const [picks, setPicks] = useState<Record<string, Pick>>({})
  const [name, setName] = useState('')
  const heroes = heroLevels.length ? heroLevels : [5, 5, 5]
  const groupPower = heroes.reduce((s, l) => s + l, 0)
  const maps = [...content.maps.values()]
  const enemies = [...content.enemies.values()]
  const chosenMap = content.maps.get(map)
  const startZone = chosenMap?.zones.find((z) => z.kind === 'start')
  const average = Math.round(groupPower / heroes.length)
  const pick = (id: string): Pick => picks[id] ?? { on: false, level: average, count: 1 }
  const wanted: Wanted[] = enemies.flatMap((g) =>
    pick(g.id).on ? Array.from({ length: pick(g.id).count }, () => ({ template: g.id, level: pick(g.id).level })) : [],
  )
  const startZones = startZone ? [startZone.id] : []
  const placed = chosenMap ? layOut(content, chosenMap, startZones, wanted) : []
  const budget = budgetOf(content, { enemies: placed, reinforcement: [] }, heroes)
  const target = difficulty !== 'special' ? DIFFICULTY_TARGET[difficulty] : null

  const set = (id: string, change: Partial<Pick>) => setPicks((p) => ({ ...p, [id]: { ...pick(id), ...change } }))
  // Several kinds share the target power equally
  const suggest = () =>
    setPicks((p) => {
      const kinds = enemies.filter((g) => pick(g.id).on).length || 1
      const next = { ...p }
      for (const g of enemies) {
        const x = pick(g.id)
        if (x.on) next[g.id] = { ...x, count: suggestCount(content, { template: g.id, level: x.level }, difficulty, groupPower / kinds) }
      }
      return next
    })

  const create = () => {
    if (!chosenMap) return
    const title = name.trim() || `Kampf: ${chosenMap.name}`
    const base = emptyEncounter(idFromName(title, ids), title, map)
    onCreate({ ...base, difficulty, enemies: placed })
  }

  return (
    <main className="stage quick-encounter">
      <section className="panel">
        <div className="section-head">
          <h2>Neue Begegnung</h2>
          <button className="quiet" onClick={cancel}>
            Abbrechen
          </button>
        </div>
        <ol className="quick-steps" aria-label="Schritte">
          {STEPS.map(([id, label]) => (
            <li key={id} aria-current={id === step ? 'step' : undefined}>
              {label}
            </li>
          ))}
        </ol>

        {step === 'map' && (
          <>
            {maps.length === 0 ? (
              <p className="hint">Es gibt noch keine Karte. Zeichne zuerst eine unter „Karten“.</p>
            ) : (
              <div className="quick-maps" role="radiogroup" aria-label="Karte">
                {maps.map((k) => (
                  <button
                    key={k.id}
                    role="radio"
                    aria-checked={k.id === map}
                    className={`quick-map${k.id === map ? ' selected' : ''}`}
                    onClick={() => setMap(k.id)}
                  >
                    <strong>{k.name}</strong>
                    <span className="muted">
                      {k.rows[0]!.length} × {k.rows.length} Felder
                    </span>
                    {!k.zones.some((z) => z.kind === 'start') && <span className="warn">kein Startfeld</span>}
                  </button>
                ))}
              </div>
            )}
            <div className="button-row">
              <button className="primary" disabled={!map} onClick={() => setStep('enemies')}>
                Weiter
              </button>
            </div>
          </>
        )}

        {step === 'enemies' && (
          <>
            <label>
              Schwierigkeit
              <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Encounter['difficulty'])}>
                {DIFFICULTIES.filter(([d]) => d !== 'special').map(([d, n]) => (
                  <option key={d} value={d}>
                    {n}
                  </option>
                ))}
              </Select>
            </label>
            {enemies.length === 0 ? (
              <p className="hint">Es gibt noch keine Gegnervorlage. Lege eine unter „Figuren“ an.</p>
            ) : (
              <ul className="quick-enemies">
                {enemies.map((g) => {
                  const x = pick(g.id)
                  return (
                    <li key={g.id} className={x.on ? 'on' : ''}>
                      <label className="check">
                        <input type="checkbox" checked={x.on} onChange={(e) => set(g.id, { on: e.target.checked })} />
                        <GameIcon name={familyIcon(g.family)} size={20} />
                        <span>
                          <strong>{g.name}</strong> <span className="muted">{ENEMY_ROLE_LABEL[g.role]}</span>
                        </span>
                      </label>
                      {x.on && (
                        <span className="quick-amounts">
                          <label>
                            Stufe
                            <input
                              type="number"
                              min={1}
                              value={x.level}
                              onChange={(e) => set(g.id, { level: Math.max(1, Math.round(Number(e.target.value)) || 1) })}
                            />
                          </label>
                          <label>
                            Anzahl
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={x.count}
                              onChange={(e) => set(g.id, { count: Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)) })}
                            />
                          </label>
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="hint">
              Gruppe: {heroes.length} Figuren, zusammen Stufe {groupPower}
              {heroLevels.length === 0 && ' (angenommen, bis Figuren freigegeben sind)'}. Gegnerkraft {Math.round(budget.enemyPower)}
              {target !== null && (
                <>
                  {' '}
                  von etwa {Math.round(target * groupPower)} für „{DIFFICULTIES.find(([d]) => d === difficulty)![1]}“
                </>
              )}
              .
            </p>
            {wanted.length > placed.length && <p className="warn">Auf der Karte ist nur Platz für {placed.length} Gegner.</p>}
            <div className="button-row">
              <button className="quiet" onClick={() => setStep('map')}>
                Zurück
              </button>
              <button onClick={suggest} disabled={wanted.length === 0}>
                Anzahl vorschlagen
              </button>
              <button className="primary" disabled={placed.length === 0} onClick={() => setStep('name')}>
                Weiter
              </button>
            </div>
          </>
        )}

        {step === 'name' && (
          <>
            <label>
              Name
              <input value={name} placeholder={`Kampf: ${chosenMap?.name ?? ''}`} onChange={(e) => setName(e.target.value)} autoFocus />
            </label>
            <p className="hint">
              {placed.length} Gegner auf „{chosenMap?.name}“, verteilt fern vom Startfeld. Danach kannst du alles im Editor noch verschieben und ändern;
              gespeichert wird erst, wenn du es sagst.
            </p>
            <div className="button-row">
              <button className="quiet" onClick={() => setStep('enemies')}>
                Zurück
              </button>
              <button className="primary" onClick={create}>
                Begegnung anlegen
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  )
}

/** Form for enemy templates: role, family, growth steps per level and dialogue. */
import { Icon } from '../../../components/Icon.tsx'
import { Select } from '../../../components/Select.tsx'
import { IconChoice } from '../../../components/IconChoice.tsx'
import { familyIcon } from '../../../lib/gameIcons.ts'
import { type Enemy, WEAPON_TYPE_LABEL, ENEMY_FAMILY_LABEL, ENEMY_ROLE_LABEL, ABILITY_SOURCE_LABEL } from '@faden/content'
import type { GameState } from '@faden/game'
import { useState } from 'react'
import { content, heroOptions } from '../../../lib/content.ts'
import { DialoguesEditor } from '../DialoguesEditor.tsx'
import { Card, StatsTable, num, ChipSelect, Tile, CategorySelect, list } from './fields.tsx'
import { type Section } from './model.ts'

// ── Enemies ───────────────────────────────────────────────────────────────────
export function EnemyForm({ g, setG, section: currentSection, state: gameState }: { g: Enemy; setG: (g: Enemy) => void; section: Section; state: GameState }) {
  const c = content
  const set = <K extends keyof Enemy>(k: K, v: Enemy[K]) => setG({ ...g, [k]: v })
  const classes = [...c.classes.values()]
  const weapons = [...c.weapons.values()]
  const [allAbilities, setAll] = useState(false)

  if (currentSection === 'stats')
    return (
      <div className="workshop-form">
        <Card
          title="Werte"
          hint="Wert auf Stufe n = Basis + ⌊(n − 1) × Wachstum ÷ 100⌋, gedeckelt durch die Klasse. Die Vorschau rechts zeigt eine Stufe deiner Wahl."
        >
          <StatsTable
            base={g.base}
            growthRates={g.growthRates}
            setBase={(k, v) => set('base', { ...g.base, [k]: v })}
            setGrowthRates={(k, v) => set('growthRates', { ...g.growthRates, [k]: v })}
          />
        </Card>
      </div>
    )

  if (currentSection === 'line')
    return (
      <div className="workshop-form">
        <Card title="Klassen und Waffen je Stufe" hint="Ab welcher Stufe der Vorlage welche Klasse und Waffe gilt (aufsteigend).">
          <table className="line-editor">
            <thead>
              <tr>
                <th>ab Stufe</th>
                <th>Klasse</th>
                <th>Waffe</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {g.line.map((l, i) => {
                const k = c.classes.get(l.classId)
                const kinds = new Set([...(k?.weapons.main ?? []), ...(k?.weapons.beside ?? [])])
                const fitting = weapons.filter((w) => kinds.has(w.kind) || w.natural || w.id === l.weapon)
                return (
                  <tr key={i}>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={l.fromLevel}
                        onChange={(e) =>
                          set(
                            'line',
                            g.line.map((x, j) => (j === i ? { ...x, fromLevel: Math.max(1, num(e.target.value)) } : x)),
                          )
                        }
                        aria-label="ab Stufe"
                      />
                    </td>
                    <td>
                      <Select
                        value={l.classId}
                        onChange={(e) =>
                          set(
                            'line',
                            g.line.map((x, j) => (j === i ? { ...x, classId: e.target.value } : x)),
                          )
                        }
                        aria-label="Klasse"
                      >
                        {classes.map((kl) => (
                          <option key={kl.id} value={kl.id}>
                            {kl.name}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td>
                      <Select
                        value={l.weapon}
                        onChange={(e) =>
                          set(
                            'line',
                            g.line.map((x, j) => (j === i ? { ...x, weapon: e.target.value } : x)),
                          )
                        }
                        aria-label="Waffe"
                      >
                        {fitting.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({WEAPON_TYPE_LABEL[w.kind]} {w.rank}
                            {w.natural ? ', natürlich' : w.spell ? ', Zauber' : ''})
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td>
                      {g.line.length > 1 && (
                        <button
                          className="quiet symbol"
                          aria-label="Entfernen"
                          onClick={() =>
                            set(
                              'line',
                              g.line.filter((_, j) => j !== i),
                            )
                          }
                        >
                          <Icon name="close" />
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <button onClick={() => set('line', [...g.line, { ...g.line.at(-1)!, fromLevel: (g.line.at(-1)?.fromLevel ?? 1) + 10 }])}>
            <Icon name="plus" /> Stufe anhängen
          </button>
          <p className="hint small">Die Waffenliste zeigt nur, was die gewählte Klasse führen kann (und natürliche Waffen).</p>
        </Card>
      </div>
    )

  if (currentSection === 'dialogues')
    return (
      <div className="workshop-form">
        <Card
          title="Kampfgespräche"
          hint="Wie in Fire Emblem: Vor dem ersten Kampf mit einer Spielerfigur erscheint das Gesicht mit Sprechblase. Gilt überall, wo diese Vorlage kämpft; in einer Begegnung lässt es sich je Gegner ersetzen."
        >
          <DialoguesEditor value={g.dialogues} set={(gs) => set('dialogues', gs)} characters={heroOptions(gameState)} enemyName={g.name} />
        </Card>
      </div>
    )

  if (currentSection === 'abilities')
    return (
      <div className="workshop-form">
        <Card title="Fähigkeiten" hint="Gelten auf jeder Stufe der Vorlage.">
          <label className="line-row">
            <input type="checkbox" checked={allAbilities} onChange={(e) => setAll(e.target.checked)} /> auch Fähigkeiten von Figuren anbieten
          </label>
          <ChipSelect
            options={[...c.abilities.values()]
              .filter((x) => allAbilities || x.source === 'enemy' || x.source === 'lore' || g.abilities.includes(x.id))
              .map((x) => ({ id: x.id, name: x.name, text: x.description, marker: ABILITY_SOURCE_LABEL[x.source] ?? x.source }))}
            selected={g.abilities}
            set={(ids) => set('abilities', ids)}
          />
        </Card>
      </div>
    )

  return (
    <div className="workshop-form">
      <Card title="Grunddaten">
        <div className="tile-raster">
          <Tile title="Name">
            <input value={g.name} onChange={(e) => set('name', e.target.value)} />
          </Tile>
          <Tile title="Kategorie">
            <CategorySelect kind="template" value={g.category} set={(k) => set('category', k)} />
          </Tile>
          <Tile
            title="Familie (Regeln)"
            help="Für Regeln, die nach der Familie fragen. Eigene Familien legst du unter „Kampagne“ an; die Gruppierung in der Liste macht die Kategorie."
          >
            <IconChoice
              label="Familie"
              value={g.family}
              onChange={(v) => set('family', v as Enemy['family'])}
              options={Object.entries(ENEMY_FAMILY_LABEL).map(([k, n]) => ({ value: k, label: n, icon: familyIcon(k) }))}
            />
          </Tile>
          <Tile title="Rolle">
            <Select value={g.role} onChange={(e) => set('role', e.target.value as Enemy['role'])}>
              {Object.entries(ENEMY_ROLE_LABEL).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </Select>
          </Tile>
          <Tile title="Aktionen pro Gegnerphase">
            <input
              type="number"
              min={1}
              max={3}
              value={g.actionsPerPhase}
              onChange={(e) => set('actionsPerPhase', Math.min(3, Math.max(1, num(e.target.value))))}
            />
          </Tile>
          <Tile title="Tags" wide help="Mit Komma getrennt, z. B. flier, armored">
            <input defaultValue={g.tags.join(', ')} onBlur={(e) => set('tags', list(e.target.value))} />
          </Tile>
          <Tile title="Beschreibung" wide>
            <textarea rows={3} value={g.description} onChange={(e) => set('description', e.target.value)} />
          </Tile>
        </div>
      </Card>
    </div>
  )
}

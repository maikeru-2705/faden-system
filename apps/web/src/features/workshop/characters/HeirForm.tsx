/** Form for heirs and companions: base data, class and values, weapons, abilities, profile. */
import { Icon } from '../../../components/Icon.tsx'
import { Select } from '../../../components/Select.tsx'
import { GameIcon } from '../../../components/GameIcon.tsx'
import { WEAPON_TYPE_ICON } from '../../../lib/gameIcons.ts'
import { STAT_LABEL } from '../../characters/sheetData.ts'
import {
  type Character,
  learnedAbilities,
  learnedArts,
  SLOTS,
  spellsOf,
  MENTAL_LABEL,
  WEAPON_TYPE_LABEL,
  CLASS_TIER_LABEL,
  ABILITY_SOURCE_LABEL,
} from '@faden/content'
import { WEAPON_TYPES, type Rank, RANKS, STAT_KEYS } from '@faden/rules'
import { useState } from 'react'
import { content } from '../../../lib/content.ts'
import { Card, Tile, CategorySelect, num, StatsTable, ChipSelect, list } from './fields.tsx'
import { Section, MENTAL } from './model.ts'
import { previewStats } from './previews.tsx'
import { Help } from '../../../components/Help.tsx'

// ── Heirs ────────────────────────────────────────────────────────────────────
export function HeirForm({
  f,
  setF,
  section: currentSection,
  go,
}: {
  f: Character
  setF: (f: Character) => void
  section: Section
  go?: (s: Section) => void
}) {
  const c = content
  const set = <K extends keyof Character>(k: K, v: Character[K]) => setF({ ...f, [k]: v })
  const sb = f.profile ?? { story: [], mag: [], notMag: [], interests: [], important: [] }
  const setSb = (patch: Partial<typeof sb>) => set('profile', { ...sb, ...patch })
  const classes = [...c.classes.values()].filter((k) => k.level !== 'lore')
  const active = c.classes.get(f.path.at(-1) ?? '')
  const learned = learnedAbilities(c, f)
  const arts = learnedArts(c, f)
  const artMax = SLOTS.arts + (active?.artSlots ?? 0)
  const wieldable = new Set([...(active?.weapons.main ?? []), ...(active?.weapons.beside ?? [])])
  const weapons = [...c.weapons.values()].filter((w) => !w.natural && !w.spell)
  const spell = spellsOf(c, f)
  const items = [...c.items.values()]
  const [newPart, setNewPart] = useState('')
  const name = (id: string) => c.weapons.get(id)?.name ?? c.items.get(id)?.name ?? id
  const personal = c.abilities.get(f.personal)

  if (currentSection === 'base') {
    const { result } = previewStats(f)
    const checks: Array<{ ok: boolean; text: string; to: Section }> = [
      { ok: f.path.length > 0, text: active ? `Klasse: ${active.name}` : 'Keine Klasse gewählt', to: 'class' },
      {
        ok: f.inventory.length > 0,
        text: f.inventory.length ? `${f.inventory.length} ${f.inventory.length === 1 ? 'Ding' : 'Dinge'} im Inventar` : 'Das Inventar ist leer',
        to: 'weapons',
      },
      { ok: !!personal, text: personal ? `Persönliche Fähigkeit: ${personal.name}` : 'Keine persönliche Fähigkeit', to: 'abilities' },
      { ok: f.description.trim().length > 0, text: f.description.trim() ? 'Beschreibung geschrieben' : 'Beschreibung fehlt noch', to: 'base' },
      { ok: sb.story.length > 0, text: sb.story.length ? 'Steckbrief hat eine Geschichte' : 'Steckbrief ohne Geschichte', to: 'profile' },
    ]
    return (
      <div className="workshop-form">
        <div className="base-layout">
          <Card title="Wer ist das?">
            <div className="tile-raster">
              <Tile title="Name" wide>
                <input value={f.name} onChange={(e) => set('name', e.target.value)} />
              </Tile>
              <Tile title="Titel">
                <input value={f.title} onChange={(e) => set('title', e.target.value)} />
              </Tile>
              <Tile title="Kategorie">
                <CategorySelect kind="character" value={f.category} set={(k) => set('category', k)} />
              </Tile>
              <Tile title="Stufe">
                <input type="number" min={1} max={99} value={f.level} onChange={(e) => set('level', Math.max(1, num(e.target.value)))} />
              </Tile>
              <Tile title="Tiergestalt">
                <input value={f.beastForm ?? ''} onChange={(e) => setF({ ...f, beastForm: e.target.value || undefined } as Character)} />
              </Tile>
            </div>
          </Card>
          <Card title="Beschreibung">
            <textarea
              className="description-field"
              rows={9}
              value={f.description}
              onChange={(e) => set('description', e.target.value)}
              aria-label="Beschreibung"
            />
          </Card>
        </div>
        {result && (
          <Card title="Auf einen Blick" hint="Werte auf der Stufe der Figur, ohne Fähigkeiten.">
            <ul className="glance">
              {STAT_KEYS.map((s) => (
                <li key={s} className={`stat-${s}`}>
                  <span>{STAT_LABEL[s]}</span>
                  <strong>{result[s]}</strong>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card title="Ist die Figur fertig?">
          <ul className="checklist">
            {checks.map((k) => (
              <li key={k.text} className={k.ok ? 'ok' : 'open'}>
                <span className="check-mark" aria-label={k.ok ? 'in Ordnung' : 'offen'}>
                  {k.ok ? <Icon name="check" size={14} /> : '!'}
                </span>
                <span className="grow">{k.text}</span>
                {go && k.to !== 'base' && (
                  <button className="quiet" onClick={() => go(k.to)}>
                    Öffnen
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    )
  }

  if (currentSection === 'class')
    return (
      <div className="workshop-form">
        <Card
          title="Klassenweg"
          hint="In der Reihenfolge, in der die Figur die Klassen durchlaufen hat. Die letzte ist aktiv; alle davor gelten als gemeistert."
        >
          <ol className="path-steps">
            {f.path.map((kid, i) => {
              const before = f.path[i - 1]
              const possible = i === 0 ? classes.filter((k) => k.level === 'base') : classes.filter((k) => before && k.from.includes(before))
              const list = possible.some((k) => k.id === kid) ? possible : [...possible, ...classes.filter((k) => k.id === kid)]
              return (
                <li key={`${kid}${i}`}>
                  <Select value={kid} onChange={(e) => set('path', [...f.path.slice(0, i), e.target.value])} aria-label={`Klasse ${i + 1}`}>
                    {list.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({CLASS_TIER_LABEL[k.level]})
                      </option>
                    ))}
                  </Select>
                  {i === f.path.length - 1 && <span className="badge gold">aktiv</span>}
                  {i === f.path.length - 1 && f.path.length > 1 && (
                    <button className="quiet symbol" aria-label="Letzte Klasse entfernen" onClick={() => set('path', f.path.slice(0, -1))}>
                      <Icon name="close" />
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
          {(() => {
            const nextOne = classes.filter((k) => k.from.includes(f.path.at(-1) ?? ''))
            return nextOne.length ? (
              <button onClick={() => set('path', [...f.path, nextOne[0]!.id])}>
                <Icon name="plus" /> Nächste Klasse
              </button>
            ) : (
              <p className="hint small">Von hier geht es nicht weiter.</p>
            )
          })()}
          <Help align="start">Ändert man eine Klasse, fallen die danach weg: Jede Stufe zeigt nur, was auf die vorige folgen kann.</Help>
        </Card>

        <Card title="Werte" hint="Basis auf Stufe 1 und Wachstum; der Wert auf der Stufe ergibt sich entlang des Klassenwegs (Erwartungswert).">
          <StatsTable
            base={f.base}
            growthRates={f.growthRates}
            setBase={(k, v) => set('base', { ...f.base, [k]: v })}
            setGrowthRates={(k, v) => set('growthRates', { ...f.growthRates, [k]: v })}
            {...previewStats(f)}
          />
          <h4 className="card-subtitle">Anlagen</h4>
          <div className="aptitude-cards">
            {MENTAL.map((m) => (
              <label key={m} className="aptitude-card">
                <span className="stat-name">{MENTAL_LABEL[m]}</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={f.aptitudes[m]}
                  onChange={(e) => set('aptitudes', { ...f.aptitudes, [m]: num(e.target.value) })}
                  aria-label={`Anlage ${MENTAL_LABEL[m]}`}
                />
                <span className="stat-bar" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, (f.aptitudes[m] / 10) * 100)}%` }} />
                </span>
              </label>
            ))}
          </div>
        </Card>

        <Card
          title="Waffenränge"
          hint="Bestimmen Waffen, Kampftechniken, Waffenrang-Fähigkeiten und Zauber (Magie und Stab). Golden: Waffenarten, die die aktive Klasse führen kann."
        >
          <div className="rank-editor">
            {WEAPON_TYPES.map((a) => (
              <label key={a} className={`rank-card${wieldable.has(a) ? ' wieldable' : ''}`}>
                <span className="rank-card-head">
                  <GameIcon name={WEAPON_TYPE_ICON[a]} size={18} />
                  {WEAPON_TYPE_LABEL[a]}
                </span>
                <Select
                  className={wieldable.has(a) ? 'commandable' : ''}
                  value={f.ranks[a] ?? ''}
                  onChange={(e) => {
                    const r = { ...f.ranks }
                    if (e.target.value) r[a] = e.target.value as Rank
                    else delete r[a]
                    set('ranks', r)
                  }}
                >
                  <option value="">—</option>
                  {RANKS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </Select>
              </label>
            ))}
          </div>
        </Card>
      </div>
    )

  if (currentSection === 'weapons')
    return (
      <div className="workshop-form">
        <Card
          title="Inventar"
          hint={`Höchstens 5 Dinge. Die erste Waffe ist zu Kampfbeginn ausgerüstet, wenn unten nichts anderes steht. ${active ? `${active.name} führt: ${[...wieldable].map((a) => WEAPON_TYPE_LABEL[a]).join(', ')}.` : ''}`}
        >
          <ol className="inventory-editor">
            {f.inventory.map((x, i) => {
              const w = c.weapons.get(x)
              const fits = !w || wieldable.has(w.kind)
              return (
                <li key={`${x}${i}`}>
                  <span>
                    <strong>{name(x)}</strong>
                    {w && (
                      <span className="muted small">
                        {' '}
                        {WEAPON_TYPE_LABEL[w.kind]} {w.rank} · Mt {w.mt} · Rw {w.range[0] === w.range[1] ? w.range[0] : `${w.range[0]}–${w.range[1]}`}
                      </span>
                    )}
                    {!fits && <span className="badge warn">Klasse kann sie nicht führen</span>}
                  </span>
                  <span className="button-row">
                    {i > 0 && (
                      <button
                        className="quiet symbol"
                        aria-label="Nach oben"
                        onClick={() => set('inventory', [x, ...f.inventory.filter((_, j) => j !== i)])}
                        title="An die erste Stelle"
                      >
                        <Icon name="arrow" />
                      </button>
                    )}
                    {f.inventory.length > 1 && (
                      <button
                        className="quiet symbol"
                        aria-label="Entfernen"
                        onClick={() =>
                          set(
                            'inventory',
                            f.inventory.filter((_, j) => j !== i),
                          )
                        }
                      >
                        <Icon name="close" />
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ol>
          {f.inventory.length < 5 && (
            <div className="line-row">
              <Select value={newPart} onChange={(e) => setNewPart(e.target.value)} aria-label="Hinzufügen">
                <option value="">Hinzufügen …</option>
                <optgroup label="Waffen, die die Klasse führt">
                  {weapons
                    .filter((w) => wieldable.has(w.kind))
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({WEAPON_TYPE_LABEL[w.kind]} {w.rank})
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Gegenstände">
                  {items.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Andere Waffen">
                  {weapons
                    .filter((w) => !wieldable.has(w.kind))
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({WEAPON_TYPE_LABEL[w.kind]} {w.rank})
                      </option>
                    ))}
                </optgroup>
              </Select>
              <button disabled={!newPart} onClick={() => (set('inventory', [...f.inventory, newPart]), setNewPart(''))}>
                Hinzufügen
              </button>
            </div>
          )}
        </Card>
        <Card title="Zu Kampfbeginn">
          <Tile title="Ausgerüstete Waffe">
            <Select value={f.weapon ?? ''} onChange={(e) => setF({ ...f, weapon: e.target.value || undefined } as Character)}>
              <option value="">erste Waffe im Inventar</option>
              {[...f.inventory.filter((x) => c.weapons.has(x)), ...spell].map((x) => (
                <option key={x} value={x}>
                  {name(x)}
                  {c.weapons.get(x)?.spell ? ' (Zauber)' : ''}
                </option>
              ))}
            </Select>
          </Tile>
          <p className="hint small">
            {spell.length > 0
              ? `Gelernte Zauber (über die Ränge, nicht im Inventar): ${spell.map(name).join(', ')}.`
              : 'Keine Zauber: Die kommen über Ränge in Magie oder Stab.'}
          </p>
        </Card>
      </div>
    )

  if (currentSection === 'abilities')
    return (
      <div className="workshop-form">
        <Card
          title="Persönlich"
          hint="Gilt immer. Die Stufen der persönlichen Linie (ab 20 und 35) lernt die Figur von selbst; man belegt sie unten wie andere Fähigkeiten."
        >
          <Select value={f.personal} onChange={(e) => set('personal', e.target.value)} aria-label="Persönliche Fähigkeit">
            {[...c.abilities.values()]
              .filter((x) => x.source === 'personal' && !x.level)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </Select>
          {personal && <p className="hint">{personal.description}</p>}
        </Card>
        <Card
          title={`Ausgerüstet (${SLOTS.abilities} Plätze)`}
          hint="Aus allem, was die Figur gelernt hat: Meisterungen des Klassenwegs, Waffenrang-Fähigkeiten, die persönliche Linie."
        >
          <ChipSelect
            options={learned.map((id) => {
              const x = c.abilities.get(id)
              return { id, name: x?.name ?? id, text: x?.description ?? '', marker: x ? ABILITY_SOURCE_LABEL[x.source] : '' }
            })}
            selected={(f.equipped ?? learned.slice(0, SLOTS.abilities)).filter((x) => learned.includes(x))}
            set={(ids) => set('equipped', ids)}
            max={SLOTS.abilities}
            empty="Noch nichts gelernt: Meisterungen kommen aus dem Klassenweg, Waffenrang-Fähigkeiten aus den Rängen."
          />
        </Card>
        <Card title={`Kampftechniken (${artMax} Plätze)`} hint="Gelernt über die Waffenränge (ab D) und die Klasse.">
          <ChipSelect
            options={arts.map((id) => {
              const k = c.combatArts.get(id)
              return { id, name: k?.name ?? id, text: k?.description ?? '', marker: k ? `${WEAPON_TYPE_LABEL[k.kind]} ${k.rank}` : '' }
            })}
            selected={f.combatArts.filter((x) => arts.includes(x))}
            set={(ids) => set('combatArts', ids)}
            max={artMax}
            empty="Keine Kampftechniken gelernt (ab Waffenrang D)."
          />
        </Card>
        <Card title="Lore und Zusatz" hint="Lore-Fähigkeiten gelten immer (z. B. Unberechenbar); Meisterungen hier kommen zu den gelernten dazu.">
          <ChipSelect
            options={[...c.abilities.values()]
              .filter((x) => x.source === 'lore' || x.source === 'mastery')
              .map((x) => ({ id: x.id, name: x.name, text: x.description, marker: ABILITY_SOURCE_LABEL[x.source] }))}
            selected={f.extraAbilities}
            set={(ids) => set('extraAbilities', ids)}
          />
        </Card>
      </div>
    )

  return (
    <div className="workshop-form">
      <Card title="Steckbrief" hint="Erscheint im Statusbild (Seiten 4 und 5). Alles freiwillig.">
        <div className="tile-raster">
          <Tile title="Alter">
            <input value={sb.age ?? ''} onChange={(e) => setSb({ age: e.target.value || undefined })} />
          </Tile>
          <Tile title="Geburtstag">
            <input value={sb.birthday ?? ''} onChange={(e) => setSb({ birthday: e.target.value || undefined })} />
          </Tile>
          <Tile title="Größe">
            <input value={sb.size ?? ''} onChange={(e) => setSb({ size: e.target.value || undefined })} />
          </Tile>
          <Tile title="Herkunft">
            <input value={sb.origin ?? ''} onChange={(e) => setSb({ origin: e.target.value || undefined })} />
          </Tile>
          <Tile title="Familie" wide>
            <input value={sb.family ?? ''} onChange={(e) => setSb({ family: e.target.value || undefined })} />
          </Tile>
          <Tile title="Zitat" wide>
            <input value={sb.quote ?? ''} onChange={(e) => setSb({ quote: e.target.value || undefined })} />
          </Tile>
        </div>
      </Card>
      <Card title="Vorlieben">
        <div className="tile-raster">
          <Tile title="Mag" wide help="Mit Komma getrennt">
            <input defaultValue={sb.mag.join(', ')} onBlur={(e) => setSb({ mag: list(e.target.value) })} />
          </Tile>
          <Tile title="Mag nicht" wide help="Mit Komma getrennt">
            <input defaultValue={sb.notMag.join(', ')} onBlur={(e) => setSb({ notMag: list(e.target.value) })} />
          </Tile>
          <Tile title="Interessen" wide help="Mit Komma getrennt">
            <input defaultValue={sb.interests.join(', ')} onBlur={(e) => setSb({ interests: list(e.target.value) })} />
          </Tile>
        </div>
      </Card>
      <Card title="Geschichte">
        <LineList
          rows={sb.story.map((g) => [g.when, g.text])}
          title={['Wann', 'Was']}
          set={(z) => setSb({ story: z.map(([when, text]) => ({ when, text })) })}
        />
      </Card>
      <Card title="Wichtige Gegenstände">
        <LineList
          rows={sb.important.map((g) => [g.name, g.text])}
          title={['Name', 'Beschreibung']}
          set={(z) => setSb({ important: z.map(([name, text]) => ({ name, text })) })}
        />
      </Card>
    </div>
  )
}
/** List of rows with two text fields (history, important items). */
function LineList({
  rows: lines,
  title: trackTitle,
  set,
}: {
  rows: Array<[string, string]>
  title: [string, string]
  set: (z: Array<[string, string]>) => void
}) {
  return (
    <div className="line-rows-list">
      {lines.map(([a, b], i) => (
        <div key={i} className="line-rows-line-row">
          <input
            value={a}
            placeholder={trackTitle[0]}
            aria-label={trackTitle[0]}
            onChange={(e) => set(lines.map((z, j) => (j === i ? [e.target.value, z[1]] : z)))}
          />
          <input
            value={b}
            placeholder={trackTitle[1]}
            aria-label={trackTitle[1]}
            onChange={(e) => set(lines.map((z, j) => (j === i ? [z[0], e.target.value] : z)))}
          />
          <button className="quiet symbol" aria-label="Entfernen" onClick={() => set(lines.filter((_, j) => j !== i))}>
            <Icon name="close" />
          </button>
        </div>
      ))}
      <button className="quiet" onClick={() => set([...lines, ['', '']])}>
        <Icon name="plus" /> Zeile
      </button>
    </div>
  )
}

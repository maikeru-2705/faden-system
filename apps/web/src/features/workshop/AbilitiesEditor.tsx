/**
 * Workshop: custom abilities and combat arts (E-114). Stored in the database (E-141),
 * IDs with “eigen_”. Built-in ones can only be viewed and copied. The GM grants them on the character sheet.
 */
import { MENTAL_LABEL } from '@faden/content'
import type { MentalKey } from '@faden/rules'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { OWN_PREFIX, enemyUnit, RULES, PROC_EFFECTS, toArt, STATUSES, type Effect, type Ability, type CombatArtDef } from '@faden/content'
import { forecast, MENTAL_KEYS, RANKS, STAT_KEYS, WEAPON_TYPES, type WeaponType } from '@faden/rules'
import { api, ApiError } from '../../lib/api.ts'
import { content } from '../../lib/content.ts'
import { WEAPON_TYPE_NAME, STAT_LABEL } from '../characters/sheetData.ts'
import { idFromName } from './mapTools.ts'
import { Symbol } from '../../components/Symbol.tsx'

/** List groups: abilities by origin (weapon rank per weapon type), combat arts by weapon type; custom ones first. */
const SOURCE_TITLE: Record<string, [trackTitle: string, hint: string]> = {
  personal: [
    'Persönlich',
    'Die Grundfähigkeit wählt man bei der Erschaffung (gilt immer); ihre Stufenfähigkeiten kommen ab Stufe 20 und 35 dazu und belegen einen Slot.',
  ],
  lore: ['Lore und Story', 'Verleiht die SL; gilt immer, ohne Slot.'],
  mastery: ['Meisterung', 'Lernt man, wenn man eine Klasse meistert.'],
  enemy: ['Gegner', 'Nur für Gegnervorlagen.'],
}
type Entry = Ability | CombatArtDef
function groupBy(xs: Entry[]): Array<{ key: string; title: string; hint?: string; entries: Entry[] }> {
  const m = new Map<string, { key: string; title: string; hint?: string; entries: Entry[] }>()
  const inward = (key: string, trackTitle: string, x: Entry, hint?: string) => {
    if (!m.has(key)) m.set(key, { key, title: trackTitle, ...(hint ? { hint: hint } : {}), entries: [] })
    m.get(key)!.entries.push(x)
  }
  for (const x of xs) {
    if (x.id.startsWith(OWN_PREFIX)) inward('eigen', 'Eigene', x, 'In der Werkstatt angelegt; änderbar.')
    else if ('source' in x) {
      if (x.source === 'personal' && x.notSelectable)
        inward('persoenlich_alt', 'Persönlich · alte Fassung', x, 'Nicht mehr wählbar; bestehende Figuren behalten sie.')
      else if (x.source === 'weapon_rank' && x.weaponRank) inward(`rang:${x.weaponRank.kind}`, `Waffenrang · ${WEAPON_TYPE_NAME[x.weaponRank.kind]}`, x)
      else {
        const [trackTitle, hint] = SOURCE_TITLE[x.source] ?? [x.source, '']
        inward(x.source, trackTitle, x, hint)
      }
    } else inward(`art:${x.kind}`, WEAPON_TYPE_NAME[x.kind], x)
  }
  const rankIndex = (x: Entry) => ('source' in x ? (x.weaponRank ? RANKS.indexOf(x.weaponRank.rank) : 0) : RANKS.indexOf(x.rank))
  // Personal lines together: base ability, then its tier abilities (E-123)
  const line = (x: Entry) =>
    'source' in x && x.level ? `${content.abilities.get(x.level.from)?.name ?? x.level.from} ${String(x.level.startAt).padStart(3, '0')}` : `${x.name} 000`
  const order = [
    'eigen',
    'personal',
    'lore',
    'mastery',
    ...WEAPON_TYPES.map((a) => `rang:${a}`),
    ...WEAPON_TYPES.map((a) => `art:${a}`),
    'enemy',
    'persoenlich_alt',
  ]
  return [...m.values()]
    .map((g) => ({
      ...g,
      entries:
        g.key === 'personal'
          ? g.entries.sort((a, b) => line(a).localeCompare(line(b), 'de'))
          : g.entries.sort((a, b) => rankIndex(a) - rankIndex(b) || a.name.localeCompare(b.name, 'de')),
    }))
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
}
/** Small badges on a list entry: rank, class, usage, model. */
function markers(x: Entry): string[] {
  if ('source' in x) {
    return [
      x.weaponRank ? `Rang ${x.weaponRank.rank}` : '',
      x.level ? `ab Stufe ${x.level.startAt}` : '',
      x.use?.perEncounter ? `${x.use.perEncounter}× je Kampf` : x.use?.cooldown ? `alle ${x.use.cooldown} Runden` : '',
      x.effects.some((e) => e.type === 'action') ? 'Aktion' : x.effects.some((e) => e.type === 'aura') ? 'Aura' : '',
    ].filter(Boolean)
  }
  return [`Rang ${x.rank}`, `−${x.uses} Hb`, x.classId ? (content.classes.get(x.classId)?.name ?? x.classId) : ''].filter(Boolean)
}

type Kind = 'abilities' | 'combatArts'
type Notice = { text: string; problems?: string[]; good?: boolean } | null

/** Sources that can be assigned in the workshop (class abilities are tied to the class data). */
const SOURCES: Array<[Ability['source'], string]> = [
  ['lore', 'Lore / Story (verleiht die SL)'],
  ['personal', 'Persönlich (Auswahl bei der Erschaffung; mit „ab Stufe“: Stufenfähigkeit einer Linie)'],
  ['weapon_rank', 'Waffenrang (lernt jeder beim Rang)'],
  ['mastery', 'Meisterung (verleiht die SL)'],
  ['enemy', 'Gegner'],
]
const BONUS: Array<[keyof Extract<Effect, { type: 'combat' }>['bonus'], string]> = [
  ['atk', 'Angriff'],
  ['hit', 'Treffer'],
  ['avoid', 'Ausweichen'],
  ['crit', 'Krit'],
  ['critAvoid', 'Krit-Ausweichen'],
  ['prot', 'Schutz/Abwehr'],
  ['as', 'AT'],
]
const EFFECT_TYPES: Array<[Effect['type'], string]> = [
  ['combat', 'Kampfbonus'],
  ['stats', 'Werte'],
  ['mental', 'Mentale Werte'],
  ['rule', 'Sonderregel'],
  ['trigger', 'Auslöser (Chance)'],
  ['range', 'Reichweite'],
  ['movement', 'Bewegung'],
  ['healing', 'Heilung'],
  ['status_protection', 'Zustandsschutz'],
  ['action', 'Aktion (SL handhabt)'],
]
const RULE_NAME: Record<(typeof RULES)[number], string> = {
  guaranteed_follow_up: 'Nachsetzen garantiert',
  follow_up_threshold: 'Nachsetzen ab n AT Vorsprung',
  no_enemy_counter: 'Gegner kann nicht kontern',
  against_resistance: 'trifft gegen den niedrigeren von Schutz und Abwehr',
  sturdy: 'überlebt bei vollen HP mit 1 HP',
  effectiveness_protection: 'Schutz vor Effektivität',
  incorporeal: 'physischer Schaden halbiert',
  immovable: 'nicht zurückzustoßen oder festzusetzen',
  crit_damage_plus: 'Krit: Schaden + n',
  ignore_terrain: 'ignoriert Geländeboni des Gegners',
  damage_taken_percent: 'erlittener Schaden in %',
}
const EFFECT_NAME: Record<(typeof PROC_EFFECTS)[number], string> = {
  second_strike: 'zusätzlicher Schlag mit halbem Schaden',
  halve_damage: 'erlittenen Schaden halbieren',
  halve_defense: 'halbiert Schutz/Abwehr des Ziels',
  damage_plus_50: 'Schaden ×1,5',
  guaranteed_crit: 'Krit garantiert',
  heal_from_damage: 'heilt sich um den Schaden',
  damage_plus_30: 'Schaden ×1,3',
  survive: 'überlebt einen tödlichen Treffer mit 1 HP',
}

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`

/** Condition as text, e.g. “When attacking with a sword”. */
function conditionText(b: Extract<Effect, { type: 'combat' }>['condition']): string {
  if (!b) return ''
  const t: string[] = []
  if (b.initiated === true) t.push('beim Angreifen')
  if (b.initiated === false) t.push('beim Verteidigen')
  if (b.weaponType?.length) t.push(`mit ${b.weaponType.map((a) => WEAPON_TYPE_NAME[a]).join('/')}`)
  if (b.enemyWeaponType?.length) t.push(`gegen ${b.enemyWeaponType.map((a) => WEAPON_TYPE_NAME[a]).join('/')}`)
  if (b.hpBelowPercent) t.push(`unter ${b.hpBelowPercent} % HP`)
  if (b.hpFull) t.push('bei vollen HP')
  if (b.hpFromPercent) t.push(`ab ${b.hpFromPercent} % HP`)
  if (b.distanceMin) t.push(`auf ${b.distanceMin} oder mehr Felder`)
  if (b.movedMin) t.push(`nach mindestens ${b.movedMin} Feldern Bewegung`)
  if (!t.length) return ''
  const s = t.join(', ')
  return s[0]!.toUpperCase() + s.slice(1) + ': '
}

/** Rules text for an effect (suggestion for the description). */
export function effectText(e: Effect): string {
  switch (e.type) {
    case 'combat':
      return (
        conditionText(e.condition) +
        BONUS.filter(([k]) => e.bonus[k])
          .map(([k, n]) => `${n} ${signed(e.bonus[k]!)}`)
          .join(', ')
      )
    case 'stats':
      return Object.entries(e.stats)
        .map(([k, v]) => `${STAT_LABEL[k as keyof typeof STAT_LABEL] ?? k} ${signed(v)}`)
        .join(', ')
    case 'mental':
      return Object.entries(e.stats)
        .map(([k, v]) => `${MENTAL_LABEL[k as MentalKey] ?? k} ${signed(v)}`)
        .join(', ')
    case 'rule':
      return (
        conditionText(e.condition) +
        (e.rule === 'follow_up_threshold'
          ? `Nachsetzen schon ab ${e.value ?? 4} AT Vorsprung`
          : e.rule === 'damage_taken_percent'
            ? `Erlittener Schaden ${e.value ?? 100} %`
            : e.rule === 'effectiveness_protection'
              ? `Hebt Effektivität gegen ${(e.tags ?? []).join(', ')} auf`
              : RULE_NAME[e.rule])
      )
    case 'trigger':
      return (
        conditionText(e.condition) +
        `Chance ${'fixed' in e.chance ? `${e.chance.fixed}` : `${e.chance.value[0]!.toUpperCase() + e.chance.value.slice(1)}×${e.chance.factor}`} %: ${EFFECT_NAME[e.effect]}`
      )
    case 'range':
      return `${e.weaponType.map((a) => WEAPON_TYPE_NAME[a]).join('/')}-Reichweite ${signed(e.plus)}`
    case 'movement':
      return [e.mov && `Mov ${signed(e.mov)}`, e.remainingMove && `Nach dem Angriff: ${e.remainingMove} Felder Restbewegung`].filter(Boolean).join(', ')
    case 'healing':
      return `Heilung ${signed(e.plus)}${e.selfPercent ? `, heilt sich um ${e.selfPercent} % mit` : ''}`
    case 'status_protection':
      return [e.minus && `Zustandschancen gegen sie −${e.minus}`, e.immune?.length && `immun gegen ${e.immune.join(', ')}`].filter(Boolean).join(', ')
    case 'action':
      return 'Aktion (die SL handhabt die Wirkung)'
    default:
      return JSON.stringify(e)
  }
}

const newEffect = (type: Effect['type']): Effect =>
  (
    ({
      combat: { type: 'combat', bonus: { hit: 10 } },
      stats: { type: 'stats', stats: { def: 2 } },
      mental: { type: 'mental', stats: { will: 2 } },
      rule: { type: 'rule', rule: 'guaranteed_follow_up' },
      trigger: { type: 'trigger', chance: { value: 'dex', factor: 0.5 }, effect: 'guaranteed_crit' },
      range: { type: 'range', weaponType: ['bow'], plus: 1 },
      movement: { type: 'movement', mov: 1 },
      healing: { type: 'healing', plus: 5 },
      status_protection: { type: 'status_protection', minus: 20 },
      action: { type: 'action', action: 'eigene' },
    }) as Partial<Record<Effect['type'], Effect>>
  )[type] ?? { type: 'action', action: 'eigene' }

const emptyAbility = (): Ability => ({ id: '', name: '', source: 'lore', description: '', effects: [] })
const emptyArt = (): CombatArtDef => ({
  id: '',
  name: '',
  kind: 'sword',
  rank: 'C',
  uses: 3,
  mt: 0,
  hit: 0,
  crit: 0,
  rangePlus: 0,
  effectiveAgainst: [],
  brave: false,
  noCounter: false,
  halveDefense: false,
  healDamage: false,
  knockback: 0,
  noFollowUp: false,
  masteryOnly: false,
  magical: false,
  description: '',
})

/** Combat art without default values (shorter files). */
function artData(k: CombatArtDef) {
  const out: Record<string, unknown> = { id: k.id, name: k.name, kind: k.kind, rank: k.rank, uses: k.uses }
  if (k.classId) out.classId = k.classId
  for (const f of ['mt', 'hit', 'crit', 'rangePlus', 'knockback'] as const) if (k[f]) out[f] = k[f]
  for (const f of ['brave', 'noCounter', 'halveDefense', 'healDamage', 'noFollowUp', 'magical'] as const) if (k[f]) out[f] = true
  if (k.minDamage) out.minDamage = k.minDamage
  if (k.bonus && Object.values(k.bonus).some(Boolean)) out.bonus = Object.fromEntries(Object.entries(k.bonus).filter(([, v]) => v))
  if (k.strikes) out.strikes = k.strikes
  if (k.proc) out.proc = k.proc
  if (k.effectiveAgainst.length) out.effectiveAgainst = k.effectiveAgainst
  out.description = k.description
  return out
}

export function AbilitiesEditor({ contentVersion: contentVersion }: { contentVersion: number }) {
  const [kind, setKind] = useState<Kind>('abilities')
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [f, setF] = useState<Ability>(emptyAbility())
  const [k, setK] = useState<CombatArtDef>(emptyArt())
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState<Notice>(null)

  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const baseContent = content
  const all = useMemo(
    () =>
      (kind === 'abilities' ? [...baseContent.abilities.values()].filter((x) => x.source !== 'class') : [...baseContent.combatArts.values()]) as Array<
        Ability | CombatArtDef
      >,
    [kind, baseContent],
  )
  const hits = all.filter((x) => !search || `${x.name} ${x.description}`.toLowerCase().includes(search.toLowerCase()))
  const allGroups = groupBy(hits)
  const groups = allGroups.filter((g) => group === null || g.key === group)
  const current = kind === 'abilities' ? f : k
  const own = isNew || current.id.startsWith(OWN_PREFIX)
  const changed = isNew || JSON.stringify(current) !== saved

  useEffect(() => {
    if (isNew) return
    if (kind === 'abilities') {
      const x = id ? content.abilities.get(id) : undefined
      const copy = x ? structuredClone(x) : emptyAbility()
      setF(copy)
      setSaved(JSON.stringify(copy))
    } else {
      const x = id ? content.combatArts.get(id) : undefined
      const copy = x ? structuredClone(x) : emptyArt()
      setK(copy)
      setSaved(JSON.stringify(copy))
    }
  }, [id, isNew, kind, contentVersion])

  const switchKind = (a: Kind) => {
    setKind(a)
    setGroup(null)
    setId(null)
    setIsNew(false)
    setMessage(null)
  }
  const create = (template?: Ability | CombatArtDef) => {
    setIsNew(true)
    setMessage(null)
    if (kind === 'abilities')
      setF(
        template
          ? {
              ...structuredClone(template as Ability),
              id: '',
              name: `${template.name} (eigen)`,
              source: (template as Ability).source === 'class' ? 'lore' : (template as Ability).source,
            }
          : emptyAbility(),
      )
    else setK(template ? { ...structuredClone(template as CombatArtDef), id: '', name: `${template.name} (eigen)` } : emptyArt())
  }

  const save = async () => {
    if (!current.name.trim()) return setMessage({ text: 'Bitte einen Namen eingeben.' })
    if (!current.description.trim()) return setMessage({ text: 'Bitte einen Regeltext (Beschreibung) eingeben.' })
    const assigned = [...content.abilities.keys(), ...content.combatArts.keys()].map((x) => x.slice(OWN_PREFIX.length))
    const nid = isNew ? OWN_PREFIX + idFromName(current.name, assigned) : current.id
    const data = kind === 'abilities' ? { ...f, id: nid, ...(f.source === 'weapon_rank' ? {} : { weaponRank: undefined }) } : artData({ ...k, id: nid })
    try {
      await api.saveContent([{ kind: kind, id: nid, data: data }])
      setIsNew(false)
      setId(nid)
      setMessage({ text: `Gespeichert: „${nid}“`, good: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, problems: err instanceof ApiError ? err.problemList : undefined })
    }
  }
  const remove = async () => {
    try {
      await api.saveContent([{ kind: kind, id: current.id, data: null }])
      setId(null)
      setMessage({ text: 'Gelöscht. Wer sie hatte, verliert sie still.', good: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, problems: err instanceof ApiError ? err.problemList : undefined })
    }
  }

  return (
    <main className="stage abilities-workshop">
      <section className="panel abilities-list">
        <div role="tablist" className="tab">
          <button role="tab" aria-selected={kind === 'abilities'} onClick={() => switchKind('abilities')}>
            Fähigkeiten
          </button>
          <button role="tab" aria-selected={kind === 'combatArts'} onClick={() => switchKind('combatArts')}>
            Kampftechniken
          </button>
        </div>
        <div className="ability-search">
          <input type="search" placeholder="Name oder Regeltext suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Suchen" />
          <button className="primary" disabled={changed && !isNew && !!id} onClick={() => create()}>
            <Symbol name="plus" /> {kind === 'abilities' ? 'Neue Fähigkeit' : 'Neue Technik'}
          </button>
        </div>
        <div className="filter-chips" role="group" aria-label="Gruppe">
          <button className={group === null ? 'selected' : ''} onClick={() => setGroup(null)}>
            Alle <span>{hits.length}</span>
          </button>
          {allGroups.map((g) => (
            <button key={g.key} className={group === g.key ? 'selected' : ''} onClick={() => setGroup(group === g.key ? null : g.key)}>
              {g.title} <span>{g.entries.length}</span>
            </button>
          ))}
        </div>
        <div className="ability-groups">
          {groups.length === 0 && <p className="hint">Nichts gefunden.</p>}
          {groups.map((g) => (
            <section key={g.key} className="ability-group">
              <h3>
                {g.title} <span className="ability-counter">{g.entries.length}</span>
              </h3>
              {g.hint && <p className="hint small">{g.hint}</p>}
              <ul className="ability-entries">
                {g.entries.map((x) => (
                  <li key={x.id}>
                    <button
                      className={`ability-entry ${x.id === id && !isNew ? 'selected' : ''}`}
                      disabled={changed && !isNew && !!id && x.id !== id}
                      onClick={() => (setIsNew(false), setId(x.id), setMessage(null))}
                    >
                      <span className="ability-entry-header">
                        <strong>{x.name}</strong>
                        {markers(x).map((m) => (
                          <span key={m} className="badge">
                            {m}
                          </span>
                        ))}
                        {x.id.startsWith(OWN_PREFIX) && <span className="badge gold">eigen</span>}
                      </span>
                      <span className="ability-entry-text">{x.description}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
      <aside className="side workshop-side">
        {!isNew && !id ? (
          <section className="panel">
            <p className="hint">
              Links etwas wählen oder neu anlegen. Eingebautes lässt sich ansehen und als eigene Vorlage kopieren. Verliehen wird auf dem Figurenbogen
              (Spielleitung → Verleihen).
            </p>
          </section>
        ) : (
          <section className="panel">
            <header className="ability-editor-header">
              <span className="hint small">
                {kind === 'abilities' ? 'Fähigkeit' : 'Kampftechnik'} · {isNew ? 'neu' : own ? 'eigen' : 'eingebaut'}
              </span>
              <h2>{current.name || 'Ohne Namen'}</h2>
              {current.description && <p>{current.description}</p>}
            </header>
            <div className="button-row">
              {own ? (
                <>
                  <button className="primary" onClick={save} disabled={!changed}>
                    Speichern
                  </button>
                  <button
                    onClick={() => (isNew ? setIsNew(false) : kind === 'abilities' ? setF(JSON.parse(saved)) : setK(JSON.parse(saved)), setMessage(null))}
                    disabled={!changed}
                  >
                    Verwerfen
                  </button>
                  {changed && <span className="badge gold">ungespeichert</span>}
                </>
              ) : (
                <>
                  <span className="badge">eingebaut, nur lesen</span>
                  <button onClick={() => create(current)}>Als eigene kopieren</button>
                </>
              )}
            </div>
            {message && (
              <div className={message.good ? 'hint' : 'warn'} role="status">
                {message.text}
                {message.problems?.length ? (
                  <ul className="rules">
                    {message.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
            <fieldset disabled={!own} className="ability-form">
              {kind === 'abilities' ? <AbilityForm f={f} setF={setF} /> : <ArtForm k={k} setK={setK} />}
            </fieldset>
            {own && !isNew && (
              <button className="quiet danger" onClick={remove}>
                Löschen
              </button>
            )}
          </section>
        )}
      </aside>
    </main>
  )
}

function AbilityForm({ f, setF }: { f: Ability; setF: (f: Ability) => void }) {
  const suggestion = f.effects.map(effectText).filter(Boolean).join('. ') + (f.effects.length ? '.' : '')
  const setEffect = (i: number, e: Effect) => setF({ ...f, effects: f.effects.map((x, j) => (j === i ? e : x)) })
  return (
    <>
      <label>
        Name
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </label>
      <label>
        Quelle
        <select
          value={f.source}
          onChange={(e) =>
            setF({
              ...f,
              source: e.target.value as Ability['source'],
              ...(e.target.value === 'weapon_rank' && !f.weaponRank ? { weaponRank: { kind: 'sword', rank: 'C' } } : {}),
            })
          }
        >
          {SOURCES.map(([q, n]) => (
            <option key={q} value={q}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {f.source === 'weapon_rank' && f.weaponRank && (
        <div className="line-row">
          <WeaponSelect value={f.weaponRank.kind} withoutStaff={false} onChange={(a) => setF({ ...f, weaponRank: { ...f.weaponRank!, kind: a } })} />
          <RankSelect value={f.weaponRank.rank} onChange={(r) => setF({ ...f, weaponRank: { ...f.weaponRank!, rank: r } })} />
        </div>
      )}
      <h3>Wirkung</h3>
      {f.effects.map((e, i) => (
        <EffectRow key={i} e={e} onChange={(x) => setEffect(i, x)} onDelete={() => setF({ ...f, effects: f.effects.filter((_, j) => j !== i) })} />
      ))}
      <select
        value=""
        aria-label="Wirkung hinzufügen"
        onChange={(e) => e.target.value && setF({ ...f, effects: [...f.effects, newEffect(e.target.value as Effect['type'])] })}
      >
        <option value="">+ Wirkung hinzufügen …</option>
        {EFFECT_TYPES.map(([t, n]) => (
          <option key={t} value={t}>
            {n}
          </option>
        ))}
      </select>
      {!f.effects.length && <p className="hint">Ohne Wirkung handhabt die SL die Fähigkeit nach dem Text.</p>}
      <label>
        Regeltext (Beschreibung)
        <textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </label>
      {suggestion && suggestion !== f.description && (
        <p className="hint">
          Vorschlag: „{suggestion}“{' '}
          <button className="quiet small" onClick={() => setF({ ...f, description: suggestion })}>
            übernehmen
          </button>
        </p>
      )}
      {f.effects.some((e) => e.type === 'action') && (
        <div className="line-row">
          <label>
            × pro Begegnung
            <input
              type="number"
              min={0}
              max={9}
              className="narrow"
              value={f.use?.perEncounter ?? 0}
              onChange={(e) => setF({ ...f, use: { ...f.use, perEncounter: Number(e.target.value) || undefined } })}
            />
          </label>
          <label>
            Abklingen (Runden)
            <input
              type="number"
              min={0}
              max={9}
              className="narrow"
              value={f.use?.cooldown ?? 0}
              onChange={(e) => setF({ ...f, use: { ...f.use, cooldown: Number(e.target.value) || undefined } })}
            />
          </label>
        </div>
      )}
    </>
  )
}

/** Edit one effect: common kinds with fields, rare ones as JSON. */
function EffectRow({ e, onChange, onDelete: onDelete }: { e: Effect; onChange: (e: Effect) => void; onDelete: () => void }) {
  const [json, setJson] = useState<string | null>(null)
  const num = (value: number | undefined, set: (n: number) => void, label: string) => (
    <label>
      {label}
      <input type="number" className="narrow" value={value ?? 0} onChange={(x) => set(Number(x.target.value) || 0)} />
    </label>
  )
  const withoutZero = <T extends Record<string, number | undefined>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as T
  let tiles: ReactNode = null
  switch (e.type) {
    case 'combat':
      tiles = (
        <>
          <div className="line-row wrap">
            {BONUS.map(([key, n]) => (
              <span key={key}>{num(e.bonus[key], (v) => onChange({ ...e, bonus: withoutZero({ ...e.bonus, [key]: v }) }), n)}</span>
            ))}
          </div>
          <ConditionFields b={e.condition} onChange={(b) => onChange({ ...e, condition: b })} />
        </>
      )
      break
    case 'stats':
      tiles = (
        <div className="line-row wrap">
          {STAT_KEYS.map((s) => (
            <span key={s}>{num(e.stats[s], (v) => onChange({ ...e, stats: withoutZero({ ...e.stats, [s]: v }) }), STAT_LABEL[s])}</span>
          ))}
        </div>
      )
      break
    case 'mental':
      tiles = (
        <div className="line-row wrap">
          {MENTAL_KEYS.map((s) => (
            <span key={s}>{num(e.stats[s], (v) => onChange({ ...e, stats: withoutZero({ ...e.stats, [s]: v }) }), s)}</span>
          ))}
        </div>
      )
      break
    case 'rule':
      tiles = (
        <>
          <select value={e.rule} onChange={(x) => onChange({ ...e, rule: x.target.value as (typeof RULES)[number] })}>
            {RULES.map((r) => (
              <option key={r} value={r}>
                {RULE_NAME[r]}
              </option>
            ))}
          </select>
          {e.rule === 'follow_up_threshold' && num(e.value ?? 4, (v) => onChange({ ...e, value: v }), 'AT-Vorsprung')}
          {e.rule === 'damage_taken_percent' && num(e.value ?? 90, (v) => onChange({ ...e, value: v }), 'Prozent')}
          {e.rule === 'effectiveness_protection' && (
            <label>
              gegen (Tags, mit Komma)
              <input
                value={(e.tags ?? []).join(', ')}
                onChange={(x) =>
                  onChange({
                    ...e,
                    tags: x.target.value
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean),
                  })
                }
              />
            </label>
          )}
          <ConditionFields b={e.condition} onChange={(b) => onChange({ ...e, condition: b })} />
        </>
      )
      break
    case 'trigger':
      tiles = (
        <>
          <div className="line-row">
            <select
              value={'fixed' in e.chance ? 'fixed' : e.chance.value}
              onChange={(x) =>
                onChange({ ...e, chance: x.target.value === 'fixed' ? { fixed: 30 } : { value: x.target.value as (typeof STAT_KEYS)[number], factor: 0.5 } })
              }
            >
              <option value="fixed">feste Chance</option>
              {STAT_KEYS.map((s) => (
                <option key={s} value={s}>
                  Chance aus {STAT_LABEL[s]}
                </option>
              ))}
            </select>
            {'fixed' in e.chance ? (
              num(e.chance.fixed, (v) => onChange({ ...e, chance: { fixed: Math.max(0, Math.min(100, v)) } }), '%')
            ) : (
              <label>
                Faktor
                <input
                  type="number"
                  step={0.01}
                  min={0.01}
                  className="narrow"
                  value={e.chance.factor}
                  onChange={(x) =>
                    onChange({
                      ...e,
                      chance: { ...(e.chance as { value: (typeof STAT_KEYS)[number]; factor: number }), factor: Number(x.target.value) || 0.5 },
                    })
                  }
                />
              </label>
            )}
          </div>
          <select value={e.effect} onChange={(x) => onChange({ ...e, effect: x.target.value as (typeof PROC_EFFECTS)[number] })}>
            {PROC_EFFECTS.map((w) => (
              <option key={w} value={w}>
                {EFFECT_NAME[w]}
              </option>
            ))}
          </select>
          <ConditionFields b={e.condition} onChange={(b) => onChange({ ...e, condition: b })} />
        </>
      )
      break
    case 'range':
      tiles = (
        <div className="line-row">
          <WeaponSelect value={e.weaponType[0]!} withoutStaff={false} onChange={(a) => onChange({ ...e, weaponType: [a] })} />
          {num(e.plus, (v) => onChange({ ...e, plus: v }), 'Felder')}
        </div>
      )
      break
    case 'movement':
      tiles = (
        <div className="line-row">
          {num(e.mov, (v) => onChange({ ...e, mov: v || undefined }), 'Mov')}
          {num(e.remainingMove, (v) => onChange({ ...e, remainingMove: v || undefined }), 'Restbewegung nach Angriff')}
        </div>
      )
      break
    case 'healing':
      tiles = (
        <div className="line-row">
          {num(e.plus, (v) => onChange({ ...e, plus: v }), 'Heilung +')}
          {num(e.selfPercent, (v) => onChange({ ...e, selfPercent: v ? Math.max(1, Math.min(100, v)) : undefined }), 'selbst mit %')}
        </div>
      )
      break
    case 'status_protection':
      tiles = (
        <div className="line-row wrap">
          {num(e.minus, (v) => onChange({ ...e, minus: v || undefined }), 'Chancen −')}
          {STATUSES.map((z) => (
            <label key={z} className="line-row">
              <input
                type="checkbox"
                checked={!!e.immune?.includes(z)}
                onChange={(x) => onChange({ ...e, immune: x.target.checked ? [...(e.immune ?? []), z] : (e.immune ?? []).filter((y) => y !== z) })}
              />{' '}
              immun: {z}
            </label>
          ))}
        </div>
      )
      break
    case 'action':
      tiles = <p className="hint">Erscheint als Befehl im Spiel; die SL handhabt die Wirkung (E-87).</p>
      break
  }
  return (
    <div className="effect-line-row">
      <div className="line-row">
        <strong>{EFFECT_TYPES.find(([t]) => t === e.type)?.[1] ?? e.type}</strong>
        <span className="hint grow">{effectText(e)}</span>
        <button className="quiet small" onClick={() => setJson(json === null ? JSON.stringify(e, null, 1) : null)}>
          JSON
        </button>
        <button className="quiet small" onClick={onDelete} aria-label="Wirkung entfernen">
          ✕
        </button>
      </div>
      {json !== null ? (
        <label>
          JSON (für seltene Wirkungsarten)
          <textarea
            rows={4}
            value={json}
            onChange={(x) => {
              setJson(x.target.value)
              try {
                onChange(JSON.parse(x.target.value) as Effect)
              } catch {
                // only apply once the JSON is valid
              }
            }}
          />
        </label>
      ) : (
        tiles
      )}
    </div>
  )
}

function ConditionFields({
  b,
  onChange,
}: {
  b: Extract<Effect, { type: 'combat' }>['condition']
  onChange: (b: Extract<Effect, { type: 'combat' }>['condition']) => void
}) {
  const x = b ?? {}
  const set = (isNew: typeof x) => {
    const clean = Object.fromEntries(Object.entries(isNew).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0)))
    onChange(Object.keys(clean).length ? clean : undefined)
  }
  return (
    <details className="condition" open={!!b}>
      <summary>Bedingung {b ? `(${conditionText(b).replace(/: $/, '')})` : '(immer)'}</summary>
      <div className="line-row wrap">
        <label>
          Wann
          <select
            value={x.initiated === undefined ? '' : x.initiated ? 'attack' : 'defense'}
            onChange={(e) => set({ ...x, initiated: e.target.value === '' ? undefined : e.target.value === 'attack' })}
          >
            <option value="">immer</option>
            <option value="attack">beim Angreifen</option>
            <option value="defense">beim Verteidigen</option>
          </select>
        </label>
        <label>
          Mit Waffe
          <select value={x.weaponType?.[0] ?? ''} onChange={(e) => set({ ...x, weaponType: e.target.value ? [e.target.value as WeaponType] : undefined })}>
            <option value="">jede</option>
            {WEAPON_TYPES.map((a) => (
              <option key={a} value={a}>
                {WEAPON_TYPE_NAME[a]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Unter % HP
          <input
            type="number"
            min={0}
            max={100}
            className="narrow"
            value={x.hpBelowPercent ?? 0}
            onChange={(e) => set({ ...x, hpBelowPercent: Number(e.target.value) || undefined })}
          />
        </label>
        <label>
          Ab Entfernung
          <input
            type="number"
            min={0}
            max={9}
            className="narrow"
            value={x.distanceMin ?? 0}
            onChange={(e) => set({ ...x, distanceMin: Number(e.target.value) || undefined })}
          />
        </label>
        <label>
          Nach Feldern Bewegung
          <input
            type="number"
            min={0}
            max={20}
            className="narrow"
            value={x.movedMin ?? 0}
            onChange={(e) => set({ ...x, movedMin: Number(e.target.value) || undefined })}
          />
        </label>
      </div>
    </details>
  )
}

function WeaponSelect({ value: value, withoutStaff: withoutStaff, onChange }: { value: WeaponType; withoutStaff: boolean; onChange: (a: WeaponType) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as WeaponType)} aria-label="Waffenart">
      {WEAPON_TYPES.filter((a) => !withoutStaff || !['staff', 'wish_magic', 'will_magic'].includes(a)).map((a) => (
        <option key={a} value={a}>
          {WEAPON_TYPE_NAME[a]}
        </option>
      ))}
    </select>
  )
}

function RankSelect({ value: value, onChange }: { value: (typeof RANKS)[number]; onChange: (r: (typeof RANKS)[number]) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as (typeof RANKS)[number])} aria-label="Rang">
      {RANKS.filter((r) => r !== 'E').map((r) => (
        <option key={r} value={r}>
          Rang {r}
        </option>
      ))}
    </select>
  )
}

function ArtForm({ k, setK }: { k: CombatArtDef; setK: (k: CombatArtDef) => void }) {
  const classes = [...content.classes.values()].filter((x) => x.playable && [...x.weapons.main, ...x.weapons.beside].includes(k.kind))
  const num = (tile: 'uses' | 'mt' | 'hit' | 'crit' | 'rangePlus' | 'knockback', label: string, min = -99) => (
    <label>
      {label}
      <input type="number" min={min} className="narrow" value={k[tile]} onChange={(e) => setK({ ...k, [tile]: Math.max(min, Number(e.target.value) || 0) })} />
    </label>
  )
  const combat = (tile: 'avoid' | 'prot' | 'as' | 'critAvoid', label: string) => (
    <label>
      {label}
      <input
        type="number"
        className="narrow"
        value={k.bonus?.[tile] ?? 0}
        onChange={(e) => setK({ ...k, bonus: { ...k.bonus, [tile]: Number(e.target.value) || 0 } })}
      />
    </label>
  )
  const toggle = (tile: 'brave' | 'noCounter' | 'halveDefense' | 'healDamage' | 'noFollowUp' | 'magical', label: string) => (
    <label className="line-row">
      <input type="checkbox" checked={k[tile]} onChange={(e) => setK({ ...k, [tile]: e.target.checked })} /> {label}
    </label>
  )
  return (
    <>
      <label>
        Name
        <input value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} />
      </label>
      <div className="line-row">
        <WeaponSelect value={k.kind} withoutStaff onChange={(a) => setK({ ...k, kind: a as CombatArtDef['kind'], classId: undefined })} />
        <RankSelect value={k.rank} onChange={(r) => setK({ ...k, rank: r })} />
        <select value={k.classId ?? ''} onChange={(e) => setK({ ...k, classId: e.target.value || undefined })} aria-label="Klassenkunst">
          <option value="">für alle (Waffenrang)</option>
          {classes.map((x) => (
            <option key={x.id} value={x.id}>
              nur {x.name}
            </option>
          ))}
        </select>
      </div>
      <div className="line-row wrap">
        {num('uses', 'Hb', 1)}
        {num('mt', 'Mt')}
        {num('hit', 'Treffer')}
        {num('crit', 'Krit')}
        {num('rangePlus', 'Reichweite +', 0)}
        {num('knockback', 'Zurückstoßen', 0)}
        <label>
          Mindestschaden
          <input
            type="number"
            min={0}
            className="narrow"
            value={k.minDamage ?? 0}
            onChange={(e) => {
              const n = Math.max(0, Number(e.target.value) || 0)
              const { minDamage: _m, ...rest } = k
              setK(n ? { ...rest, minDamage: n } : rest)
            }}
          />
        </label>
      </div>
      <p className="hint">Im ganzen Kampf (auch beim Gegenangriff des Ziels):</p>
      <div className="line-row wrap">
        {combat('avoid', 'Ausweichen')}
        {combat('prot', 'Schutz/Abwehr')}
        {combat('as', 'AT')}
        {combat('critAvoid', 'Krit-Ausweichen')}
      </div>
      <div className="line-row wrap">
        <label>
          Schläge
          <input
            type="number"
            min={1}
            max={5}
            className="narrow"
            value={k.strikes?.count ?? 1}
            onChange={(e) => {
              const n = Math.min(5, Math.max(1, Number(e.target.value) || 1))
              const { strikes: _s, ...rest } = k
              setK(n > 1 ? { ...rest, strikes: { count: n, percent: k.strikes?.percent ?? 100 } } : rest)
            }}
          />
        </label>
        {k.strikes && (
          <label>
            Schaden je Schlag %
            <input
              type="number"
              min={1}
              max={100}
              className="narrow"
              value={k.strikes.percent}
              onChange={(e) => setK({ ...k, strikes: { count: k.strikes!.count, percent: Math.min(100, Math.max(1, Number(e.target.value) || 100)) } })}
            />
          </label>
        )}
        <label>
          Auslöser: Angriff +
          <input
            type="number"
            min={0}
            className="narrow"
            value={k.proc?.atk ?? 0}
            onChange={(e) => {
              const n = Math.max(0, Number(e.target.value) || 0)
              const { proc: _p, ...rest } = k
              setK(n ? { ...rest, proc: { value: k.proc?.value ?? 'str', divisor: k.proc?.divisor ?? 2, atk: n } } : rest)
            }}
          />
        </label>
        {k.proc && (
          <label>
            Chance = Wert / 2
            <select
              value={k.proc.value}
              onChange={(e) => setK({ ...k, proc: { ...k.proc!, value: e.target.value as NonNullable<CombatArtDef['proc']>['value'] } })}
            >
              {STAT_KEYS.filter((s) => s !== 'hp').map((s) => (
                <option key={s} value={s}>
                  {STAT_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="line-row wrap">
        {toggle('brave', 'zwei Schläge')}
        {toggle('noCounter', 'kein Gegenangriff')}
        {toggle('halveDefense', 'halbiert Schutz/Abwehr')}
        {toggle('healDamage', 'heilt um den Schaden')}
        {toggle('noFollowUp', 'kein Nachsetzen')}
        {toggle('magical', 'magischer Angriff')}
      </div>
      <label>
        Effektiv gegen (Tags, mit Komma: cavalry, flier, armored …)
        <input
          value={k.effectiveAgainst.join(', ')}
          onChange={(e) =>
            setK({
              ...k,
              effectiveAgainst: e.target.value
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean),
            })
          }
        />
      </label>
      <label>
        Beschreibung
        <textarea rows={2} value={k.description} onChange={(e) => setK({ ...k, description: e.target.value })} />
      </label>
      <ArtPreview k={k} />
    </>
  )
}

/** Example calculation: level 20 mercenary with a weapon of the type against a level 20 soldier, without and with the art. */
function ArtPreview({ k }: { k: CombatArtDef }) {
  const weapon = [...content.weapons.values()].find((w) => w.kind === k.kind && !w.natural && (w.rank === 'E' || w.rank === 'D'))
  if (!weapon) return null
  try {
    const a = enemyUnit(content, 'soeldner', 20, { weapon: weapon.id })
    const d = enemyUnit(content, 'soldat', 20)
    const dist = Math.max(1, weapon.range[0]!)
    const without = forecast(a, d, dist)
    const withValue = forecast(a, d, dist, { kind: toArt({ ...k, id: k.id || 'vorschau' }) })
    const line = (n: string, f: typeof without) => (
      <tr>
        <th>{n}</th>
        <td className="number">
          {f.attacker.damage}
          {f.attacker.strikes === 2 ? ' ×2' : ''}
          {f.attacker.attacks === 2 ? ' (Nachsetzen)' : ''}
        </td>
        <td className="number">{f.attacker.hit} %</td>
        <td className="number">{f.attacker.crit} %</td>
        <td>{f.defender ? `${f.defender.damage} / ${f.defender.hit} %` : 'kein Gegenangriff'}</td>
      </tr>
    )
    return (
      <div className="art-preview">
        <p className="hint">
          Beispiel: Söldner Stufe 20 mit {weapon.name} gegen Soldat Stufe 20 (Entfernung {dist})
        </p>
        <table className="stats-table small">
          <thead>
            <tr>
              <th />
              <th>Schaden</th>
              <th>Treffer</th>
              <th>Krit</th>
              <th>Gegenangriff</th>
            </tr>
          </thead>
          <tbody>
            {line('normal', without)}
            {line(k.name || 'mit Technik', withValue)}
          </tbody>
        </table>
      </div>
    )
  } catch (err) {
    return <p className="hint">Vorschau nicht möglich: {(err as Error).message}</p>
  }
}

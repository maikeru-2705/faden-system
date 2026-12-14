/** Data of the abilities editor: sources, effect types, empty templates and grouping for the list. */
import { type Ability, type CombatArtDef, OWN_PREFIX, WEAPON_TYPE_LABEL, type Effect } from '@faden/content'
import { RANKS, WEAPON_TYPES } from '@faden/rules'
import { content } from '../../../lib/content.ts'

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
export function groupBy(xs: Entry[]): Array<{ key: string; title: string; hint?: string; entries: Entry[] }> {
  const m = new Map<string, { key: string; title: string; hint?: string; entries: Entry[] }>()
  const inward = (key: string, trackTitle: string, x: Entry, hint?: string) => {
    if (!m.has(key)) m.set(key, { key, title: trackTitle, ...(hint ? { hint } : {}), entries: [] })
    m.get(key)!.entries.push(x)
  }
  for (const x of xs) {
    if (x.id.startsWith(OWN_PREFIX)) inward('eigen', 'Eigene', x, 'In der Werkstatt angelegt; änderbar.')
    else if ('source' in x) {
      if (x.source === 'personal' && x.notSelectable)
        inward('personal_old', 'Persönlich · alte Fassung', x, 'Nicht mehr wählbar; bestehende Figuren behalten sie.')
      else if (x.source === 'weapon_rank' && x.weaponRank) inward(`rang:${x.weaponRank.kind}`, `Waffenrang · ${WEAPON_TYPE_LABEL[x.weaponRank.kind]}`, x)
      else {
        const [trackTitle, hint] = SOURCE_TITLE[x.source] ?? [x.source, '']
        inward(x.source, trackTitle, x, hint)
      }
    } else inward(`art:${x.kind}`, WEAPON_TYPE_LABEL[x.kind], x)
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
    'personal_old',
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
export function markers(x: Entry): string[] {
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
export type Kind = 'abilities' | 'combatArts'
/** Sources that can be assigned in the workshop (class abilities are tied to the class data). */
export const SOURCES: Array<[Ability['source'], string]> = [
  ['lore', 'Lore / Story (verleiht die SL)'],
  ['personal', 'Persönlich (Auswahl bei der Erschaffung; mit „ab Stufe“: Stufenfähigkeit einer Linie)'],
  ['weapon_rank', 'Waffenrang (lernt jeder beim Rang)'],
  ['mastery', 'Meisterung (verleiht die SL)'],
  ['enemy', 'Gegner'],
]
export const EFFECT_TYPES: Array<[Effect['type'], string]> = [
  ['combat', 'Kampfbonus'],
  ['stats', 'Werte'],
  ['mental', 'Mentale Werte'],
  ['rule', 'Sonderregel'],
  ['trigger', 'Auslöser (Chance)'],
  ['aura', 'Aura (Verbündete oder Gegner in Reichweite)'],
  ['per_nearby', 'Je Einheit in der Nähe'],
  ['range', 'Reichweite'],
  ['movement', 'Bewegung'],
  ['healing', 'Heilung'],
  ['status_protection', 'Zustandsschutz'],
  ['action', 'Aktion (SL handhabt)'],
]
export const newEffect = (type: Effect['type']): Effect =>
  (
    ({
      combat: { type: 'combat', bonus: { hit: 10 } },
      stats: { type: 'stats', stats: { def: 2 } },
      mental: { type: 'mental', stats: { will: 2 } },
      rule: { type: 'rule', rule: 'guaranteed_follow_up' },
      trigger: { type: 'trigger', chance: { value: 'dex', factor: 0.5 }, effect: 'guaranteed_crit' },
      range: { type: 'range', weaponType: ['bow'], plus: 1 },
      aura: { type: 'aura', radius: 1, target: 'allies', bonus: { hit: 10 } },
      per_nearby: { type: 'per_nearby', radius: 1, who: 'allies', bonus: { hit: 5 }, max: 3 },
      movement: { type: 'movement', mov: 1 },
      healing: { type: 'healing', plus: 5 },
      status_protection: { type: 'status_protection', minus: 20 },
      action: { type: 'action', action: 'eigene' },
    }) as Partial<Record<Effect['type'], Effect>>
  )[type] ?? { type: 'action', action: 'eigene' }
export const emptyAbility = (): Ability => ({ id: '', name: '', source: 'lore', description: '', effects: [] })
export const emptyArt = (): CombatArtDef => ({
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
export function artData(k: CombatArtDef) {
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

/** Werte für den Figurenbogen und den Markdown-Export (rein, ohne React). */
import {
  attackPower,
  attackSpeed,
  avoid,
  build,
  critAvoid,
  critRate,
  hitRate,
  MOVEMENT_RANK_TYPES,
  RANKS,
  STAT_KEYS,
  WEAPON_TYPES,
  type MovementRankType,
  type Stats,
} from '@faden/rules'
import {
  classCap,
  SKILLS,
  characterUnit,
  characterMental,
  characterPersonalStats,
  BACKGROUNDS,
  ORIGINS,
  artSlotsOf,
  RANK_EXP,
  type Content,
} from '@faden/content'
import {
  equippedOf,
  heirEquipped,
  heirLearned,
  skillsOf,
  characterLearned,
  rankOf,
  growthOf,
  type CharacterState,
  type Slots,
  type SlotChoice,
} from '@faden/game'

export const STAT_LABEL: Record<(typeof STAT_KEYS)[number], string> = {
  hp: 'HP',
  str: 'Str',
  mag: 'Mag',
  spd: 'Spd',
  dex: 'Dex',
  def: 'Def',
  res: 'Res',
  lck: 'Lck',
  cha: 'Cha',
}
import { WEAPON_TYPE_LABEL as WEAPON_TYPE_NAME, MOVEMENT_RANK_LABEL as MOVEMENT_TYPE_NAME } from '@faden/content'
export { WEAPON_TYPE_NAME, MOVEMENT_TYPE_NAME }

export interface SheetData {
  name: string
  classId: string
  level: number
  exp: number
  background: string
  origin: string
  stats: Array<{ k: (typeof STAT_KEYS)[number]; personal: number; mod: number; shown: number; limit: number; growthRates: number }>
  combat: Array<[string, number | string]>
  mental: Array<[string, number]>
  skills: string[]
  ranks: Array<{ kind: (typeof WEAPON_TYPES)[number]; rank: string; exp: number; next: number | null; talent: boolean; unlocking: string | null }>
  movementRanks: Array<{ kind: MovementRankType; rank: string; exp: number; next: number | null }>
  /** Wirksame Fähigkeiten: persönlich, Klasse, ausgerüstet. */
  abilities: Array<{ name: string; description: string }>
  personal: Entry
  classAbility: Entry | null
  /** Lore und Talismane: gelten immer, ohne Slot (E-118). */
  more: Entry[]
  /** Kampftechnik-Slots der Klasse (3 + Klassenbonus, E-117). */
  artSlots: number
  /** Alles Gelernte mit Slot-Status (E-111). */
  learned: Entry[]
  arts: Entry[]
  inventory: Array<{ id: string; name: string; info: string }>
}

/** Eine Fähigkeit oder Kampfkunst auf dem Bogen. */
export interface Entry {
  id: string
  name: string
  description: string
  /** Herkunft, z. B. „Meisterung“, „Schwert C“, „Klasse Reiter“, „verliehen“. */
  source: string
  off: boolean
}

/** Woher eine gelernte Fähigkeit kommt. */
export function abilitySource(c: Content, id: string, f?: SlotChoice): string {
  const x = c.abilities.get(id)
  if (!x) return ''
  if (f?.granted?.abilities.includes(id)) return 'verliehen'
  if (x.weaponRank) return `${WEAPON_TYPE_NAME[x.weaponRank.kind]} ${x.weaponRank.rank}`
  return { class: 'Klasse', mastery: 'Meisterung', weapon_rank: 'Waffenrang', personal: 'Persönlich', lore: 'Lore', enemy: 'verliehen' }[x.source]
}

/** Werte-Zeile einer Kampfkunst. */
export function artInfo(c: Content, id: string): string {
  const k = c.combatArts.get(id)
  if (!k) return ''
  const t = [
    `Hb ${k.uses}`,
    k.mt && `Mt ${k.mt > 0 ? '+' : ''}${k.mt}`,
    k.hit && `Tr ${k.hit > 0 ? '+' : ''}${k.hit}`,
    k.crit && `Kr +${k.crit}`,
    k.rangePlus && `Rw +${k.rangePlus}`,
  ].filter(Boolean)
  return `${t.join(' · ')} – ${k.description}`
}

/** Was beim nächsten Rang dieser Waffenart dazukommt. */
function unlocking(c: Content, f: { classId: string }, kind: (typeof WEAPON_TYPES)[number], rankValue: string): string | null {
  const nextOf = RANKS[RANKS.indexOf(rankValue as (typeof RANKS)[number]) + 1]
  if (!nextOf) return null
  const isNew = [
    ...[...c.abilities.values()].filter((x) => x.weaponRank?.kind === kind && x.weaponRank.rank === nextOf).map((x) => x.name),
    ...[...c.combatArts.values()]
      .filter((k) => k.kind === kind && k.rank === nextOf && (!k.classId || k.classId === f.classId))
      .map((k) => `Technik ${k.name}`),
  ]
  return isNew.length ? `Bei ${nextOf}: ${isNew.join(', ')}` : null
}

/** Der Fähigkeiten-Teil des Bogens (E-111): persönlich, Klasse, Gelerntes mit Slot-Status. */
export type AbilitiesData = Pick<SheetData, 'personal' | 'classAbility' | 'more' | 'artSlots' | 'learned' | 'arts'>

function abilitiesData(
  c: Content,
  o: {
    personal: string
    personalText?: string
    classId: string
    learned: Slots
    slots: Slots
    choice: SlotChoice
    lore?: readonly string[]
    inventory: readonly string[]
  },
): AbilitiesData {
  const k = c.classes.get(o.classId)!
  const px = c.abilities.get(o.personal)
  const personal: Entry = {
    id: o.personal,
    name: px?.name ?? o.personal,
    description: o.personal === 'eigene' && o.personalText ? o.personalText : (px?.description ?? ''),
    source: 'Persönlich',
    off: true,
  }
  const kx = k.ability ? c.abilities.get(k.ability) : undefined
  const classAbility: Entry | null = kx ? { id: kx.id, name: kx.name, description: kx.description, source: `Klasse ${k.name}`, off: true } : null
  const learned: Entry[] = o.learned.abilities.map((id) => {
    const x = c.abilities.get(id)
    return { id, name: x?.name ?? id, description: x?.description ?? '', source: abilitySource(c, id, o.choice), off: o.slots.abilities.includes(id) }
  })
  const arts: Entry[] = o.learned.arts.map((id) => {
    const x = c.combatArts.get(id)
    const source = !x
      ? ''
      : o.choice.granted?.arts.includes(id)
        ? 'verliehen'
        : x.classId
          ? `Klasse ${c.classes.get(x.classId)?.name ?? x.classId}`
          : `${WEAPON_TYPE_NAME[x.kind]} ${x.rank}`
    return { id, name: x?.name ?? id, description: artInfo(c, id), source: source, off: o.slots.arts.includes(id) }
  })
  const loreIds = [...(o.lore ?? []), ...(o.choice.granted?.abilities ?? [])].filter((id) => c.abilities.get(id)?.source === 'lore')
  const more: Entry[] = [
    ...[...new Set(loreIds)].map((id) => ({
      id,
      name: c.abilities.get(id)!.name,
      description: c.abilities.get(id)!.description,
      source: 'Lore',
      off: true,
    })),
    ...o.inventory.flatMap((gid) => {
      const g = c.items.get(gid)
      const x = g?.kind === 'talisman' && g.ability ? c.abilities.get(g.ability) : undefined
      return x ? [{ id: x.id, name: x.name, description: x.description, source: `Talisman: ${g!.name}`, off: true }] : []
    }),
  ]
  return { personal: personal, classAbility: classAbility, more: more, artSlots: artSlotsOf(k), learned: learned, arts: arts }
}

/** Kampfwerte einer Figur der Spieldaten (Spielerfigur oder Erbe). */
function combatStats(c: Content, id: string, weapon: string | undefined, mov: number): Array<[string, number | string]> {
  const u = characterUnit(c, id)
  const w = u.weapon
  return [
    ['Waffe', w ? (c.weapons.get(weapon ?? '')?.name ?? '–') : '–'],
    ['Angriff', w ? attackPower(u) : '–'],
    ['Angriffstempo', attackSpeed(u)],
    ['Treffer', w ? hitRate(u) : '–'],
    ['Ausweichen', avoid(u)],
    ['Krit', w ? critRate(u) : '–'],
    ['Krit-Ausweichen', critAvoid(u)],
    ['Bld', build(u)],
    ['Mov', mov],
  ]
}

function inventoryRow(c: Content, id: string, charges?: Record<string, number>): { id: string; name: string; info: string } {
  const g = c.items.get(id)
  if (g) return { id, name: g.name, info: `${charges?.[id] ?? g.charges}/${g.charges} Ladungen · ${g.description}` }
  const x = c.weapons.get(id)
  return {
    id,
    name: x?.name ?? id,
    info: x ? `${WEAPON_TYPE_NAME[x.kind]} ${x.rank} · Mt ${x.mt} · Tr ${x.hit} · Kr ${x.crit} · Gw ${x.wt} · Rw ${x.range.join('–')}` : '',
  }
}

/** Bogen eines Erben (E-115): Werte aus den Daten, Slots aus dem Spielstand. */
export interface HeirSheetData extends AbilitiesData {
  id: string
  name: string
  title: string
  description: string
  classId: string
  level: number
  beastForm: string | null
  stats: Array<{ k: (typeof STAT_KEYS)[number]; shown: number; limit: number }>
  combat: Array<[string, number | string]>
  mental: Array<[string, number]>
  ranks: Array<{ kind: (typeof WEAPON_TYPES)[number]; rank: string; unlocking: string | null }>
  inventory: Array<{ id: string; name: string; info: string }>
}

export function heirSheetData(c: Content, id: string, choice: SlotChoice = {}): HeirSheetData {
  const f = c.characters.get(id)!
  const k = c.classes.get(f.path.at(-1)!)!
  const p = characterPersonalStats(c, id)
  const stats = STAT_KEYS.map((s) => ({ k: s, shown: Math.min(p[s] + (k.modifiers[s] ?? 0), classCap(k, s)), limit: classCap(k, s) }))
  const m = characterMental(c, id)
  const learned = heirLearned(c, f, choice)
  const ranks = WEAPON_TYPES.flatMap((kind) => {
    const rankValue = f.ranks[kind]
    return rankValue && rankValue !== 'E' ? [{ kind: kind, rank: rankValue, unlocking: unlocking(c, { classId: k.id }, kind, rankValue) }] : []
  })
  return {
    id,
    name: f.name,
    title: f.title,
    description: f.description,
    classId: k.name,
    level: f.level,
    beastForm: f.beastForm ?? null,
    stats: stats,
    combat: combatStats(
      c,
      id,
      f.inventory.find((x) => c.weapons.has(x)),
      k.mov,
    ),
    mental: [
      ['Wissen', m.knowledge],
      ['Weisheit', m.wisdom],
      ['Wille', m.will],
      ['Wunsch', m.wish],
    ],
    ranks: ranks,
    inventory: f.inventory.map((x) => inventoryRow(c, x)),
    ...abilitiesData(c, {
      personal: f.personal,
      classId: k.id,
      learned: learned,
      slots: heirEquipped(c, f, choice, learned),
      choice: choice,
      lore: f.extraAbilities,
      inventory: f.inventory,
    }),
  }
}

export function sheetData(c: Content, f: CharacterState): SheetData {
  const k = c.classes.get(f.classId)!
  const growthRates = growthOf(c, f)
  const stats = STAT_KEYS.map((s) => ({
    k: s,
    personal: f.stats[s],
    mod: k.modifiers[s] ?? 0,
    shown: Math.min(f.stats[s] + (k.modifiers[s] ?? 0), classCap(k, s)),
    limit: classCap(k, s),
    growthRates: growthRates[s],
  }))
  const combat = combatStats(c, f.id, f.inventory[0], k.mov)
  const m = characterMental(c, f.id)
  const mental: Array<[string, number]> = [
    ['Wissen', m.knowledge],
    ['Weisheit', m.wisdom],
    ['Wille', m.will],
    ['Wunsch', m.wish],
  ]
  const thresholds = Object.values(RANK_EXP)
  const ranks = WEAPON_TYPES.map((kind) => {
    const ep = f.rankExp[kind] ?? 0
    const rankValue = rankOf(ep)
    return {
      kind: kind,
      rank: rankValue,
      exp: ep,
      next: thresholds.find((x) => x > ep) ?? null,
      talent: f.creation.talents.includes(kind),
      unlocking: unlocking(c, f, kind, rankValue),
    }
  })
  const movementRanks = MOVEMENT_RANK_TYPES.map((kind) => {
    const ep = f.rankExp[kind] ?? 0
    return { kind: kind, rank: rankOf(ep), exp: ep, next: thresholds.find((x) => x > ep) ?? null }
  })
  const g = characterLearned(c, f)
  const {
    personal: personal,
    classAbility: classAbility,
    more: more,
    artSlots: artSlots,
    learned: learned,
    arts: arts,
  } = abilitiesData(c, {
    personal: f.creation.personal ?? 'eigene',
    ...(f.creation.personalText ? { personalText: f.creation.personalText } : {}),
    classId: f.classId,
    learned: g,
    slots: equippedOf(c, f, g),
    choice: f,
    inventory: f.inventory,
  })
  const abilities = [personal, ...(classAbility ? [classAbility] : []), ...more, ...learned.filter((x) => x.off)].map((x) => ({
    name: x === classAbility ? `${x.name} (Klasse)` : x.name,
    description: x.description,
  }))
  const inventory = f.inventory.map((id) => inventoryRow(c, id, f.charges))
  return {
    name: f.creation.name,
    classId: k.name,
    level: f.level,
    exp: f.exp,
    background: BACKGROUNDS.find((h) => h.id === f.creation.background)?.name ?? '',
    origin: ORIGINS.find((h) => h.id === f.creation.origin)?.name ?? '',
    stats: stats,
    combat: combat,
    mental,
    skills: skillsOf(f.creation).map((id) => SKILLS.find((x) => x.id === id)?.name ?? id),
    ranks: ranks,
    movementRanks: movementRanks,
    abilities: abilities,
    personal: personal,
    classAbility: classAbility,
    more: more,
    artSlots: artSlots,
    learned: learned,
    arts: arts,
    inventory: inventory,
  }
}

/** Bogen als Markdown (für den Vault). */
export function sheetMarkdown(c: Content, f: CharacterState): string {
  const d = sheetData(c, f)
  const z: string[] = []
  z.push(`# ${d.name}`, '', `${d.classId} · Stufe ${d.level} · ${d.exp} EP · ${d.background} · ${d.origin}`, '')
  if (f.creation.description) z.push(f.creation.description, '')
  z.push('## Werte', '', `| | ${d.stats.map((w) => STAT_LABEL[w.k]).join(' | ')} |`, `|---|${d.stats.map(() => '---').join('|')}|`)
  z.push(`| Wert | ${d.stats.map((w) => w.shown).join(' | ')} |`)
  z.push(`| Grenze | ${d.stats.map((w) => w.limit).join(' | ')} |`)
  z.push(`| Wachstum | ${d.stats.map((w) => `${w.growthRates} %`).join(' | ')} |`, '')
  z.push('## Kampf', '', ...d.combat.map(([k, v]) => `- **${k}:** ${v}`), '')
  z.push('## Mentale Werte', '', d.mental.map(([k, v]) => `${k} ${v}`).join(' · '), '')
  z.push('## Fertigkeiten', '', d.skills.join(', ') || '–', '')
  z.push(
    '## Ränge',
    '',
    d.ranks
      .filter((r) => r.exp > 0 || r.talent)
      .map((r) => `${WEAPON_TYPE_NAME[r.kind]} ${r.rank} (${r.exp} Rang-EP${r.talent ? ', Talent' : ''})`)
      .join(' · ') || '–',
    '',
  )
  z.push('## Fähigkeiten', '', ...d.abilities.map((x) => `- **${x.name}:** ${x.description}`), '')
  const reserve = d.learned.filter((x) => !x.off)
  if (reserve.length) z.push('Gelernt, nicht ausgerüstet: ' + reserve.map((x) => x.name).join(', '), '')
  const arts = d.arts.filter((x) => x.off)
  z.push('## Kampftechniken', '', ...(arts.length ? arts.map((x) => `- **${x.name}** (${x.source}): ${x.description}`) : ['–']), '')
  z.push('## Inventar', '', ...d.inventory.map((x, i) => `- ${x.name}${i === 0 ? ' (ausgerüstet)' : ''} – ${x.info}`), '')
  z.push(`*Export aus dem Faden-System, ${new Date().toLocaleDateString('de-DE')}.*`, '')
  return z.join('\n')
}

/** Erwartete persönliche Werte nach `stufen` Aufstiegen (grob: ohne Obergrenzen und Klassenwechsel). */
export function expected(start: Stats, growthRates: Stats, levels: number): Stats {
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = start[s] + Math.floor((Math.max(0, growthRates[s]) * levels) / 100)
  return out
}

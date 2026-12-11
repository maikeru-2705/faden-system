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
export const WEAPON_TYPE_NAME: Record<(typeof WEAPON_TYPES)[number], string> = {
  schwert: 'Schwert',
  lanze: 'Lanze',
  axt: 'Axt',
  bogen: 'Bogen',
  faust: 'Faust',
  wunschmagie: 'Wunschmagie',
  willensmagie: 'Willensmagie',
  stab: 'Stab',
}
export const MOVEMENT_TYPE_NAME: Record<MovementRankType, string> = {
  infanterie: 'Infanterie',
  gepanzert: 'Schwere Rüstung',
  beritten: 'Reiten',
  flieger: 'Fliegen',
}

export interface SheetData {
  name: string
  klasse: string
  stufe: number
  ep: number
  hintergrund: string
  herkunft: string
  werte: Array<{ k: (typeof STAT_KEYS)[number]; persoenlich: number; mod: number; gezeigt: number; grenze: number; wachstum: number }>
  kampf: Array<[string, number | string]>
  mental: Array<[string, number]>
  fertigkeiten: string[]
  raenge: Array<{ art: (typeof WEAPON_TYPES)[number]; rang: string; ep: number; naechste: number | null; talent: boolean; freischaltung: string | null }>
  bewegungsraenge: Array<{ art: MovementRankType; rang: string; ep: number; naechste: number | null }>
  /** Wirksame Fähigkeiten: persönlich, Klasse, ausgerüstet. */
  faehigkeiten: Array<{ name: string; beschreibung: string }>
  persoenlich: Entry
  klassenFaehigkeit: Entry | null
  /** Lore und Talismane: gelten immer, ohne Slot (E-118). */
  weitere: Entry[]
  /** Kampftechnik-Slots der Klasse (3 + Klassenbonus, E-117). */
  kunstSlots: number
  /** Alles Gelernte mit Slot-Status (E-111). */
  gelernt: Entry[]
  kuenste: Entry[]
  inventar: Array<{ id: string; name: string; info: string }>
}

/** Eine Fähigkeit oder Kampfkunst auf dem Bogen. */
export interface Entry {
  id: string
  name: string
  beschreibung: string
  /** Herkunft, z. B. „Meisterung“, „Schwert C“, „Klasse Reiter“, „verliehen“. */
  quelle: string
  aus: boolean
}

/** Woher eine gelernte Fähigkeit kommt. */
export function abilitySource(c: Content, id: string, f?: SlotChoice): string {
  const x = c.faehigkeiten.get(id)
  if (!x) return ''
  if (f?.verliehen?.faehigkeiten.includes(id)) return 'verliehen'
  if (x.waffenrang) return `${WEAPON_TYPE_NAME[x.waffenrang.art]} ${x.waffenrang.rang}`
  return { klasse: 'Klasse', meisterung: 'Meisterung', waffenrang: 'Waffenrang', persoenlich: 'Persönlich', lore: 'Lore', gegner: 'verliehen' }[x.quelle]
}

/** Werte-Zeile einer Kampfkunst. */
export function artInfo(c: Content, id: string): string {
  const k = c.kampfkuenste.get(id)
  if (!k) return ''
  const t = [
    `Hb ${k.hb}`,
    k.mt && `Mt ${k.mt > 0 ? '+' : ''}${k.mt}`,
    k.hit && `Tr ${k.hit > 0 ? '+' : ''}${k.hit}`,
    k.krit && `Kr +${k.krit}`,
    k.rwPlus && `Rw +${k.rwPlus}`,
  ].filter(Boolean)
  return `${t.join(' · ')} – ${k.beschreibung}`
}

/** Was beim nächsten Rang dieser Waffenart dazukommt. */
function unlocking(c: Content, f: { klasse: string }, kind: (typeof WEAPON_TYPES)[number], rankValue: string): string | null {
  const nextOf = RANKS[RANKS.indexOf(rankValue as (typeof RANKS)[number]) + 1]
  if (!nextOf) return null
  const isNew = [
    ...[...c.faehigkeiten.values()].filter((x) => x.waffenrang?.art === kind && x.waffenrang.rang === nextOf).map((x) => x.name),
    ...[...c.kampfkuenste.values()].filter((k) => k.art === kind && k.rang === nextOf && (!k.klasse || k.klasse === f.klasse)).map((k) => `Technik ${k.name}`),
  ]
  return isNew.length ? `Bei ${nextOf}: ${isNew.join(', ')}` : null
}

/** Der Fähigkeiten-Teil des Bogens (E-111): persönlich, Klasse, Gelerntes mit Slot-Status. */
export type AbilitiesData = Pick<SheetData, 'persoenlich' | 'klassenFaehigkeit' | 'weitere' | 'kunstSlots' | 'gelernt' | 'kuenste'>

function abilitiesData(
  c: Content,
  o: {
    persoenlich: string
    persoenlichText?: string
    klasse: string
    gelernt: Slots
    slots: Slots
    wahl: SlotChoice
    lore?: readonly string[]
    inventar: readonly string[]
  },
): AbilitiesData {
  const k = c.klassen.get(o.klasse)!
  const px = c.faehigkeiten.get(o.persoenlich)
  const personal: Entry = {
    id: o.persoenlich,
    name: px?.name ?? o.persoenlich,
    beschreibung: o.persoenlich === 'eigene' && o.persoenlichText ? o.persoenlichText : (px?.beschreibung ?? ''),
    quelle: 'Persönlich',
    aus: true,
  }
  const kx = k.faehigkeit ? c.faehigkeiten.get(k.faehigkeit) : undefined
  const classAbility: Entry | null = kx ? { id: kx.id, name: kx.name, beschreibung: kx.beschreibung, quelle: `Klasse ${k.name}`, aus: true } : null
  const learned: Entry[] = o.gelernt.faehigkeiten.map((id) => {
    const x = c.faehigkeiten.get(id)
    return { id, name: x?.name ?? id, beschreibung: x?.beschreibung ?? '', quelle: abilitySource(c, id, o.wahl), aus: o.slots.faehigkeiten.includes(id) }
  })
  const arts: Entry[] = o.gelernt.kuenste.map((id) => {
    const x = c.kampfkuenste.get(id)
    const source = !x
      ? ''
      : o.wahl.verliehen?.kuenste.includes(id)
        ? 'verliehen'
        : x.klasse
          ? `Klasse ${c.klassen.get(x.klasse)?.name ?? x.klasse}`
          : `${WEAPON_TYPE_NAME[x.art]} ${x.rang}`
    return { id, name: x?.name ?? id, beschreibung: artInfo(c, id), quelle: source, aus: o.slots.kuenste.includes(id) }
  })
  const loreIds = [...(o.lore ?? []), ...(o.wahl.verliehen?.faehigkeiten ?? [])].filter((id) => c.faehigkeiten.get(id)?.quelle === 'lore')
  const more: Entry[] = [
    ...[...new Set(loreIds)].map((id) => ({
      id,
      name: c.faehigkeiten.get(id)!.name,
      beschreibung: c.faehigkeiten.get(id)!.beschreibung,
      quelle: 'Lore',
      aus: true,
    })),
    ...o.inventar.flatMap((gid) => {
      const g = c.gegenstaende.get(gid)
      const x = g?.art === 'talisman' && g.faehigkeit ? c.faehigkeiten.get(g.faehigkeit) : undefined
      return x ? [{ id: x.id, name: x.name, beschreibung: x.beschreibung, quelle: `Talisman: ${g!.name}`, aus: true }] : []
    }),
  ]
  return { persoenlich: personal, klassenFaehigkeit: classAbility, weitere: more, kunstSlots: artSlotsOf(k), gelernt: learned, kuenste: arts }
}

/** Kampfwerte einer Figur der Spieldaten (Spielerfigur oder Erbe). */
function combatStats(c: Content, id: string, weapon: string | undefined, mov: number): Array<[string, number | string]> {
  const u = characterUnit(c, id)
  const w = u.weapon
  return [
    ['Waffe', w ? (c.waffen.get(weapon ?? '')?.name ?? '–') : '–'],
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
  const g = c.gegenstaende.get(id)
  if (g) return { id, name: g.name, info: `${charges?.[id] ?? g.ladungen}/${g.ladungen} Ladungen · ${g.beschreibung}` }
  const x = c.waffen.get(id)
  return {
    id,
    name: x?.name ?? id,
    info: x ? `${WEAPON_TYPE_NAME[x.art]} ${x.rang} · Mt ${x.mt} · Tr ${x.hit} · Kr ${x.krit} · Gw ${x.wt} · Rw ${x.rw.join('–')}` : '',
  }
}

/** Bogen eines Erben (E-115): Werte aus den Daten, Slots aus dem Spielstand. */
export interface HeirSheetData extends AbilitiesData {
  id: string
  name: string
  titel: string
  beschreibung: string
  klasse: string
  stufe: number
  tierform: string | null
  werte: Array<{ k: (typeof STAT_KEYS)[number]; gezeigt: number; grenze: number }>
  kampf: Array<[string, number | string]>
  mental: Array<[string, number]>
  raenge: Array<{ art: (typeof WEAPON_TYPES)[number]; rang: string; freischaltung: string | null }>
  inventar: Array<{ id: string; name: string; info: string }>
}

export function heirSheetData(c: Content, id: string, choice: SlotChoice = {}): HeirSheetData {
  const f = c.figuren.get(id)!
  const k = c.klassen.get(f.pfad.at(-1)!)!
  const p = characterPersonalStats(c, id)
  const stats = STAT_KEYS.map((s) => ({ k: s, gezeigt: Math.min(p[s] + (k.modifikatoren[s] ?? 0), classCap(k, s)), grenze: classCap(k, s) }))
  const m = characterMental(c, id)
  const learned = heirLearned(c, f, choice)
  const ranks = WEAPON_TYPES.flatMap((kind) => {
    const rankValue = f.raenge[kind]
    return rankValue && rankValue !== 'E' ? [{ art: kind, rang: rankValue, freischaltung: unlocking(c, { klasse: k.id }, kind, rankValue) }] : []
  })
  return {
    id,
    name: f.name,
    titel: f.titel,
    beschreibung: f.beschreibung,
    klasse: k.name,
    stufe: f.stufe,
    tierform: f.tierform ?? null,
    werte: stats,
    kampf: combatStats(
      c,
      id,
      f.inventar.find((x) => c.waffen.has(x)),
      k.mov,
    ),
    mental: [
      ['Wissen', m.wissen],
      ['Weisheit', m.weisheit],
      ['Wille', m.wille],
      ['Wunsch', m.wunsch],
    ],
    raenge: ranks,
    inventar: f.inventar.map((x) => inventoryRow(c, x)),
    ...abilitiesData(c, {
      persoenlich: f.persoenlich,
      klasse: k.id,
      gelernt: learned,
      slots: heirEquipped(c, f, choice, learned),
      wahl: choice,
      lore: f.zusatzFaehigkeiten,
      inventar: f.inventar,
    }),
  }
}

export function sheetData(c: Content, f: CharacterState): SheetData {
  const k = c.klassen.get(f.klasse)!
  const growthRates = growthOf(c, f)
  const stats = STAT_KEYS.map((s) => ({
    k: s,
    persoenlich: f.werte[s],
    mod: k.modifikatoren[s] ?? 0,
    gezeigt: Math.min(f.werte[s] + (k.modifikatoren[s] ?? 0), classCap(k, s)),
    grenze: classCap(k, s),
    wachstum: growthRates[s],
  }))
  const combat = combatStats(c, f.id, f.inventar[0], k.mov)
  const m = characterMental(c, f.id)
  const mental: Array<[string, number]> = [
    ['Wissen', m.wissen],
    ['Weisheit', m.weisheit],
    ['Wille', m.wille],
    ['Wunsch', m.wunsch],
  ]
  const thresholds = Object.values(RANK_EXP)
  const ranks = WEAPON_TYPES.map((kind) => {
    const ep = f.rangEp[kind] ?? 0
    const rankValue = rankOf(ep)
    return {
      art: kind,
      rang: rankValue,
      ep,
      naechste: thresholds.find((x) => x > ep) ?? null,
      talent: f.erschaffung.talente.includes(kind),
      freischaltung: unlocking(c, f, kind, rankValue),
    }
  })
  const movementRanks = MOVEMENT_RANK_TYPES.map((kind) => {
    const ep = f.rangEp[kind] ?? 0
    return { art: kind, rang: rankOf(ep), ep, naechste: thresholds.find((x) => x > ep) ?? null }
  })
  const g = characterLearned(c, f)
  const {
    persoenlich: personal,
    klassenFaehigkeit: classAbility,
    weitere: more,
    kunstSlots: artSlots,
    gelernt: learned,
    kuenste: arts,
  } = abilitiesData(c, {
    persoenlich: f.erschaffung.persoenlich ?? 'eigene',
    ...(f.erschaffung.persoenlichText ? { persoenlichText: f.erschaffung.persoenlichText } : {}),
    klasse: f.klasse,
    gelernt: g,
    slots: equippedOf(c, f, g),
    wahl: f,
    inventar: f.inventar,
  })
  const abilities = [personal, ...(classAbility ? [classAbility] : []), ...more, ...learned.filter((x) => x.aus)].map((x) => ({
    name: x === classAbility ? `${x.name} (Klasse)` : x.name,
    beschreibung: x.beschreibung,
  }))
  const inventory = f.inventar.map((id) => inventoryRow(c, id, f.ladungen))
  return {
    name: f.erschaffung.name,
    klasse: k.name,
    stufe: f.stufe,
    ep: f.ep,
    hintergrund: BACKGROUNDS.find((h) => h.id === f.erschaffung.hintergrund)?.name ?? '',
    herkunft: ORIGINS.find((h) => h.id === f.erschaffung.herkunft)?.name ?? '',
    werte: stats,
    kampf: combat,
    mental,
    fertigkeiten: skillsOf(f.erschaffung).map((id) => SKILLS.find((x) => x.id === id)?.name ?? id),
    raenge: ranks,
    bewegungsraenge: movementRanks,
    faehigkeiten: abilities,
    persoenlich: personal,
    klassenFaehigkeit: classAbility,
    weitere: more,
    kunstSlots: artSlots,
    gelernt: learned,
    kuenste: arts,
    inventar: inventory,
  }
}

/** Bogen als Markdown (für den Vault). */
export function sheetMarkdown(c: Content, f: CharacterState): string {
  const d = sheetData(c, f)
  const z: string[] = []
  z.push(`# ${d.name}`, '', `${d.klasse} · Stufe ${d.stufe} · ${d.ep} EP · ${d.hintergrund} · ${d.herkunft}`, '')
  if (f.erschaffung.beschreibung) z.push(f.erschaffung.beschreibung, '')
  z.push('## Werte', '', `| | ${d.werte.map((w) => STAT_LABEL[w.k]).join(' | ')} |`, `|---|${d.werte.map(() => '---').join('|')}|`)
  z.push(`| Wert | ${d.werte.map((w) => w.gezeigt).join(' | ')} |`)
  z.push(`| Grenze | ${d.werte.map((w) => w.grenze).join(' | ')} |`)
  z.push(`| Wachstum | ${d.werte.map((w) => `${w.wachstum} %`).join(' | ')} |`, '')
  z.push('## Kampf', '', ...d.kampf.map(([k, v]) => `- **${k}:** ${v}`), '')
  z.push('## Mentale Werte', '', d.mental.map(([k, v]) => `${k} ${v}`).join(' · '), '')
  z.push('## Fertigkeiten', '', d.fertigkeiten.join(', ') || '–', '')
  z.push(
    '## Ränge',
    '',
    d.raenge
      .filter((r) => r.ep > 0 || r.talent)
      .map((r) => `${WEAPON_TYPE_NAME[r.art]} ${r.rang} (${r.ep} Rang-EP${r.talent ? ', Talent' : ''})`)
      .join(' · ') || '–',
    '',
  )
  z.push('## Fähigkeiten', '', ...d.faehigkeiten.map((x) => `- **${x.name}:** ${x.beschreibung}`), '')
  const reserve = d.gelernt.filter((x) => !x.aus)
  if (reserve.length) z.push('Gelernt, nicht ausgerüstet: ' + reserve.map((x) => x.name).join(', '), '')
  const arts = d.kuenste.filter((x) => x.aus)
  z.push('## Kampftechniken', '', ...(arts.length ? arts.map((x) => `- **${x.name}** (${x.quelle}): ${x.beschreibung}`) : ['–']), '')
  z.push('## Inventar', '', ...d.inventar.map((x, i) => `- ${x.name}${i === 0 ? ' (ausgerüstet)' : ''} – ${x.info}`), '')
  z.push(`*Export aus dem Faden-System, ${new Date().toLocaleDateString('de-DE')}.*`, '')
  return z.join('\n')
}

/** Erwartete persönliche Werte nach `stufen` Aufstiegen (grob: ohne Obergrenzen und Klassenwechsel). */
export function expected(start: Stats, growthRates: Stats, levels: number): Stats {
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = start[s] + Math.floor((Math.max(0, growthRates[s]) * levels) / 100)
  return out
}

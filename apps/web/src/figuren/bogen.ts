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
  FERTIGKEITEN,
  figurEinheit,
  figurMental,
  figurPersonalStats,
  HINTERGRUENDE,
  HERKUENFTE,
  kunstSlotsVon,
  RANG_EP,
  type Content,
} from '@faden/content'
import {
  ausgeruestetVon,
  erbeAusgeruestet,
  erbeGelernt,
  fertigkeitenVon,
  figurGelernt,
  rangVon,
  wachstumVon,
  type FigurState,
  type Slots,
  type SlotWahl,
} from '@faden/game'

export const WERT_NAME: Record<(typeof STAT_KEYS)[number], string> = {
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
export const WAFFENART_NAME: Record<(typeof WEAPON_TYPES)[number], string> = {
  schwert: 'Schwert',
  lanze: 'Lanze',
  axt: 'Axt',
  bogen: 'Bogen',
  faust: 'Faust',
  wunschmagie: 'Wunschmagie',
  willensmagie: 'Willensmagie',
  stab: 'Stab',
}
export const BEWEGUNGSART_NAME: Record<MovementRankType, string> = {
  infanterie: 'Infanterie',
  gepanzert: 'Schwere Rüstung',
  beritten: 'Reiten',
  flieger: 'Fliegen',
}

export interface BogenDaten {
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
  persoenlich: Eintrag
  klassenFaehigkeit: Eintrag | null
  /** Lore und Talismane: gelten immer, ohne Slot (E-118). */
  weitere: Eintrag[]
  /** Kampftechnik-Slots der Klasse (3 + Klassenbonus, E-117). */
  kunstSlots: number
  /** Alles Gelernte mit Slot-Status (E-111). */
  gelernt: Eintrag[]
  kuenste: Eintrag[]
  inventar: Array<{ id: string; name: string; info: string }>
}

/** Eine Fähigkeit oder Kampfkunst auf dem Bogen. */
export interface Eintrag {
  id: string
  name: string
  beschreibung: string
  /** Herkunft, z. B. „Meisterung“, „Schwert C“, „Klasse Reiter“, „verliehen“. */
  quelle: string
  aus: boolean
}

/** Woher eine gelernte Fähigkeit kommt. */
export function faehigkeitQuelle(c: Content, id: string, f?: SlotWahl): string {
  const x = c.faehigkeiten.get(id)
  if (!x) return ''
  if (f?.verliehen?.faehigkeiten.includes(id)) return 'verliehen'
  if (x.waffenrang) return `${WAFFENART_NAME[x.waffenrang.art]} ${x.waffenrang.rang}`
  return { klasse: 'Klasse', meisterung: 'Meisterung', waffenrang: 'Waffenrang', persoenlich: 'Persönlich', lore: 'Lore', gegner: 'verliehen' }[x.quelle]
}

/** Werte-Zeile einer Kampfkunst. */
export function kunstInfo(c: Content, id: string): string {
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
function freischaltung(c: Content, f: { klasse: string }, art: (typeof WEAPON_TYPES)[number], rang: string): string | null {
  const naechster = RANKS[RANKS.indexOf(rang as (typeof RANKS)[number]) + 1]
  if (!naechster) return null
  const neu = [
    ...[...c.faehigkeiten.values()].filter((x) => x.waffenrang?.art === art && x.waffenrang.rang === naechster).map((x) => x.name),
    ...[...c.kampfkuenste.values()]
      .filter((k) => k.art === art && k.rang === naechster && (!k.klasse || k.klasse === f.klasse))
      .map((k) => `Technik ${k.name}`),
  ]
  return neu.length ? `Bei ${naechster}: ${neu.join(', ')}` : null
}

/** Der Fähigkeiten-Teil des Bogens (E-111): persönlich, Klasse, Gelerntes mit Slot-Status. */
export type FaehigkeitenDaten = Pick<BogenDaten, 'persoenlich' | 'klassenFaehigkeit' | 'weitere' | 'kunstSlots' | 'gelernt' | 'kuenste'>

function faehigkeitenDaten(
  c: Content,
  o: {
    persoenlich: string
    persoenlichText?: string
    klasse: string
    gelernt: Slots
    slots: Slots
    wahl: SlotWahl
    lore?: readonly string[]
    inventar: readonly string[]
  },
): FaehigkeitenDaten {
  const k = c.klassen.get(o.klasse)!
  const px = c.faehigkeiten.get(o.persoenlich)
  const persoenlich: Eintrag = {
    id: o.persoenlich,
    name: px?.name ?? o.persoenlich,
    beschreibung: o.persoenlich === 'eigene' && o.persoenlichText ? o.persoenlichText : (px?.beschreibung ?? ''),
    quelle: 'Persönlich',
    aus: true,
  }
  const kx = k.faehigkeit ? c.faehigkeiten.get(k.faehigkeit) : undefined
  const klassenFaehigkeit: Eintrag | null = kx ? { id: kx.id, name: kx.name, beschreibung: kx.beschreibung, quelle: `Klasse ${k.name}`, aus: true } : null
  const gelernt: Eintrag[] = o.gelernt.faehigkeiten.map((id) => {
    const x = c.faehigkeiten.get(id)
    return { id, name: x?.name ?? id, beschreibung: x?.beschreibung ?? '', quelle: faehigkeitQuelle(c, id, o.wahl), aus: o.slots.faehigkeiten.includes(id) }
  })
  const kuenste: Eintrag[] = o.gelernt.kuenste.map((id) => {
    const x = c.kampfkuenste.get(id)
    const quelle = !x
      ? ''
      : o.wahl.verliehen?.kuenste.includes(id)
        ? 'verliehen'
        : x.klasse
          ? `Klasse ${c.klassen.get(x.klasse)?.name ?? x.klasse}`
          : `${WAFFENART_NAME[x.art]} ${x.rang}`
    return { id, name: x?.name ?? id, beschreibung: kunstInfo(c, id), quelle, aus: o.slots.kuenste.includes(id) }
  })
  const loreIds = [...(o.lore ?? []), ...(o.wahl.verliehen?.faehigkeiten ?? [])].filter((id) => c.faehigkeiten.get(id)?.quelle === 'lore')
  const weitere: Eintrag[] = [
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
  return { persoenlich, klassenFaehigkeit, weitere, kunstSlots: kunstSlotsVon(k), gelernt, kuenste }
}

/** Kampfwerte einer Figur der Spieldaten (Spielerfigur oder Erbe). */
function kampfwerte(c: Content, id: string, waffe: string | undefined, mov: number): Array<[string, number | string]> {
  const u = figurEinheit(c, id)
  const w = u.weapon
  return [
    ['Waffe', w ? (c.waffen.get(waffe ?? '')?.name ?? '–') : '–'],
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

function inventarZeile(c: Content, id: string, ladungen?: Record<string, number>): { id: string; name: string; info: string } {
  const g = c.gegenstaende.get(id)
  if (g) return { id, name: g.name, info: `${ladungen?.[id] ?? g.ladungen}/${g.ladungen} Ladungen · ${g.beschreibung}` }
  const x = c.waffen.get(id)
  return {
    id,
    name: x?.name ?? id,
    info: x ? `${WAFFENART_NAME[x.art]} ${x.rang} · Mt ${x.mt} · Tr ${x.hit} · Kr ${x.krit} · Gw ${x.wt} · Rw ${x.rw.join('–')}` : '',
  }
}

/** Bogen eines Erben (E-115): Werte aus den Daten, Slots aus dem Spielstand. */
export interface ErbeBogenDaten extends FaehigkeitenDaten {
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

export function erbeBogenDaten(c: Content, id: string, wahl: SlotWahl = {}): ErbeBogenDaten {
  const f = c.figuren.get(id)!
  const k = c.klassen.get(f.pfad.at(-1)!)!
  const p = figurPersonalStats(c, id)
  const werte = STAT_KEYS.map((s) => ({ k: s, gezeigt: Math.min(p[s] + (k.modifikatoren[s] ?? 0), classCap(k, s)), grenze: classCap(k, s) }))
  const m = figurMental(c, id)
  const gelernt = erbeGelernt(c, f, wahl)
  const raenge = WEAPON_TYPES.flatMap((art) => {
    const rang = f.raenge[art]
    return rang && rang !== 'E' ? [{ art, rang, freischaltung: freischaltung(c, { klasse: k.id }, art, rang) }] : []
  })
  return {
    id,
    name: f.name,
    titel: f.titel,
    beschreibung: f.beschreibung,
    klasse: k.name,
    stufe: f.stufe,
    tierform: f.tierform ?? null,
    werte,
    kampf: kampfwerte(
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
    raenge,
    inventar: f.inventar.map((x) => inventarZeile(c, x)),
    ...faehigkeitenDaten(c, {
      persoenlich: f.persoenlich,
      klasse: k.id,
      gelernt,
      slots: erbeAusgeruestet(c, f, wahl, gelernt),
      wahl,
      lore: f.zusatzFaehigkeiten,
      inventar: f.inventar,
    }),
  }
}

export function bogenDaten(c: Content, f: FigurState): BogenDaten {
  const k = c.klassen.get(f.klasse)!
  const wachstum = wachstumVon(c, f)
  const werte = STAT_KEYS.map((s) => ({
    k: s,
    persoenlich: f.werte[s],
    mod: k.modifikatoren[s] ?? 0,
    gezeigt: Math.min(f.werte[s] + (k.modifikatoren[s] ?? 0), classCap(k, s)),
    grenze: classCap(k, s),
    wachstum: wachstum[s],
  }))
  const kampf = kampfwerte(c, f.id, f.inventar[0], k.mov)
  const m = figurMental(c, f.id)
  const mental: Array<[string, number]> = [
    ['Wissen', m.wissen],
    ['Weisheit', m.weisheit],
    ['Wille', m.wille],
    ['Wunsch', m.wunsch],
  ]
  const schwellen = Object.values(RANG_EP)
  const raenge = WEAPON_TYPES.map((art) => {
    const ep = f.rangEp[art] ?? 0
    const rang = rangVon(ep)
    return {
      art,
      rang,
      ep,
      naechste: schwellen.find((x) => x > ep) ?? null,
      talent: f.erschaffung.talente.includes(art),
      freischaltung: freischaltung(c, f, art, rang),
    }
  })
  const bewegungsraenge = MOVEMENT_RANK_TYPES.map((art) => {
    const ep = f.rangEp[art] ?? 0
    return { art, rang: rangVon(ep), ep, naechste: schwellen.find((x) => x > ep) ?? null }
  })
  const g = figurGelernt(c, f)
  const { persoenlich, klassenFaehigkeit, weitere, kunstSlots, gelernt, kuenste } = faehigkeitenDaten(c, {
    persoenlich: f.erschaffung.persoenlich ?? 'eigene',
    ...(f.erschaffung.persoenlichText ? { persoenlichText: f.erschaffung.persoenlichText } : {}),
    klasse: f.klasse,
    gelernt: g,
    slots: ausgeruestetVon(c, f, g),
    wahl: f,
    inventar: f.inventar,
  })
  const faehigkeiten = [persoenlich, ...(klassenFaehigkeit ? [klassenFaehigkeit] : []), ...weitere, ...gelernt.filter((x) => x.aus)].map((x) => ({
    name: x === klassenFaehigkeit ? `${x.name} (Klasse)` : x.name,
    beschreibung: x.beschreibung,
  }))
  const inventar = f.inventar.map((id) => inventarZeile(c, id, f.ladungen))
  return {
    name: f.erschaffung.name,
    klasse: k.name,
    stufe: f.stufe,
    ep: f.ep,
    hintergrund: HINTERGRUENDE.find((h) => h.id === f.erschaffung.hintergrund)?.name ?? '',
    herkunft: HERKUENFTE.find((h) => h.id === f.erschaffung.herkunft)?.name ?? '',
    werte,
    kampf,
    mental,
    fertigkeiten: fertigkeitenVon(f.erschaffung).map((id) => FERTIGKEITEN.find((x) => x.id === id)?.name ?? id),
    raenge,
    bewegungsraenge,
    faehigkeiten,
    persoenlich,
    klassenFaehigkeit,
    weitere,
    kunstSlots,
    gelernt,
    kuenste,
    inventar,
  }
}

/** Bogen als Markdown (für den Vault). */
export function bogenMarkdown(c: Content, f: FigurState): string {
  const d = bogenDaten(c, f)
  const z: string[] = []
  z.push(`# ${d.name}`, '', `${d.klasse} · Stufe ${d.stufe} · ${d.ep} EP · ${d.hintergrund} · ${d.herkunft}`, '')
  if (f.erschaffung.beschreibung) z.push(f.erschaffung.beschreibung, '')
  z.push('## Werte', '', `| | ${d.werte.map((w) => WERT_NAME[w.k]).join(' | ')} |`, `|---|${d.werte.map(() => '---').join('|')}|`)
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
      .map((r) => `${WAFFENART_NAME[r.art]} ${r.rang} (${r.ep} Rang-EP${r.talent ? ', Talent' : ''})`)
      .join(' · ') || '–',
    '',
  )
  z.push('## Fähigkeiten', '', ...d.faehigkeiten.map((x) => `- **${x.name}:** ${x.beschreibung}`), '')
  const reserve = d.gelernt.filter((x) => !x.aus)
  if (reserve.length) z.push('Gelernt, nicht ausgerüstet: ' + reserve.map((x) => x.name).join(', '), '')
  const kuenste = d.kuenste.filter((x) => x.aus)
  z.push('## Kampftechniken', '', ...(kuenste.length ? kuenste.map((x) => `- **${x.name}** (${x.quelle}): ${x.beschreibung}`) : ['–']), '')
  z.push('## Inventar', '', ...d.inventar.map((x, i) => `- ${x.name}${i === 0 ? ' (ausgerüstet)' : ''} – ${x.info}`), '')
  z.push(`*Export aus dem Faden-System, ${new Date().toLocaleDateString('de-DE')}.*`, '')
  return z.join('\n')
}

/** Erwartete persönliche Werte nach `stufen` Aufstiegen (grob: ohne Obergrenzen und Klassenwechsel). */
export function erwartet(start: Stats, wachstum: Stats, stufen: number): Stats {
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = start[s] + Math.floor((Math.max(0, wachstum[s]) * stufen) / 100)
  return out
}

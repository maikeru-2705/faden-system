/**
 * Aus Daten werden Kampfeinheiten für den Regelkern.
 */
import { floor } from '@faden/shared'
import {
  mentalStats,
  passiveMental,
  passiveStats,
  RANKS,
  STAT_KEYS,
  type CombatArt,
  type CombatUnit,
  type MentalStats,
  type Rank,
  type WeaponType,
  type SkillEffect,
  type Stats,
  type Weapon,
} from '@faden/rules'
import type { Content } from './registry.ts'
import { OBERGRENZE, STUFE_AB, type Effekt, type Figur, type Gegner, type Kampfkunst, type Klasse, type Waffe } from './schemas.ts'

/** Datenformat → Regelkern. Nur die Regel-Variante braucht eine echte Umformung. */
export function toEffect(e: Effekt): SkillEffect {
  if (e.typ !== 'regel') return e
  const b = e.bedingung ? { bedingung: e.bedingung } : {}
  if (e.regel === 'nachsetz_schwelle') return { typ: 'regel', regel: 'nachsetz_schwelle', wert: e.wert ?? 4, ...b }
  if (e.regel === 'effektivitaetsschutz') return { typ: 'regel', regel: 'effektivitaetsschutz', tags: e.tags ?? [], ...b }
  if (e.regel === 'krit_schaden_plus') return { typ: 'regel', regel: 'krit_schaden_plus', wert: e.wert ?? 0, ...b }
  if (e.regel === 'erlittener_schaden_prozent') return { typ: 'regel', regel: 'erlittener_schaden_prozent', wert: e.wert ?? 100, ...b }
  return { typ: 'regel', regel: e.regel, ...b }
}

export const toArt = (k: Kampfkunst): CombatArt => ({
  id: k.id,
  name: k.name,
  weaponType: k.art,
  hb: k.hb,
  mt: k.mt,
  hit: k.hit,
  crit: k.krit,
  rangePlus: k.rwPlus,
  effectiveAgainst: k.effektivGegen,
  mutig: k.mutig,
  keinGegenangriff: k.keinGegenangriff,
  verteidigungHalbieren: k.verteidigungHalbieren,
  heilenSchaden: k.heilenSchaden,
  ...(k.zurueckstossen ? { zurueckstossen: k.zurueckstossen } : {}),
  ...(k.bonus ? { bonus: k.bonus } : {}),
  ...(k.keinNachsetzen ? { keinNachsetzen: true } : {}),
  ...(k.schlaege ? { schlaege: k.schlaege } : {}),
  ...(k.magisch ? { magisch: true } : {}),
  ...(k.minSchaden ? { minSchaden: k.minSchaden } : {}),
  ...(k.proc ? { proc: k.proc } : {}),
})

export const toWeapon = (w: Waffe): Weapon => ({
  id: w.id,
  name: w.name,
  type: w.art,
  mt: w.mt,
  hit: w.hit,
  crit: w.krit,
  wt: w.wt,
  range: w.rw,
  damage: w.schadensart,
  effectiveAgainst: w.effektivGegen,
  superEffectiveAgainst: w.superEffektivGegen,
  ...(w.angriffswert !== undefined ? { attackStat: w.angriffswert } : {}),
  ...(w.mindestschaden !== undefined ? { minDamage: w.mindestschaden } : {}),
  ...(w.nachsetzBonus !== undefined ? { followUpBonus: w.nachsetzBonus } : {}),
})

const get = <T>(map: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = map.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/** Klassenobergrenze eines Werts (Richtwert der Klassenstufe, HP ×2, plus Abweichung der Klasse). */
export function classCap(k: Klasse, stat: (typeof STAT_KEYS)[number]): number {
  const base = OBERGRENZE[k.stufe] * (stat === 'hp' ? 2 : 1)
  return k.obergrenzen[stat] ?? base
}

/** Angezeigte Werte = persönlich + Klassenmodifikator, begrenzt auf die Klassenobergrenze (02 §1, §5). */
export function displayedStats(personal: Stats, k: Klasse): Stats {
  const out = { ...personal }
  for (const s of STAT_KEYS) out[s] = Math.min(personal[s] + (k.modifikatoren[s] ?? 0), classCap(k, s))
  return out
}

/** Bewegungs-Tags einer Klasse (für Effektivität). */
export const movementTags = (k: Klasse): string[] => [k.bewegungsart, ...k.tags]

export interface UnitOptions {
  terrain?: CombatUnit['terrain']
  waffe?: string
  /** Fähigkeiten, die in diesem Kampf nicht gelten (z. B. „ich_vergebe_dir“, wenn man mit dem Herold spricht). */
  ohneFaehigkeiten?: readonly string[]
  /** Inventar im Spiel (für Talismane); ohne Angabe das der Figur. */
  inventar?: readonly string[]
}

/** Effekte zu Fähigkeits-IDs (unbekannte IDs werfen). */
export function effectsFor(c: Content, ids: readonly string[]): SkillEffect[] {
  return ids.flatMap((id) => get(c.faehigkeiten, id, 'Fähigkeit').effekte.map(toEffect))
}

export function unitFromClass(
  c: Content,
  name: string,
  klasseId: string,
  personal: Stats,
  waffeId: string | null,
  opts: { extraTags?: string[]; terrain?: CombatUnit['terrain']; faehigkeiten?: readonly string[] } = {},
): CombatUnit {
  const k = get(c.klassen, klasseId, 'Klasse')
  const ids = [...(k.faehigkeit ? [k.faehigkeit] : []), ...(opts.faehigkeiten ?? [])]
  const effects = effectsFor(c, [...new Set(ids)])
  const stats = displayedStats(personal, k)
  for (const [s, v] of Object.entries(passiveStats(effects)) as [keyof Stats, number][]) stats[s] += v
  return {
    name,
    stats,
    maxHp: stats.hp,
    effects,
    bldBonus: k.bldBonus,
    weapon: waffeId ? toWeapon(get(c.waffen, waffeId, 'Waffe')) : null,
    movement: k.bewegungsart,
    tags: [...movementTags(k), ...(opts.extraTags ?? [])],
    ...(opts.terrain ? { terrain: opts.terrain } : {}),
  }
}

/** Gegnervorlage auf Stufe L: Basis + ⌊(L − 1) × Wachstum / 100⌋, Klasse und Waffe aus der Linie. */
export function enemyUnit(c: Content, gegnerId: string, level: number, opts: UnitOptions = {}): CombatUnit {
  const g: Gegner = get(c.gegner, gegnerId, 'Gegner')
  const step = [...g.linie].reverse().find((s) => s.abStufe <= level) ?? g.linie[0]!
  const personal = { ...g.basis }
  for (const s of STAT_KEYS) personal[s] = g.basis[s] + floor(((level - 1) * g.wachstum[s]) / 100)
  return unitFromClass(c, `${g.name} Lv ${level}`, step.klasse, personal, opts.waffe ?? step.waffe, {
    extraTags: g.tags,
    faehigkeiten: g.faehigkeiten.filter((f) => !opts.ohneFaehigkeiten?.includes(f)),
    ...(opts.terrain ? { terrain: opts.terrain } : {}),
  })
}

// ── Figuren ──────────────────────────────────────────────────────────────────

/** Aktive Klasse einer Figur auf einer Stufe: die letzte Klasse des Pfads, deren Mindeststufe erreicht ist. */
function classAtLevel(c: Content, pfad: readonly string[], level: number): Klasse {
  const id = [...pfad].reverse().find((kid) => STUFE_AB[get(c.klassen, kid, 'Klasse').stufe] <= level) ?? pfad[0]!
  return get(c.klassen, id, 'Klasse')
}

/**
 * Persönliche Werte einer Figur auf ihrer Stufe (Erwartungswert, ohne Würfel):
 * Basis + Σ (persönliches Wachstum + Wachstum der jeweils aktiven Klasse) über alle Aufstiege.
 * Für vorgefertigte Figuren (Erben, NSCs); Spielerfiguren würfeln ihre Aufstiege.
 */
export function figurPersonalStats(c: Content, figurId: string): Stats {
  const f = get(c.figuren, figurId, 'Figur')
  if (f.werte) return { ...f.werte }
  const sum = Object.fromEntries(STAT_KEYS.map((s) => [s, 0])) as Stats
  for (let lv = 2; lv <= f.stufe; lv++) {
    const k = classAtLevel(c, f.pfad, lv - 1)
    for (const s of STAT_KEYS) sum[s] += Math.max(0, f.wachstum[s] + (k.wachstum[s] ?? 0))
  }
  const out = { ...f.basis }
  for (const s of STAT_KEYS) out[s] = Math.min(f.basis[s] + floor(sum[s] / 100), classCap(classAtLevel(c, f.pfad, f.stufe), s))
  return out
}

type Daten = Pick<Content, 'klassen' | 'faehigkeiten' | 'kampfkuenste'>
/** Lore-Fähigkeiten gelten immer und belegen keinen Slot (E-118). */
const istLore = (c: Pick<Content, 'faehigkeiten'>, id: string) => c.faehigkeiten.get(id)?.quelle === 'lore'
type FigurTeil = Pick<Figur, 'pfad' | 'raenge' | 'zusatzFaehigkeiten'> & Partial<Pick<Figur, 'persoenlich' | 'stufe'>>
const rangErreicht = (f: Pick<Figur, 'raenge'>, art: WeaponType, rang: Rank) => {
  const r = f.raenge[art]
  return r !== undefined && RANKS.indexOf(r) >= RANKS.indexOf(rang)
}

/**
 * Gelernte Fähigkeiten einer Figur (E-111), ohne persönliche und Klassenfähigkeit:
 * Meisterungen der früheren Klassen, Waffenrang-Fähigkeiten (höchster Rang zuerst), Zusatz.
 */
export function gelernteFaehigkeiten(c: Daten, f: FigurTeil): string[] {
  const meisterungen = f.pfad.slice(0, -1).flatMap((kid) => c.klassen.get(kid)?.meisterung ?? [])
  const rang = [...c.faehigkeiten.values()]
    .filter((s) => s.waffenrang && rangErreicht(f, s.waffenrang.art, s.waffenrang.rang))
    .sort((a, b) => RANKS.indexOf(b.waffenrang!.rang) - RANKS.indexOf(a.waffenrang!.rang))
    .map((s) => s.id)
  return [...new Set([...stufenFaehigkeiten(c, f), ...f.zusatzFaehigkeiten.filter((id) => !istLore(c, id)), ...meisterungen, ...rang])]
}

/** Stufenfähigkeiten der persönlichen Linie (E-123): je Linie die höchste erreichte; neueste zuerst. */
export function stufenFaehigkeiten(c: Daten, f: Partial<Pick<Figur, 'persoenlich' | 'stufe'>>): string[] {
  if (!f.persoenlich || f.stufe === undefined) return []
  const linie = [...c.faehigkeiten.values()].filter((s) => s.stufe?.von === f.persoenlich).sort((a, b) => b.stufe!.ab - a.stufe!.ab)
  const erreicht = linie.find((s) => f.stufe! >= s.stufe!.ab)
  return erreicht ? [erreicht.id] : []
}

/** Die ganze persönliche Linie: Grundfähigkeit und Stufenfähigkeiten aufsteigend (für Bogen und Erschaffung). */
export function persoenlicheLinie(c: Daten, persoenlich: string): Array<{ id: string; ab: number | null }> {
  const stufen = [...c.faehigkeiten.values()].filter((s) => s.stufe?.von === persoenlich).sort((a, b) => a.stufe!.ab - b.stufe!.ab)
  return [{ id: persoenlich, ab: null }, ...stufen.map((s) => ({ id: s.id, ab: s.stufe!.ab }))]
}

/**
 * Gelernte Kampftechniken (E-111, E-117): nach Waffenrang (höchster zuerst), Klassentechniken nur in ihrer Klasse,
 * dazu die Techniken gemeisterter Klassen (`meisterKunst`; ohne Angabe: die früheren Klassen des Pfads).
 */
export function gelernteKuenste(c: Daten, f: Pick<Figur, 'pfad' | 'raenge'>, gemeistert: readonly string[] = f.pfad.slice(0, -1)): string[] {
  const aktiv = f.pfad.at(-1)
  const rang = [...c.kampfkuenste.values()]
    .filter((k) => !k.nurMeisterung && rangErreicht(f, k.art, k.rang) && (!k.klasse || k.klasse === aktiv))
    .sort((a, b) => RANKS.indexOf(b.rang) - RANKS.indexOf(a.rang))
    .map((k) => k.id)
  const meister = gemeistert.flatMap((kid) => c.klassen.get(kid)?.meisterKunst ?? []).filter((id) => c.kampfkuenste.has(id))
  return [...new Set([...meister, ...rang])]
}

/** Wirksame Fähigkeiten einer Figur: persönlich, Klassenfähigkeit und die ausgerüsteten (ohne Angabe: alle gelernten). */
export function figurFaehigkeiten(c: Content, figurId: string, inventar?: readonly string[]): string[] {
  const f = get(c.figuren, figurId, 'Figur')
  const klasse = get(c.klassen, f.pfad.at(-1)!, 'Klasse').faehigkeit
  const lore = f.zusatzFaehigkeiten.filter((id) => istLore(c, id))
  return [
    ...new Set([
      f.persoenlich,
      ...(klasse ? [klasse] : []),
      ...lore,
      ...talismanFaehigkeiten(c, inventar ?? f.inventar),
      ...(f.ausgeruestet ?? gelernteFaehigkeiten(c, f)),
    ]),
  ]
}

/** Fähigkeiten der Talismane im Inventar (Brams Laterne): gelten, solange man sie trägt. */
export function talismanFaehigkeiten(c: Pick<Content, 'gegenstaende'>, inventar: readonly string[]): string[] {
  return inventar.flatMap((id) => {
    const g = c.gegenstaende.get(id)
    return g?.art === 'talisman' && g.faehigkeit ? [g.faehigkeit] : []
  })
}

/**
 * Gelernte Zauber einer Figur (E-121): alle Zauber, deren Rang die Figur erreicht hat – in Waffenarten ihrer Klasse
 * oder mit Rang über E. Angriffsmagie zuerst, je Art nach Rang.
 */
export function zauberVon(c: Pick<Content, 'waffen' | 'klassen'>, f: Pick<Figur, 'raenge' | 'pfad'>): string[] {
  const k = c.klassen.get(f.pfad.at(-1) ?? '')
  const arten = new Set<WeaponType>([...(k?.waffen.haupt ?? []), ...(k?.waffen.neben ?? [])])
  return [...c.waffen.values()]
    .filter((w) => w.zauber && !w.natuerlich && rangErreicht(f, w.art, w.rang) && (arten.has(w.art) || (f.raenge[w.art] ?? 'E') !== 'E'))
    .sort((a, b) => Number(a.art === 'stab') - Number(b.art === 'stab') || a.art.localeCompare(b.art) || RANKS.indexOf(a.rang) - RANKS.indexOf(b.rang))
    .map((w) => w.id)
}

/** Alle Waffen einer Figur: Inventar und gelernte Zauber (ohne Doppelte). */
export function figurWaffen(
  c: Pick<Content, 'waffen' | 'klassen'>,
  f: Pick<Figur, 'raenge' | 'pfad' | 'inventar'>,
  inventar: readonly string[] = f.inventar,
): string[] {
  return [...new Set([...inventar.filter((id) => c.waffen.has(id)), ...zauberVon(c, f)])]
}

/** Standardwaffe: erste Angriffswaffe im Inventar, sonst der stärkste Angriffszauber, sonst irgendeine Waffe. */
export function standardWaffe(
  c: Pick<Content, 'waffen' | 'klassen'>,
  f: Pick<Figur, 'raenge' | 'pfad' | 'inventar' | 'waffe'>,
  inventar: readonly string[] = f.inventar,
): string | null {
  const alle = figurWaffen(c, f, inventar)
  if (f.waffe && alle.includes(f.waffe)) return f.waffe
  const angriff = alle.filter((id) => c.waffen.get(id)?.art !== 'stab')
  return angriff.find((id) => inventar.includes(id)) ?? angriff.at(-1) ?? alle[0] ?? null
}

/** Kampfeinheit einer Figur; ohne Angabe ist die Standardwaffe ausgerüstet (erste Waffe im Inventar, sonst ein Zauber). */
export function figurEinheit(c: Content, figurId: string, opts: UnitOptions = {}): CombatUnit {
  const f = get(c.figuren, figurId, 'Figur')
  const waffe = opts.waffe ?? standardWaffe(c, f, opts.inventar ?? f.inventar)
  return unitFromClass(c, f.name, f.pfad.at(-1)!, figurPersonalStats(c, figurId), waffe, {
    faehigkeiten: figurFaehigkeiten(c, figurId, opts.inventar).filter((f) => !opts.ohneFaehigkeiten?.includes(f)),
    ...(opts.terrain ? { terrain: opts.terrain } : {}),
  })
}

/** Mentale Werte einer Figur (01 §1.3) inkl. Klassen-Mentalbonus und `mental`-Effekten der Fähigkeiten. */
export function figurMental(c: Content, figurId: string): MentalStats {
  const f = get(c.figuren, figurId, 'Figur')
  const k = get(c.klassen, f.pfad.at(-1)!, 'Klasse')
  const u = figurEinheit(c, figurId)
  const bonus = { wissen: 0, weisheit: 0, wille: 0, wunsch: 0, ...k.mentalbonus }
  const m = mentalStats(f.anlagen, bonus, u.stats)
  for (const [key, v] of Object.entries(passiveMental(u.effects ?? [])) as [keyof MentalStats, number][]) m[key] += v
  return m
}

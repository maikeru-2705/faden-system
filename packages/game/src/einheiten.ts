/**
 * Brücke zwischen Spielzustand und Regelkern: Kampfeinheiten, Bewegung, Reichweiten.
 */
import {
  attackCells,
  manhattan,
  reachableCells,
  type CombatBonus,
  type CombatUnit,
  type SkillEffect,
  type Weapon,
} from '@faden/rules'
import {
  enemyUnit,
  figurEinheit,
  movementGrid,
  terrainAt,
  toWeapon,
  type Content,
} from '@faden/content'
import { belegung, istVorhersehbar, type EinheitState, type Spielstand } from './state.ts'

const get = <T>(m: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = m.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/** Waffen, die die Einheit führen kann (Inventar der Figur bzw. Waffen der Gegnerlinie). */
export function waffenVon(c: Content, e: EinheitState): string[] {
  if (e.quelle.kind === 'figur') return (e.inventar ?? get(c.figuren, e.quelle.id, 'Figur').inventar).filter((id) => c.waffen.has(id))
  const g = get(c.gegner, e.quelle.vorlage, 'Gegner')
  return [...new Set(g.linie.map((l) => l.waffe))]
}

/** Kampfkünste einer Figur (Gegner haben keine). */
export function kuensteVon(c: Content, e: EinheitState): string[] {
  return e.quelle.kind === 'figur' ? [...get(c.figuren, e.quelle.id, 'Figur').kampfkuenste] : []
}

/** Bewegung der Einheit unter Erstarrung (01 §4.1, 04 §1). */
export function movVon(c: Content, e: EinheitState): number {
  const klasse =
    e.quelle.kind === 'figur'
      ? get(c.klassen, get(c.figuren, e.quelle.id, 'Figur').pfad.at(-1)!, 'Klasse')
      : (() => {
          const g = get(c.gegner, e.quelle.vorlage, 'Gegner')
          const step = [...g.linie].reverse().find((l) => l.abStufe <= (e.quelle as { stufe: number }).stufe) ?? g.linie[0]!
          return get(c.klassen, step.klasse, 'Klasse')
        })()
  if (e.amBoden || e.erstarrung >= 4) return 0
  const mov = klasse.mov
  return e.erstarrung >= 2 ? Math.floor(mov / 2) : mov
}

/** Waffe mit Haltbarkeit 0: Mt und Hit halbiert (E-13). */
function abgenutzt(w: Weapon, rest: number | undefined, hbMax: number): Weapon {
  if (hbMax > 0 && rest !== undefined && rest <= 0) return { ...w, mt: Math.floor(w.mt / 2), hit: Math.floor(w.hit / 2) }
  return w
}

/** Grund-Einheit (Daten, ohne Spielzustand) – zwischengespeichert, weil Auren sie für jeden Nachbarn brauchen. */
const grundCache = new WeakMap<Content, Map<string, CombatUnit>>()
function grundEinheit(c: Content, e: EinheitState): CombatUnit {
  let m = grundCache.get(c)
  if (!m) grundCache.set(c, (m = new Map()))
  const key = e.quelle.kind === 'figur' ? `f:${e.quelle.id}` : `g:${e.quelle.vorlage}:${e.quelle.stufe}`
  let u = m.get(key)
  if (!u) m.set(key, (u = e.quelle.kind === 'figur' ? figurEinheit(c, e.quelle.id) : enemyUnit(c, e.quelle.vorlage, e.quelle.stufe)))
  return u
}

/**
 * Auren anderer Einheiten auf dieser Einheit (E-83): Verbündete bzw. Gegner im Radius, nie auf sich selbst,
 * nicht von Einheiten am Boden; mit `zielTags` nur auf Einheiten mit einem dieser Tags.
 */
export function aurenBonus(c: Content, stand: Spielstand, id: string, tags: readonly string[]): Partial<CombatBonus> {
  const e = stand.einheiten[id]!
  const out: Partial<CombatBonus> = {}
  for (const q of Object.values(stand.einheiten)) {
    if (q.id === id || !q.aktiv || q.amBoden) continue
    const d = manhattan(q, e)
    for (const fx of grundEinheit(c, q).effects ?? []) {
      if (fx.typ !== 'aura' || d > fx.radius) continue
      const passt = fx.ziel === 'verbuendete' ? q.seite === e.seite : q.seite !== e.seite
      if (!passt) continue
      if (fx.zielTags && !fx.zielTags.some((t) => tags.includes(t))) continue
      for (const [k, v] of Object.entries(fx.bonus) as [keyof CombatBonus, number][]) out[k] = (out[k] ?? 0) + v
    }
  }
  return out
}

/**
 * Kampfeinheit für den Regelkern aus dem Spielzustand:
 * Werte aus den Daten, dazu aktuelle HP, Gelände unter der Einheit, Erstarrung, „vorhersehbar“, Bewegung.
 */
export function kampfEinheit(c: Content, stand: Spielstand, id: string, waffeId?: string): CombatUnit {
  const e = stand.einheiten[id]
  if (!e) throw new Error(`Einheit ${id} nicht gefunden`)
  const karte = stand.karte ? get(c.karten, stand.karte, 'Karte') : null
  const g = karte ? terrainAt(c, karte, e.x, e.y) : undefined
  const terrain = g ? { avoid: g.bonus.ausweichen, def: g.bonus.def, res: g.bonus.res } : undefined
  const waffe = waffeId ?? e.waffe
  const opts = { waffe, ...(terrain ? { terrain } : {}) }
  const u = e.quelle.kind === 'figur' ? figurEinheit(c, e.quelle.id, opts) : enemyUnit(c, e.quelle.vorlage, e.quelle.stufe, opts)
  const w = c.waffen.get(waffe)
  const weapon = u.weapon && w ? abgenutzt(u.weapon, e.haltbarkeit[waffe], w.hb) : u.weapon
  const tags = e.erstarrung >= 1 ? [...u.tags, 'erstarrt'] : u.tags
  const bonus: Partial<CombatBonus> = { ...u.bonus, hit: (u.bonus?.hit ?? 0) + (e.erstarrung >= 1 ? -10 : 0) }
  for (const [k, v] of Object.entries(aurenBonus(c, stand, id, tags)) as [keyof CombatBonus, number][]) bonus[k] = (bonus[k] ?? 0) + v
  // Wer jemanden trägt, hat halbe Spd und Dex (01 §3.2)
  const traegt = e.traegt ? { spd: Math.floor(u.stats.spd / 2), dex: Math.floor(u.stats.dex / 2) } : {}
  return {
    ...u,
    name: e.name,
    weapon,
    maxHp: e.maxHp,
    stats: { ...u.stats, hp: e.hp, ...traegt },
    moved: e.bewegt,
    predictable: istVorhersehbar(e),
    tags,
    bonus,
  }
}

/** Regel-Effekt: Ziel kann nicht kontern (für Verteidiger mit Erstarrung 3+, 04 §1). */
export const KEIN_GEGENANGRIFF: SkillEffect = { typ: 'regel', regel: 'kein_gegenangriff_gegner' }

/** Felder, auf denen die Einheit ihren Zug beenden kann, mit Kosten. */
export function bewegungsbereich(c: Content, stand: Spielstand, id: string): Map<string, number> {
  const e = stand.einheiten[id]
  if (!e || !stand.karte || e.hatBewegt || e.hatGehandelt) return new Map(e ? [[`${e.x},${e.y}`, 0]] : [])
  const bes = belegung(stand, id)
  // Geschlossene Türen sperren das Feld für alle
  const tueren = geschlosseneTueren(c, stand)
  const occ = e.seite === 'spieler' ? { enemies: new Set([...bes.gegner, ...tueren]), allies: bes.spieler } : { enemies: new Set([...bes.spieler, ...tueren]), allies: bes.gegner }
  const art = kampfEinheit(c, stand, id).movement
  return reachableCells(movementGrid(c, stand.karte), { x: e.x, y: e.y }, movVon(c, e), art, occ)
}

/** Felder mit geschlossenen, noch nicht geöffneten Türen ("x,y"). */
export function geschlosseneTueren(c: Content, stand: Spielstand): Set<string> {
  const k = stand.karte ? c.karten.get(stand.karte) : undefined
  const out = new Set<string>()
  for (const o of k?.objekte ?? []) if (o.art === 'tuer' && o.geschlossen) out.add(`${o.feld[0]},${o.feld[1]}`)
  for (const f of stand.geoeffnet ?? []) out.delete(f)
  return out
}

/** Reichweite [min, max] einer Waffe inkl. Reichweiten-Fähigkeiten der Einheit. */
export function reichweite(c: Content, stand: Spielstand, id: string, waffeId?: string): [number, number] {
  const u = kampfEinheit(c, stand, id, waffeId)
  if (!u.weapon) return [0, 0]
  let plus = 0
  for (const fx of u.effects ?? []) if (fx.typ === 'reichweite' && fx.waffenart.includes(u.weapon.type)) plus += fx.plus
  return [u.weapon.range[0], u.weapon.range[1] + plus]
}

/** Felder, die die Einheit von ihren erreichbaren Feldern aus mit irgendeiner ihrer Waffen angreifen kann. */
export function angriffsbereich(c: Content, stand: Spielstand, id: string): Set<string> {
  const e = stand.einheiten[id]
  if (!e || !stand.karte) return new Set()
  const karte = get(c.karten, stand.karte, 'Karte')
  const steh = e.hatBewegt ? [`${e.x},${e.y}`] : [...bewegungsbereich(c, stand, id).keys()]
  const out = new Set<string>()
  for (const wid of waffenVon(c, e)) {
    const w = c.waffen.get(wid)
    if (!w || w.art === 'stab') continue
    for (const f of attackCells({ width: karte.zeilen[0]!.length, height: karte.zeilen.length }, steh, reichweite(c, stand, id, wid))) out.add(f)
  }
  return out
}

/** Bedrohungsbereich aller aktiven Gegner einer Seite (ignoriert „schon bewegt“). */
export function bedrohung(c: Content, stand: Spielstand, seite: EinheitState['seite']): Set<string> {
  const out = new Set<string>()
  for (const e of Object.values(stand.einheiten)) {
    if (e.seite !== seite || !e.aktiv || e.amBoden) continue
    const frisch = { ...stand, einheiten: { ...stand.einheiten, [e.id]: { ...e, hatBewegt: false, hatGehandelt: false, bewegt: 0 } } }
    for (const f of angriffsbereich(c, frisch, e.id)) out.add(f)
  }
  return out
}

export const distanz = (a: EinheitState, b: EinheitState) => manhattan(a, b)

export { toWeapon }

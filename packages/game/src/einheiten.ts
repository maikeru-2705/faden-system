/**
 * Brücke zwischen Spielzustand und Regelkern: Kampfeinheiten, Bewegung, Reichweiten.
 */
import { attackCells, manhattan, reachableCells, type CombatBonus, type CombatUnit, type SkillEffect, type Stats, type Weapon } from '@faden/rules'
import { enemyUnit, figurEinheit, movementGrid, talismanFaehigkeiten, terrainAt, figurWaffen, toWeapon, type Content, type Karte } from '@faden/content'
import { belegung, istVorhersehbar, type EinheitState, type Spielstand } from './state.ts'
import { hatZustand } from './zustaende.ts'
import type { Ereignis } from './events.ts'

const get = <T>(m: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = m.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/**
 * Waffen, die die Einheit führen kann: Inventar und gelernte Zauber der Figur (ohne aufgebrauchte Zauber, E-121)
 * bzw. Waffen der Gegnerlinie.
 */
export function waffenVon(c: Content, e: EinheitState): string[] {
  if (e.quelle.kind === 'figur') {
    const f = get(c.figuren, e.quelle.id, 'Figur')
    return figurWaffen(c, f, e.inventar ?? f.inventar).filter((id) => !zauberAufgebraucht(c, e, id))
  }
  const g = get(c.gegner, e.quelle.vorlage, 'Gegner')
  return [...new Set(g.linie.map((l) => l.waffe))]
}

/** Kampftechniken einer Figur (Gegner haben keine). */
export function kuensteVon(c: Content, e: EinheitState): string[] {
  return e.quelle.kind === 'figur' ? [...get(c.figuren, e.quelle.id, 'Figur').kampfkuenste] : []
}

/**
 * Bewegung der Einheit (01 §4.1): Klasse + Mov-Fähigkeiten + Mov-Auren, dann Zustände:
 * Erstarrung 2+ und beschwert halbieren, festgesetzt/handlungsunfähig/Erstarrung 4 → 0, Tiergestalt +1 (04 §1, E-99, E-119).
 */
export function movVon(c: Content, e: EinheitState, stand?: Spielstand): number {
  const klasse =
    e.quelle.kind === 'figur'
      ? get(c.klassen, get(c.figuren, e.quelle.id, 'Figur').pfad.at(-1)!, 'Klasse')
      : (() => {
          const g = get(c.gegner, e.quelle.vorlage, 'Gegner')
          const step = [...g.linie].reverse().find((l) => l.abStufe <= (e.quelle as { stufe: number }).stufe) ?? g.linie[0]!
          return get(c.klassen, step.klasse, 'Klasse')
        })()
  if (e.amBoden || e.erstarrung >= 4 || hatZustand(e, 'festgesetzt') || hatZustand(e, 'handlungsunfaehig')) return 0
  let mov = klasse.mov
  for (const fx of grundEinheit(c, e).effects ?? []) if (fx.typ === 'bewegung' && fx.mov) mov += fx.mov
  if (stand) mov += aurenWirkung(c, stand, e.id, grundEinheit(c, e).tags).mov
  mov = Math.max(0, mov)
  return e.erstarrung >= 2 || hatZustand(e, 'beschwert') ? Math.floor(mov / 2) : mov
}

/** Restbewegung nach einer Aktion (Canto, E-99): größte `restbewegung` der Fähigkeiten, sonst 0. */
export function restbewegungVon(c: Content, e: EinheitState): number {
  let rest = 0
  for (const fx of grundEinheit(c, e).effects ?? []) if (fx.typ === 'bewegung' && fx.restbewegung) rest = Math.max(rest, fx.restbewegung)
  return rest
}

/** Kann diese Einheit als Verteidiger nicht kontern? (Erstarrung 3+, beschwert, handlungsunfähig – 04 §1, E-99) */
export const ohneGegenangriff = (z: EinheitState): boolean =>
  !!z.ueberall || z.erstarrung >= 3 || hatZustand(z, 'beschwert') || hatZustand(z, 'handlungsunfaehig')

/** Distanz für einen Angriff: gegen Einheiten, die überall stehen (E-124), die kürzeste Reichweite der Waffe. */
export function kampfDistanz(c: Content, stand: Spielstand, von: EinheitState, ziel: EinheitState, waffeId: string): number {
  if (!ziel.ueberall) return manhattan(von, ziel)
  return Math.max(1, reichweite(c, stand, von.id, waffeId)[0])
}

/** Zauber einer Figur ohne Nutzungen mehr in dieser Begegnung (E-121). Gegnerzauber verbrauchen sich nicht. */
export function zauberAufgebraucht(c: Content, e: EinheitState, id: string): boolean {
  const w = c.waffen.get(id)
  return !!w?.zauber && w.hb > 0 && e.quelle.kind === 'figur' && (e.haltbarkeit[id] ?? w.hb) <= 0
}

/** Zauber einer Figur: Nutzungen übrig / je Begegnung, sonst null. */
export function zauberNutzungen(c: Content, e: EinheitState, id: string): { rest: number; max: number } | null {
  const w = c.waffen.get(id)
  if (!w?.zauber || w.hb <= 0 || e.quelle.kind !== 'figur') return null
  return { rest: e.haltbarkeit[id] ?? w.hb, max: w.hb }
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
  // Talismane im Inventar (Brams Laterne) gehören zur Grund-Einheit
  const inventar = e.quelle.kind === 'figur' ? (e.inventar ?? c.figuren.get(e.quelle.id)?.inventar ?? []) : []
  const talis = talismanFaehigkeiten(c, inventar)
  const key = e.quelle.kind === 'figur' ? `f:${e.quelle.id}:${talis.join(',')}` : `g:${e.quelle.vorlage}:${e.quelle.stufe}`
  let u = m.get(key)
  if (!u) m.set(key, (u = e.quelle.kind === 'figur' ? figurEinheit(c, e.quelle.id, { inventar }) : enemyUnit(c, e.quelle.vorlage, e.quelle.stufe)))
  return u
}

/**
 * Auren anderer Einheiten auf dieser Einheit (E-83): Verbündete bzw. Gegner im Radius, nie auf sich selbst,
 * nicht von Einheiten am Boden; mit `zielTags` nur auf Einheiten mit einem dieser Tags.
 */
export function aurenBonus(c: Content, stand: Spielstand, id: string, tags: readonly string[]): Partial<CombatBonus> {
  return aurenWirkung(c, stand, id, tags).bonus
}

/** Alles, was Auren auf eine Einheit bewirken: Kampfboni, Mov, Zustandsschutz (E-83, E-99). `selbst`: wirkt auch auf die Quelle. */
export function aurenWirkung(c: Content, stand: Spielstand, id: string, tags: readonly string[]) {
  const e = stand.einheiten[id]!
  const out = { bonus: {} as Partial<CombatBonus>, werte: {} as Partial<Stats>, mov: 0, schutz: { minus: 0, immun: [] as string[] } }
  for (const q of Object.values(stand.einheiten)) {
    if (!q.aktiv || q.amBoden) continue
    const d = manhattan(q, e)
    for (const fx of grundEinheit(c, q).effects ?? []) {
      if (fx.typ !== 'aura' || d > fx.radius) continue
      // Auren mit Chance nur, wenn sie zu Beginn der Phase ausgelöst haben (E-123)
      if (fx.chance && !q.auraAktiv) continue
      if (q.id === id && !fx.selbst) continue
      const passt = fx.ziel === 'verbuendete' ? q.seite === e.seite : q.seite !== e.seite
      if (!passt) continue
      if (fx.zielTags && !fx.zielTags.some((t) => tags.includes(t))) continue
      for (const [k, v] of Object.entries(fx.bonus) as [keyof CombatBonus, number][]) out.bonus[k] = (out.bonus[k] ?? 0) + v
      for (const [k, v] of Object.entries(fx.werte ?? {}) as [keyof Stats, number][]) out.werte[k] = (out.werte[k] ?? 0) + v
      out.mov += fx.mov ?? 0
      out.schutz.minus += fx.schutz?.minus ?? 0
      out.schutz.immun.push(...(fx.schutz?.immun ?? []))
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
  const opts = { waffe, ...(terrain ? { terrain } : {}), ...(e.inventar ? { inventar: e.inventar } : {}) }
  const u = e.quelle.kind === 'figur' ? figurEinheit(c, e.quelle.id, opts) : enemyUnit(c, e.quelle.vorlage, e.quelle.stufe, opts)
  const w = c.waffen.get(waffe)
  // Aufgebrauchter Zauber: keine Waffe (kein Angriff, kein Gegenangriff); sonst abgenutzte Waffe halbiert
  const weapon = u.weapon && w ? (zauberAufgebraucht(c, e, waffe) ? null : abgenutzt(u.weapon, e.haltbarkeit[waffe], w.hb)) : u.weapon
  const tags = e.erstarrung >= 1 ? [...u.tags, 'erstarrt'] : u.tags
  const inWolke = stand.wolken?.some((w) => w.felder.includes(`${e.x},${e.y}`)) ?? false
  const bonus: Partial<CombatBonus> = { ...u.bonus, hit: (u.bonus?.hit ?? 0) + (e.erstarrung >= 1 ? -10 : 0) + (inWolke ? -10 : 0) }
  const auren = aurenWirkung(c, stand, id, tags)
  for (const [k, v] of Object.entries(auren.bonus) as [keyof CombatBonus, number][]) bonus[k] = (bonus[k] ?? 0) + v
  // Werte aus Auren („Bindung“, „Barriere“, „Mutiger Beistand“) und gestärkt („Besonderer Tanz“: Dex/Spd +3)
  const werte = { ...u.stats }
  for (const [k, v] of Object.entries(auren.werte) as [keyof Stats, number][]) werte[k] = Math.max(0, werte[k] + v)
  // Je Sieg in dieser Begegnung („Beschleunigen“, E-123)
  if (e.siege)
    for (const fx of u.effects ?? [])
      if (fx.typ === 'pro_sieg') for (const [k, v] of Object.entries(fx.werte) as [keyof Stats, number][]) werte[k] += Math.min(fx.max, v * e.siege)
  if (hatZustand(e, 'gestaerkt')) {
    werte.dex += 3
    werte.spd += 3
  }
  // Wer jemanden trägt, hat halbe Spd und Dex (01 §3.2)
  const traegt = e.traegt ? { spd: Math.floor(werte.spd / 2), dex: Math.floor(werte.dex / 2) } : {}
  return {
    ...u,
    name: e.name,
    weapon,
    maxHp: e.maxHp,
    stats: { ...werte, hp: e.hp, ...traegt },
    moved: e.bewegt,
    predictable: istVorhersehbar(e),
    tags,
    bonus,
    ...(auren.schutz.minus || auren.schutz.immun.length ? { statusSchutz: auren.schutz } : {}),
  }
}

/** Regel-Effekt: Ziel kann nicht kontern (für Verteidiger mit Erstarrung 3+, 04 §1). */
export const KEIN_GEGENANGRIFF: SkillEffect = { typ: 'regel', regel: 'kein_gegenangriff_gegner' }

/** Felder, auf denen die Einheit ihren Zug beenden kann, mit Kosten. */
export function bewegungsbereich(c: Content, stand: Spielstand, id: string): Map<string, number> {
  const e = stand.einheiten[id]
  // Nach der Aktion nur noch die Restbewegung (Canto, E-99)
  const canto = !!e && e.hatGehandelt && (e.rest ?? 0) > 0
  if (!e || !stand.karte || (!canto && (e.hatBewegt || e.hatGehandelt))) return new Map(e ? [[`${e.x},${e.y}`, 0]] : [])
  const bes = belegung(stand, id)
  // Geschlossene Türen sperren das Feld für alle
  const tueren = geschlosseneTueren(c, stand)
  // Kampf auf einer Erkundungskarte (E-132): Spieler ziehen nicht in verdeckte Bereiche
  const karte = stand.erkundung ? c.karten.get(stand.erkundung.karte) : undefined
  const verdeckt = karte && stand.erkundung ? verdeckteFelderKarte(karte, stand.erkundung.aufgedeckt) : []
  const occ =
    e.seite === 'spieler'
      ? { enemies: new Set([...bes.gegner, ...tueren, ...verdeckt]), allies: bes.spieler }
      : { enemies: new Set([...bes.spieler, ...tueren]), allies: bes.gegner }
  const art = kampfEinheit(c, stand, id).movement
  const mov = canto ? Math.min(e.rest ?? 0, movVon(c, e, stand)) : movVon(c, e, stand)
  return reachableCells(movementGrid(c, stand.karte), { x: e.x, y: e.y }, mov, art, occ)
}

/** Felder der noch verdeckten Bereiche einer Karte ("x,y"). */
export function verdeckteFelderKarte(karte: Pick<Karte, 'zonen'>, aufgedeckt: readonly string[]): Set<string> {
  const out = new Set<string>()
  const auf = new Set(aufgedeckt)
  for (const z of karte.zonen) if (z.art === 'bereich' && !auf.has(z.id)) for (const [x, y] of z.felder) out.add(`${x},${y}`)
  // Was in einem aufgedeckten Bereich liegt, bleibt sichtbar, auch wenn ein verdeckter Bereich es überlappt
  for (const z of karte.zonen) if (z.art === 'bereich' && auf.has(z.id)) for (const [x, y] of z.felder) out.delete(`${x},${y}`)
  return out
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

/** Canto (E-99): Wer `restbewegung` hat, darf nach der Aktion noch so viele Felder ziehen. */
export function restNachAktion(c: Content, e: EinheitState): Ereignis[] {
  const rest = restbewegungVon(c, e)
  return rest > 0 ? [{ typ: 'einheit/rest', id: e.id, rest }] : []
}

/** Felder, auf die die Einheit von ihren erreichbaren Feldern aus einen Stab oder Heilzauber wirken kann (grün auf der Karte). */
export function stabbereich(c: Content, stand: Spielstand, id: string): Set<string> {
  const e = stand.einheiten[id]
  if (!e || !stand.karte) return new Set()
  const karte = get(c.karten, stand.karte, 'Karte')
  const steh = e.hatBewegt ? [`${e.x},${e.y}`] : [...bewegungsbereich(c, stand, id).keys()]
  const out = new Set<string>()
  for (const wid of waffenVon(c, e)) {
    if (c.waffen.get(wid)?.art !== 'stab') continue
    for (const f of attackCells({ width: karte.zeilen[0]!.length, height: karte.zeilen.length }, steh, reichweite(c, stand, id, wid))) out.add(f)
  }
  return out
}

/**
 * Wen die Einheit von ihrem Feld aus mit einem Stab heilen kann – und wenn niemand, warum nicht.
 * Stäbe heilen nur andere; Ziele: verwundet oder am Boden.
 */
export function heilZiele(
  c: Content,
  stand: Spielstand,
  id: string,
): { ziele: Array<{ stab: string; ziel: EinheitState }>; grund: string | null; hatStab: boolean } {
  const e = stand.einheiten[id]
  if (!e) return { ziele: [], grund: null, hatStab: false }
  const staebe = waffenVon(c, e).filter((w) => c.waffen.get(w)?.art === 'stab')
  if (!staebe.length) return { ziele: [], grund: null, hatStab: false }
  const verbuendete = Object.values(stand.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id)
  const verwundet = verbuendete.filter((u) => u.hp < u.maxHp || u.amBoden)
  const bereich = staebe.map((s) => ({ s, rw: reichweite(c, stand, id, s) }))
  const ziele = bereich.flatMap(({ s, rw: [min, max] }) =>
    verwundet.filter((u) => manhattan(e, u) >= min && manhattan(e, u) <= max).map((u) => ({ stab: s, ziel: u })),
  )
  if (ziele.length) return { ziele, grund: null, hatStab: true }
  const rw = bereich.map(({ s, rw: [min, max] }) => `${c.waffen.get(s)?.name ?? s} ${min === max ? min : `${min}–${max}`}`).join(', ')
  const grund = verwundet.length
    ? `Niemand Verwundetes in Reichweite (${rw}). Verwundet: ${verwundet.map((u) => `${u.name} ${u.hp}/${u.maxHp}, ${manhattan(e, u)} Felder entfernt`).join('; ')}.`
    : e.hp < e.maxHp
      ? 'Stäbe und Heilzauber heilen nur andere, nicht den Heiler selbst. Sonst ist niemand verwundet.'
      : 'Niemand ist verwundet.'
  return { ziele, grund, hatStab: true }
}

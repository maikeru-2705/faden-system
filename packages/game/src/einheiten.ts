/**
 * Brücke zwischen Spielzustand und Regelkern: Kampfeinheiten, Bewegung, Reichweiten.
 */
import { attackCells, manhattan, reachableCells, type CombatBonus, type CombatUnit, type SkillEffect, type Stats, type Weapon } from '@faden/rules'
import { enemyUnit, characterUnit, movementGrid, talismanAbilities, terrainAt, characterWeapons, toWeapon, type Content, type GameMap } from '@faden/content'
import { occupancy, isPredictable, type UnitState, type GameState } from './state.ts'
import { hasStatus } from './zustaende.ts'
import type { GameEvent } from './events.ts'

const get = <T>(m: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = m.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/**
 * Waffen, die die Einheit führen kann: Inventar und gelernte Zauber der Figur (ohne aufgebrauchte Zauber, E-121)
 * bzw. Waffen der Gegnerlinie.
 */
export function weaponsOf(c: Content, e: UnitState): string[] {
  if (e.quelle.kind === 'figur') {
    const f = get(c.figuren, e.quelle.id, 'Figur')
    return characterWeapons(c, f, e.inventar ?? f.inventar).filter((id) => !spellsUsedUp(c, e, id))
  }
  const g = get(c.gegner, e.quelle.vorlage, 'Gegner')
  return [...new Set(g.linie.map((l) => l.waffe))]
}

/** Kampftechniken einer Figur (Gegner haben keine). */
export function artsOf(c: Content, e: UnitState): string[] {
  return e.quelle.kind === 'figur' ? [...get(c.figuren, e.quelle.id, 'Figur').kampfkuenste] : []
}

/**
 * Bewegung der Einheit (01 §4.1): Klasse + Mov-Fähigkeiten + Mov-Auren, dann Zustände:
 * Erstarrung 2+ und beschwert halbieren, festgesetzt/handlungsunfähig/Erstarrung 4 → 0, Tiergestalt +1 (04 §1, E-99, E-119).
 */
export function movOfUnit(c: Content, e: UnitState, gameState?: GameState): number {
  const classId =
    e.quelle.kind === 'figur'
      ? get(c.klassen, get(c.figuren, e.quelle.id, 'Figur').pfad.at(-1)!, 'Klasse')
      : (() => {
          const g = get(c.gegner, e.quelle.vorlage, 'Gegner')
          const step = [...g.linie].reverse().find((l) => l.abStufe <= (e.quelle as { stufe: number }).stufe) ?? g.linie[0]!
          return get(c.klassen, step.klasse, 'Klasse')
        })()
  if (e.amBoden || e.erstarrung >= 4 || hasStatus(e, 'festgesetzt') || hasStatus(e, 'handlungsunfaehig')) return 0
  let mov = classId.mov
  for (const fx of baseUnitOf(c, e).effects ?? []) if (fx.typ === 'bewegung' && fx.mov) mov += fx.mov
  if (gameState) mov += aurasEffect(c, gameState, e.id, baseUnitOf(c, e).tags).mov
  mov = Math.max(0, mov)
  return e.erstarrung >= 2 || hasStatus(e, 'beschwert') ? Math.floor(mov / 2) : mov
}

/** Restbewegung nach einer Aktion (Canto, E-99): größte `restbewegung` der Fähigkeiten, sonst 0. */
export function remainingMoveOf(c: Content, e: UnitState): number {
  let rest = 0
  for (const fx of baseUnitOf(c, e).effects ?? []) if (fx.typ === 'bewegung' && fx.restbewegung) rest = Math.max(rest, fx.restbewegung)
  return rest
}

/** Kann diese Einheit als Verteidiger nicht kontern? (Erstarrung 3+, beschwert, handlungsunfähig – 04 §1, E-99) */
export const withoutCounter = (z: UnitState): boolean => !!z.ueberall || z.erstarrung >= 3 || hasStatus(z, 'beschwert') || hasStatus(z, 'handlungsunfaehig')

/** Distanz für einen Angriff: gegen Einheiten, die überall stehen (E-124), die kürzeste Reichweite der Waffe. */
export function combatDistance(c: Content, gameState: GameState, from: UnitState, target: UnitState, weaponId: string): number {
  if (!target.ueberall) return manhattan(from, target)
  return Math.max(1, range(c, gameState, from.id, weaponId)[0])
}

/** Zauber einer Figur ohne Nutzungen mehr in dieser Begegnung (E-121). Gegnerzauber verbrauchen sich nicht. */
export function spellsUsedUp(c: Content, e: UnitState, id: string): boolean {
  const w = c.waffen.get(id)
  return !!w?.zauber && w.hb > 0 && e.quelle.kind === 'figur' && (e.haltbarkeit[id] ?? w.hb) <= 0
}

/** Zauber einer Figur: Nutzungen übrig / je Begegnung, sonst null. */
export function spellUses(c: Content, e: UnitState, id: string): { rest: number; max: number } | null {
  const w = c.waffen.get(id)
  if (!w?.zauber || w.hb <= 0 || e.quelle.kind !== 'figur') return null
  return { rest: e.haltbarkeit[id] ?? w.hb, max: w.hb }
}

/** Waffe mit Haltbarkeit 0: Mt und Hit halbiert (E-13). */
function wornOut(w: Weapon, rest: number | undefined, usesMax: number): Weapon {
  if (usesMax > 0 && rest !== undefined && rest <= 0) return { ...w, mt: Math.floor(w.mt / 2), hit: Math.floor(w.hit / 2) }
  return w
}

/** Grund-Einheit (Daten, ohne Spielzustand) – zwischengespeichert, weil Auren sie für jeden Nachbarn brauchen. */
const baseCache = new WeakMap<Content, Map<string, CombatUnit>>()
function baseUnitOf(c: Content, e: UnitState): CombatUnit {
  let m = baseCache.get(c)
  if (!m) baseCache.set(c, (m = new Map()))
  // Talismane im Inventar (Brams Laterne) gehören zur Grund-Einheit
  const inventory = e.quelle.kind === 'figur' ? (e.inventar ?? c.figuren.get(e.quelle.id)?.inventar ?? []) : []
  const talis = talismanAbilities(c, inventory)
  const key = e.quelle.kind === 'figur' ? `f:${e.quelle.id}:${talis.join(',')}` : `g:${e.quelle.vorlage}:${e.quelle.stufe}`
  let u = m.get(key)
  if (!u) m.set(key, (u = e.quelle.kind === 'figur' ? characterUnit(c, e.quelle.id, { inventar: inventory }) : enemyUnit(c, e.quelle.vorlage, e.quelle.stufe)))
  return u
}

/**
 * Auren anderer Einheiten auf dieser Einheit (E-83): Verbündete bzw. Gegner im Radius, nie auf sich selbst,
 * nicht von Einheiten am Boden; mit `zielTags` nur auf Einheiten mit einem dieser Tags.
 */
export function aurasBonus(c: Content, gameState: GameState, id: string, tags: readonly string[]): Partial<CombatBonus> {
  return aurasEffect(c, gameState, id, tags).bonus
}

/** Alles, was Auren auf eine Einheit bewirken: Kampfboni, Mov, Zustandsschutz (E-83, E-99). `selbst`: wirkt auch auf die Quelle. */
export function aurasEffect(c: Content, gameState: GameState, id: string, tags: readonly string[]) {
  const e = gameState.einheiten[id]!
  const out = { bonus: {} as Partial<CombatBonus>, werte: {} as Partial<Stats>, mov: 0, schutz: { minus: 0, immun: [] as string[] } }
  for (const q of Object.values(gameState.einheiten)) {
    if (!q.aktiv || q.amBoden) continue
    const d = manhattan(q, e)
    for (const fx of baseUnitOf(c, q).effects ?? []) {
      if (fx.typ !== 'aura' || d > fx.radius) continue
      // Auren mit Chance nur, wenn sie zu Beginn der Phase ausgelöst haben (E-123)
      if (fx.chance && !q.auraAktiv) continue
      if (q.id === id && !fx.selbst) continue
      const fits = fx.ziel === 'verbuendete' ? q.seite === e.seite : q.seite !== e.seite
      if (!fits) continue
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
export function combatUnit(c: Content, gameState: GameState, id: string, weaponId?: string): CombatUnit {
  const e = gameState.einheiten[id]
  if (!e) throw new Error(`Einheit ${id} nicht gefunden`)
  const map = gameState.karte ? get(c.karten, gameState.karte, 'Karte') : null
  const g = map ? terrainAt(c, map, e.x, e.y) : undefined
  const terrain = g ? { avoid: g.bonus.ausweichen, def: g.bonus.def, res: g.bonus.res } : undefined
  const weaponEntry = weaponId ?? e.waffe
  const opts = { waffe: weaponEntry, ...(terrain ? { terrain } : {}), ...(e.inventar ? { inventar: e.inventar } : {}) }
  const u = e.quelle.kind === 'figur' ? characterUnit(c, e.quelle.id, opts) : enemyUnit(c, e.quelle.vorlage, e.quelle.stufe, opts)
  const w = c.waffen.get(weaponEntry)
  // Aufgebrauchter Zauber: keine Waffe (kein Angriff, kein Gegenangriff); sonst abgenutzte Waffe halbiert
  const weapon = u.weapon && w ? (spellsUsedUp(c, e, weaponEntry) ? null : wornOut(u.weapon, e.haltbarkeit[weaponEntry], w.hb)) : u.weapon
  const tags = e.erstarrung >= 1 ? [...u.tags, 'erstarrt'] : u.tags
  const inCloud = gameState.wolken?.some((w) => w.felder.includes(`${e.x},${e.y}`)) ?? false
  const bonus: Partial<CombatBonus> = { ...u.bonus, hit: (u.bonus?.hit ?? 0) + (e.erstarrung >= 1 ? -10 : 0) + (inCloud ? -10 : 0) }
  const auras = aurasEffect(c, gameState, id, tags)
  for (const [k, v] of Object.entries(auras.bonus) as [keyof CombatBonus, number][]) bonus[k] = (bonus[k] ?? 0) + v
  // Werte aus Auren („Bindung“, „Barriere“, „Mutiger Beistand“) und gestärkt („Besonderer Tanz“: Dex/Spd +3)
  const stats = { ...u.stats }
  for (const [k, v] of Object.entries(auras.werte) as [keyof Stats, number][]) stats[k] = Math.max(0, stats[k] + v)
  // Je Sieg in dieser Begegnung („Beschleunigen“, E-123)
  if (e.siege)
    for (const fx of u.effects ?? [])
      if (fx.typ === 'pro_sieg') for (const [k, v] of Object.entries(fx.werte) as [keyof Stats, number][]) stats[k] += Math.min(fx.max, v * e.siege)
  if (hasStatus(e, 'gestaerkt')) {
    stats.dex += 3
    stats.spd += 3
  }
  // Wer jemanden trägt, hat halbe Spd und Dex (01 §3.2)
  const carries = e.traegt ? { spd: Math.floor(stats.spd / 2), dex: Math.floor(stats.dex / 2) } : {}
  return {
    ...u,
    name: e.name,
    weapon,
    maxHp: e.maxHp,
    stats: { ...stats, hp: e.hp, ...carries },
    moved: e.bewegt,
    predictable: isPredictable(e),
    tags,
    bonus,
    ...(auras.schutz.minus || auras.schutz.immun.length ? { statusSchutz: auras.schutz } : {}),
  }
}

/** Regel-Effekt: Ziel kann nicht kontern (für Verteidiger mit Erstarrung 3+, 04 §1). */
export const NO_COUNTER: SkillEffect = { typ: 'regel', regel: 'kein_gegenangriff_gegner' }

/** Felder, auf denen die Einheit ihren Zug beenden kann, mit Kosten. */
export function moveRange(c: Content, gameState: GameState, id: string): Map<string, number> {
  const e = gameState.einheiten[id]
  // Nach der Aktion nur noch die Restbewegung (Canto, E-99)
  const canto = !!e && e.hatGehandelt && (e.rest ?? 0) > 0
  if (!e || !gameState.karte || (!canto && (e.hatBewegt || e.hatGehandelt))) return new Map(e ? [[`${e.x},${e.y}`, 0]] : [])
  const occupiedSet = occupancy(gameState, id)
  // Geschlossene Türen sperren das Feld für alle
  const doors = closedDoors(c, gameState)
  // Kampf auf einer Erkundungskarte (E-132): Spieler ziehen nicht in verdeckte Bereiche
  const map = gameState.erkundung ? c.karten.get(gameState.erkundung.karte) : undefined
  const hidden = map && gameState.erkundung ? hiddenTilesMap(map, gameState.erkundung.aufgedeckt) : []
  const occ =
    e.seite === 'spieler'
      ? { enemies: new Set([...occupiedSet.gegner, ...doors, ...hidden]), allies: occupiedSet.spieler }
      : { enemies: new Set([...occupiedSet.spieler, ...doors]), allies: occupiedSet.gegner }
  const kind = combatUnit(c, gameState, id).movement
  const mov = canto ? Math.min(e.rest ?? 0, movOfUnit(c, e, gameState)) : movOfUnit(c, e, gameState)
  return reachableCells(movementGrid(c, gameState.karte), { x: e.x, y: e.y }, mov, kind, occ)
}

/** Felder der noch verdeckten Bereiche einer Karte ("x,y"). */
export function hiddenTilesMap(map: Pick<GameMap, 'zonen'>, revealed: readonly string[]): Set<string> {
  const out = new Set<string>()
  const onto = new Set(revealed)
  for (const z of map.zonen) if (z.art === 'bereich' && !onto.has(z.id)) for (const [x, y] of z.felder) out.add(`${x},${y}`)
  // Was in einem aufgedeckten Bereich liegt, bleibt sichtbar, auch wenn ein verdeckter Bereich es überlappt
  for (const z of map.zonen) if (z.art === 'bereich' && onto.has(z.id)) for (const [x, y] of z.felder) out.delete(`${x},${y}`)
  return out
}

/** Felder mit geschlossenen, noch nicht geöffneten Türen ("x,y"). */
export function closedDoors(c: Content, gameState: GameState): Set<string> {
  const k = gameState.karte ? c.karten.get(gameState.karte) : undefined
  const out = new Set<string>()
  for (const o of k?.objekte ?? []) if (o.art === 'tuer' && o.geschlossen) out.add(`${o.feld[0]},${o.feld[1]}`)
  for (const f of gameState.geoeffnet ?? []) out.delete(f)
  return out
}

/** Reichweite [min, max] einer Waffe inkl. Reichweiten-Fähigkeiten der Einheit. */
export function range(c: Content, gameState: GameState, id: string, weaponId?: string): [number, number] {
  const u = combatUnit(c, gameState, id, weaponId)
  if (!u.weapon) return [0, 0]
  let plus = 0
  for (const fx of u.effects ?? []) if (fx.typ === 'reichweite' && fx.waffenart.includes(u.weapon.type)) plus += fx.plus
  return [u.weapon.range[0], u.weapon.range[1] + plus]
}

/** Felder, die die Einheit von ihren erreichbaren Feldern aus mit irgendeiner ihrer Waffen angreifen kann. */
export function attackRange(c: Content, gameState: GameState, id: string): Set<string> {
  const e = gameState.einheiten[id]
  if (!e || !gameState.karte) return new Set()
  const map = get(c.karten, gameState.karte, 'Karte')
  const stand = e.hatBewegt ? [`${e.x},${e.y}`] : [...moveRange(c, gameState, id).keys()]
  const out = new Set<string>()
  for (const wid of weaponsOf(c, e)) {
    const w = c.waffen.get(wid)
    if (!w || w.art === 'stab') continue
    for (const f of attackCells({ width: map.zeilen[0]!.length, height: map.zeilen.length }, stand, range(c, gameState, id, wid))) out.add(f)
  }
  return out
}

/** Bedrohungsbereich aller aktiven Gegner einer Seite (ignoriert „schon bewegt“). */
export function threat(c: Content, gameState: GameState, side: UnitState['seite']): Set<string> {
  const out = new Set<string>()
  for (const e of Object.values(gameState.einheiten)) {
    if (e.seite !== side || !e.aktiv || e.amBoden) continue
    const fresh = { ...gameState, einheiten: { ...gameState.einheiten, [e.id]: { ...e, hatBewegt: false, hatGehandelt: false, bewegt: 0 } } }
    for (const f of attackRange(c, fresh, e.id)) out.add(f)
  }
  return out
}

export const dist = (a: UnitState, b: UnitState) => manhattan(a, b)

export { toWeapon }

/** Canto (E-99): Wer `restbewegung` hat, darf nach der Aktion noch so viele Felder ziehen. */
export function remainingAfterAction(c: Content, e: UnitState): GameEvent[] {
  const rest = remainingMoveOf(c, e)
  return rest > 0 ? [{ typ: 'einheit/rest', id: e.id, rest }] : []
}

/** Felder, auf die die Einheit von ihren erreichbaren Feldern aus einen Stab oder Heilzauber wirken kann (grün auf der Karte). */
export function staffRange(c: Content, gameState: GameState, id: string): Set<string> {
  const e = gameState.einheiten[id]
  if (!e || !gameState.karte) return new Set()
  const map = get(c.karten, gameState.karte, 'Karte')
  const stand = e.hatBewegt ? [`${e.x},${e.y}`] : [...moveRange(c, gameState, id).keys()]
  const out = new Set<string>()
  for (const wid of weaponsOf(c, e)) {
    if (c.waffen.get(wid)?.art !== 'stab') continue
    for (const f of attackCells({ width: map.zeilen[0]!.length, height: map.zeilen.length }, stand, range(c, gameState, id, wid))) out.add(f)
  }
  return out
}

/**
 * Wen die Einheit von ihrem Feld aus mit einem Stab heilen kann – und wenn niemand, warum nicht.
 * Stäbe heilen nur andere; Ziele: verwundet oder am Boden.
 */
export function healTargetsOf(
  c: Content,
  gameState: GameState,
  id: string,
): { ziele: Array<{ stab: string; ziel: UnitState }>; grund: string | null; hatStab: boolean } {
  const e = gameState.einheiten[id]
  if (!e) return { ziele: [], grund: null, hatStab: false }
  const staves = weaponsOf(c, e).filter((w) => c.waffen.get(w)?.art === 'stab')
  if (!staves.length) return { ziele: [], grund: null, hatStab: false }
  const allies = Object.values(gameState.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id)
  const wounded = allies.filter((u) => u.hp < u.maxHp || u.amBoden)
  const area = staves.map((s) => ({ s, rw: range(c, gameState, id, s) }))
  const targets = area.flatMap(({ s, rw: [min, max] }) =>
    wounded.filter((u) => manhattan(e, u) >= min && manhattan(e, u) <= max).map((u) => ({ stab: s, ziel: u })),
  )
  if (targets.length) return { ziele: targets, grund: null, hatStab: true }
  const rw = area.map(({ s, rw: [min, max] }) => `${c.waffen.get(s)?.name ?? s} ${min === max ? min : `${min}–${max}`}`).join(', ')
  const reason = wounded.length
    ? `Niemand Verwundetes in Reichweite (${rw}). Verwundet: ${wounded.map((u) => `${u.name} ${u.hp}/${u.maxHp}, ${manhattan(e, u)} Felder entfernt`).join('; ')}.`
    : e.hp < e.maxHp
      ? 'Stäbe und Heilzauber heilen nur andere, nicht den Heiler selbst. Sonst ist niemand verwundet.'
      : 'Niemand ist verwundet.'
  return { ziele: targets, grund: reason, hatStab: true }
}

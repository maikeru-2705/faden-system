/**
 * Attacks: forecast, the attack command, combat dialogues and what a hit leaves behind (statuses, barriers).
 */
import { type Rng } from '@faden/shared'
import { downed, forecast, resolveCombat, type Forecast, type Strike } from '@faden/rules'
import { movementGrid, terrainAt, toArt, type Content } from '@faden/content'
import { type GameEvent, type CombatSequence } from '../events.ts'
import { closedDoors, combatDistance, remainingAfterAction, combatUnit, NO_COUNTER, artsOf, withoutCounter, weaponsOf } from '../units.ts'
import { withStatus, nextPhaseEnd, type StatusKind } from '../statuses.ts'
import { type UnitState, type GameState } from '../state.ts'
import { combatProgress } from '../characters/commands.ts'
import { dropCarried } from '../combat/actions.ts'
import { type Actor, type Result, fail, ok } from '../result.ts'
import { type Command } from '../commands/types.ts'
import { checkCanAct } from '../commands/permissions.ts'
import { apply } from '../reducer/index.ts'

/** Vorhersage für einen geplanten Angriff (für die Anzeige im Browser und die Prüfung im Server). */
export function attackForecast(c: Content, gameState: GameState, id: string, target: string, weapon?: string, art?: string): Forecast | string {
  const e = gameState.units[id]
  const z = gameState.units[target]
  if (!e || !z) return 'Einheit nicht gefunden.'
  if (!z.active) return `${z.name} ist nicht auf der Karte.`
  if (z.side === e.side) return 'Verbündete kann man nicht angreifen.'
  if (z.downed && e.side === 'enemy') return `${z.name} liegt am Boden; Gegner greifen niemanden am Boden an.`
  const wid = weapon ?? e.weapon
  if (!weaponsOf(c, e).includes(wid)) return 'Diese Waffe hat die Einheit nicht.'
  const w = c.weapons.get(wid)!
  if (w.kind === 'staff') return 'Mit einem Stab kann man nicht angreifen.'
  let kind
  if (art) {
    if (!artsOf(c, e).includes(art)) return 'Diese Kampftechnik kennt die Einheit nicht.'
    const k = c.combatArts.get(art)!
    if (k.kind !== w.kind) return `${k.name} braucht eine Waffe der Art ${k.kind}.`
    if ((e.durability[wid] ?? 0) <= 0) return `${w.name} ist abgenutzt (Haltbarkeit 0) – keine Kampftechniken.`
    kind = toArt(k)
  }
  const a = combatUnit(c, gameState, id, wid)
  const d = combatUnit(c, gameState, target)
  const attacker = withoutCounter(z) ? { ...a, effects: [...(a.effects ?? []), NO_COUNTER] } : a
  try {
    return forecast(attacker, d, combatDistance(c, gameState, e, z, wid), kind ? { kind: kind } : {})
  } catch (err) {
    return (err as Error).message
  }
}

export function attack(c: Content, gameState: GameState, actor: Actor, b: Extract<Command, { type: 'attack' }>, rng: Rng): Result {
  const e = checkCanAct(gameState, actor, b.id)
  if (typeof e === 'string') return fail(e)
  const z = gameState.units[b.target]
  if (!z) return fail('Ziel nicht gefunden.')
  const fc = attackForecast(c, gameState, b.id, b.target, b.weapon, b.art)
  if (typeof fc === 'string') return fail(fc)
  const wid = b.weapon ?? e.weapon
  const kind = b.art ? toArt(c.combatArts.get(b.art)!) : undefined
  const a = combatUnit(c, gameState, e.id, wid)
  const d = combatUnit(c, gameState, z.id)
  const attacker = withoutCounter(z) ? { ...a, effects: [...(a.effects ?? []), NO_COUNTER] } : a
  const dist = combatDistance(c, gameState, e, z, wid)
  const r = resolveCombat(attacker, d, dist, rng, kind ? { kind: kind } : {})
  // Barriere (E-124): das Ziel verliert keine HP; der Schaden trifft den äußeren Kreis (versiegelt: gar nichts)
  const barrier = z.barrier
    ? barrierHit(
        z,
        r.strikes.filter((s) => s.by === 'attacker').reduce((n, s) => n + s.damage, 0),
      )
    : null
  if (barrier) {
    r.defenderHp = z.hp
    r.strikes = r.strikes.map((s) => (s.by === 'attacker' ? { ...s, targetHpAfter: z.hp } : s))
  }
  const sequence = (u: UnitState, hp: number): CombatSequence => {
    const base: CombatSequence =
      hp > 0
        ? { id: u.id, hp, downed: null, fallen: false }
        : u.side === 'enemy'
          ? { id: u.id, hp: 0, downed: null, fallen: true }
          : { id: u.id, hp: 0, downed: u.downed ?? downed(false), fallen: false }
    const strikesList = r.strikes.filter((s) => (s.by === 'attacker') === (u.id === z.id))
    // Kampfkunst mit Zurückstoßen (Rammbock, Stoßfaust …): wirkt, wenn ein Schlag des Angreifers trifft
    const thrust = u.id === z.id && kind?.knockback && strikesList.some((s) => s.hit) ? kind.knockback : 0
    return hp > 0 ? { ...base, ...hitStatuses(c, gameState, u, u.id === e.id ? z : e, strikesList, thrust) } : base
  }
  const combat: Extract<GameEvent, { type: 'combat' }> = {
    type: 'combat',
    attacker: e.id,
    defender: z.id,
    dist: dist,
    art: b.art ?? null,
    weapon: wid,
    strikes: r.strikes,
    follow: [sequence(e, r.attackerHp), sequence(z, r.defenderHp)],
    // Kampfkunst kostet Haltbarkeit; ein Zauber der Figur eine Nutzung (E-121)
    durability: (kind?.uses ?? 0) + (c.weapons.get(wid)?.spell && e.source.kind === 'character' && (c.weapons.get(wid)?.uses ?? 0) > 0 ? 1 : 0),
  }
  // Fällt jemand, der eine Einheit trägt, landet die getragene auf dem nächsten freien Feld
  const fall = dropCarried(c, apply(gameState, combat), [e.id, z.id])
  const rest = r.attackerHp > 0 ? remainingAfterAction(c, e) : []
  // Kampfgespräch (E-133): beim ersten Kampf dieses Paares, vor dem Kampf
  const dialogue = combatDialogue(c, gameState, e, z)
  return ok(...(dialogue ? [dialogue] : []), combat, ...(barrier ? [barrier] : []), ...fall, ...rest, ...combatProgress(c, gameState, combat, rng))
}

/** Schaden gegen eine Barriere (E-124): äußerer Kreis verliert Punkte, ein leerer zerbricht (Überschuss verfällt). */
/**
 * Kampfgespräch für dieses Paar (E-133): eines mit genau diesem Helden vor dem allgemeinen; die Begegnung ersetzt
 * die Vorlage mit gleichem `mit`. Nur beim ersten Kampf des Paares in dieser Begegnung.
 */
export function combatDialogue(c: Content, gameState: GameState, a: UnitState, b: UnitState): Extract<GameEvent, { type: 'dialogue/shown' }> | null {
  const hero = [a, b].find((u) => u.side === 'player' && u.source.kind === 'character')
  const enemy = [a, b].find((u) => u.side === 'enemy' && u.source.kind === 'enemy')
  if (!hero || !enemy || hero.source.kind !== 'character' || enemy.source.kind !== 'enemy') return null
  const character = hero.source.id
  const key = `${enemy.id}|${character}`
  if (gameState.dialoguesHeld?.includes(key)) return null
  const template = c.enemies.get(enemy.source.template)?.dialogues ?? []
  const own = enemy.enemyNo !== undefined && gameState.encounter ? (c.encounters.get(gameState.encounter)?.enemies[enemy.enemyNo]?.dialogues ?? []) : []
  const find = (withValue: string | undefined) => own.find((g) => g.withValue === withValue) ?? template.find((g) => g.withValue === withValue)
  const g = find(character) ?? find(undefined)
  const lines = (g?.rows ?? []).filter((z) => z.text.trim()).map((z) => ({ speaker: z.speaker, text: z.text.trim() }))
  if (!lines.length) return null
  return { type: 'dialogue/shown', enemies: enemy.id, hero: hero.id, key: key, rows: lines }
}

function barrierHit(z: UnitState, damage: number): Extract<GameEvent, { type: 'barrier/hit' }> {
  const b = z.barrier!
  if (b.sealed || b.circles <= 0) return { type: 'barrier/hit', id: z.id, damage: 0, circles: b.circles, points: b.points, broken: 0, sealed: b.sealed }
  const rest = b.points - damage
  return rest > 0
    ? { type: 'barrier/hit', id: z.id, damage: damage, circles: b.circles, points: rest, broken: 0, sealed: false }
    : { type: 'barrier/hit', id: z.id, damage: damage, circles: b.circles - 1, points: b.max, broken: 1, sealed: false }
}

/**
 * Was die Treffer eines Schlagabtauschs bei einem Ziel auslösen (E-95): Erstarrung, Zustände bis zum Ende seiner
 * nächsten Phase, Zurückstoßen (1 Feld vom Schlagenden weg, wenn frei und betretbar; Abgrund → Sturz, 04 §10).
 */
export function hitStatuses(c: Content, gameState: GameState, target: UnitState, from: UnitState, strikesList: Strike[], artPush = 0): Partial<CombatSequence> {
  const out: Partial<CombatSequence> = {}
  let torpor = target.torpor
  let statuses = target.statuses
  // Kampfkunst-Stoß; „Unverrückbar“ hält stand (die Zustands-Stöße prüft schon der Regelkern)
  let pushed = artPush > 0 && !(combatUnit(c, gameState, target.id).effects ?? []).some((fx) => fx.type === 'rule' && fx.rule === 'immovable')
  for (const s of strikesList) {
    for (const z of s.status ?? []) {
      if (z.status === 'torpor') torpor = Math.min(4, torpor + z.levels)
      else if (z.status === 'knockback') pushed = true
      else statuses = withStatus(statuses, { kind: z.status as StatusKind, until: nextPhaseEnd(gameState, target.side), source: from.name })
    }
  }
  if (torpor !== target.torpor) out.torpor = torpor
  if (statuses !== target.statuses) out.statuses = statuses
  if (pushed && gameState.map) {
    const dx = Math.sign(target.x - from.x)
    const dy = Math.sign(target.y - from.y)
    const [sx, sy] = Math.abs(target.x - from.x) >= Math.abs(target.y - from.y) ? [dx, 0] : [0, dy]
    const x = target.x + sx
    const y = target.y + sy
    const grid = movementGrid(c, gameState.map)
    const occupied =
      Object.values(gameState.units).some((u) => u.active && u.id !== target.id && u.x === x && u.y === y) || closedDoors(c, gameState).has(`${x},${y}`)
    const onField = x >= 0 && y >= 0 && x < grid.width && y < grid.height
    if (onField && !occupied) {
      const kind = combatUnit(c, gameState, target.id).movement
      if (grid.costAt(x, y, kind) !== null) Object.assign(out, { x, y })
      else if (terrainAt(c, c.maps.get(gameState.map)!, x, y)?.id === 'abgrund') {
        // Sturz in den Abgrund: Spielerseite geht zu Boden, Gegner fallen
        Object.assign(out, { x, y, hp: 0, ...(target.side === 'enemy' ? { fallen: true } : { downed: target.downed ?? downed(false) }) })
      }
    }
  }
  return out
}

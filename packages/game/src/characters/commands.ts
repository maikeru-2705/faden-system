/**
 * Commands around player characters (milestone 2b) and the automatic progress after fights.
 */
import type { Rng } from '@faden/shared'
import {
  expForDefeat,
  expToNext,
  expForExchange,
  expForSupport,
  MOVEMENT_RANK_TYPES,
  WEAPON_TYPES,
  type MovementRankType,
  type Stats,
  type WeaponType,
} from '@faden/rules'
import type { Content } from '@faden/content'
import { type GameEvent } from '../events.ts'
import { SLOTS, artSlotsOf } from '@faden/content'
import { emptyState } from '../state.ts'
import {
  rollLevelUp,
  expFactor,
  heirEquipped,
  heirLearned,
  characterLearned,
  isHeir,
  classUnlocked,
  withClassFloor,
  checkCreation,
  startProgress,
  type Creation,
  type CharacterState,
  type Slots,
} from './rules.ts'
import type { GameState } from '../state.ts'
import { type Actor, type Result, fail, ok } from '../result.ts'
import { apply } from '../reducer/index.ts'

export const MAX_INVENTORY = 5

export type CharacterCommand =
  | { type: 'submit_character'; character?: string; creation: Creation }
  | { type: 'return_character'; character: string; comment: string }
  | { type: 'release_character'; character: string; personal?: string }
  | { type: 'delete_character'; character: string }
  | { type: 'grant_exp'; characters: string[]; amount: number; reason?: string }
  | { type: 'training'; character: string; kind: WeaponType | MovementRankType; amount: number }
  | { type: 'change_class'; character: string; classId: string }
  | { type: 'unlock_story'; character: string; classId: string }
  | { type: 'inventory'; character: string; action: 'equip' | 'unequip' | 'take'; index: number }
  | { type: 'give_item'; character: string | null; item: string }
  | { type: 'remove_item'; character: string | null; index: number }
  | { type: 'equip_abilities'; character: string; abilities: string[]; arts: string[] }
  | { type: 'grant_ability'; character: string; kind: 'ability' | 'art'; id: string; revoke?: boolean }

/** New characters a player may have waiting for the GM at once (keeps the review list from being flooded). */
export const OPEN_DRAFTS = 5

export const CHARACTER_COMMANDS: ReadonlySet<string> = new Set([
  'submit_character',
  'return_character',
  'release_character',
  'delete_character',
  'grant_exp',
  'training',
  'change_class',
  'unlock_story',
  'inventory',
  'give_item',
  'remove_item',
  'equip_abilities',
  'grant_ability',
])

/**
 * Appends "figur/gelernt" when the character's events teach it something new (E-112):
 * rank reached, mastery achieved, class changed (class arts), granted.
 */
export function withLearning(c: Content, f: CharacterState, events: GameEvent[], reason: string): GameEvent[] {
  const before = characterLearned(c, f)
  let s: GameState = { ...emptyState(), characters: { [f.id]: f } }
  for (const ev of events) s = apply(s, ev)
  const laterOn = characterLearned(c, s.characters[f.id]!)
  const abilities = laterOn.abilities.filter((id) => !before.abilities.includes(id))
  const arts = laterOn.arts.filter((id) => !before.arts.includes(id))
  if (!abilities.length && !arts.length) return events
  const artSlots = artSlotsOf(c.classes.get(s.characters[f.id]!.classId))
  return [...events, { type: 'character/learned', character: f.id, abilities, arts, reason, artSlots }]
}

/**
 * Granting or withdrawing for an heir (E-115). If the slots do not yet have a choice of their own,
 * the one from the data is recorded first so that new things can move into free slots.
 */
function grantToHeir(c: Content, gameState: GameState, id: string, ev: GameEvent & { type: 'character/granted' }): GameEvent[] {
  const base = c.characters.get(id)!
  const w = gameState.heirSlots?.[id] ?? {}
  if (ev.revoke) return [ev]
  const before = heirLearned(c, base, w)
  const out: GameEvent[] = []
  if (!w.equipped) out.push({ type: 'character/equipped', character: id, ...heirEquipped(c, base, w, before) })
  out.push(ev)
  let s: GameState = { ...emptyState(), heirSlots: { [id]: w } }
  for (const e of out) s = apply(s, e)
  const laterOn = heirLearned(c, base, s.heirSlots?.[id])
  const abilities = laterOn.abilities.filter((x) => !before.abilities.includes(x))
  const arts = laterOn.arts.filter((x) => !before.arts.includes(x))
  if (abilities.length || arts.length)
    out.push({
      type: 'character/learned',
      character: id,
      abilities,
      arts,
      reason: 'von der SL verliehen',
      artSlots: artSlotsOf(c.classes.get(base.path.at(-1)!)),
    })
  return out
}

/** New, readable ID from the name (sf_ = player character). */
export function characterIdFrom(name: string, assigned: Iterable<string>): string {
  const base =
    'sf_' +
    (name
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'character')
  const set = new Set(assigned)
  if (!set.has(base)) return base
  for (let i = 2; ; i++) if (!set.has(`${base}_${i}`)) return `${base}_${i}`
}

const mayEditCharacter = (actor: Actor, f: CharacterState) => actor.role === 'gm' || f.owner === actor.id

/**
 * Credit XP, rank XP and class XP; then roll as many level-ups as the XP allow.
 * Returns the events (progress, then level-ups).
 */
export function progress(
  c: Content,
  f: CharacterState,
  gain: { exp: number; rankExp?: Partial<Record<WeaponType | MovementRankType, number>>; classExp?: number },
  reason: string,
  rng: Rng,
): GameEvent[] {
  const ep = Math.max(0, Math.round(gain.exp))
  const out: GameEvent[] = [{ type: 'character/progress', character: f.id, exp: ep, rankExp: gain.rankExp ?? {}, classExp: gain.classExp ?? 0, reason }]
  let act: CharacterState = { ...f, exp: f.exp + ep }
  // Each level needs more than the one before (the campaign's curve, 02 §7)
  while (act.level < 99 && act.exp >= expToNext(act.level, c.expCurve)) {
    const cost = expToNext(act.level, c.expCurve)
    const { gains, attempts: attemptsList } = rollLevelUp(c, act, rng)
    const stats = { ...act.stats }
    for (const k of Object.keys(stats) as (keyof Stats)[]) stats[k] += gains[k]
    act = { ...act, level: act.level + 1, exp: act.exp - cost, stats }
    out.push({ type: 'character/leveled_up', character: f.id, level: act.level, gains, attempts: attemptsList, cost })
  }
  return withLearning(c, f, out, reason)
}

/** Player character behind a unit (released ones only). */
const characterOfUnit = (gameState: GameState, unitId: string): CharacterState | undefined => {
  const e = gameState.units[unitId]
  if (!e || e.source.kind !== 'character') return undefined
  const f = gameState.characters[e.source.id]
  return f?.status === 'released' ? f : undefined
}

/** Progress after an exchange of blows (02 §6, §7): for each involved player character who dealt damage. */
export function combatProgress(c: Content, gameState: GameState, combat: Extract<GameEvent, { type: 'combat' }>, rng: Rng): GameEvent[] {
  const out: GameEvent[] = []
  for (const [role, ownId, enemyId] of [
    ['attacker', combat.attacker, combat.defender],
    ['defender', combat.defender, combat.attacker],
  ] as const) {
    const f = characterOfUnit(gameState, ownId)
    if (!f) continue
    const damage = combat.strikes.some((s) => s.by === role && s.hit && s.damage > 0)
    if (!damage) continue
    const enemy = gameState.units[enemyId]!
    const enemyLevelOf =
      enemy.source.kind === 'enemy' ? enemy.source.level : (gameState.characters[enemy.source.id]?.level ?? c.characters.get(enemy.source.id)?.level ?? f.level)
    const defeated = combat.follow.some((x) => x.id === enemyId && x.fallen)
    const enemyRole = enemy.source.kind === 'enemy' ? (c.enemies.get(enemy.source.template)?.role ?? 'standard') : 'standard'
    let ep = defeated ? expForDefeat(f.level, enemyLevelOf, enemyRole) : expForExchange(f.level, enemyLevelOf)
    ep *= expFactor(c, f)
    // Weapon of the character in this exchange of blows
    const weapon = role === 'attacker' ? combat.weapon : gameState.units[ownId]!.weapon
    const kind = c.weapons.get(weapon)?.kind
    const rankExp: Partial<Record<WeaponType | MovementRankType, number>> = {}
    if (kind) {
      const k = c.classes.get(f.classId)
      rankExp[kind] = 1 + (f.creation.talents.includes(kind) ? 2 : 0) + (k?.weapons.main.includes(kind) ? 1 : 0)
    }
    const movementType = c.classes.get(f.classId)?.movementType
    if (movementType && MOVEMENT_RANK_TYPES.includes(movementType as MovementRankType)) rankExp[movementType as MovementRankType] = 1
    const reason = defeated ? `${enemy.name} besiegt` : `Schlagabtausch mit ${enemy.name}`
    out.push(...progress(c, f, { exp: ep, rankExp, classExp: 1 }, reason, rng))
  }
  return out
}

/** Progress after a healing (02 §7: 15 XP, +5 from 10 healed HP). */
export function healProgress(c: Content, gameState: GameState, healing: Extract<GameEvent, { type: 'healing' }>, rng: Rng): GameEvent[] {
  const f = characterOfUnit(gameState, healing.from)
  if (!f) return []
  const target = gameState.units[healing.target]
  const rankExp = { staff: 1 + (f.creation.talents.includes('staff') ? 2 : 0) + (c.classes.get(f.classId)?.weapons.main.includes('staff') ? 1 : 0) }
  return progress(c, f, { exp: expForSupport(healing.amount) * expFactor(c, f), rankExp, classExp: 1 }, `heilt ${target?.name ?? ''}`.trim(), rng)
}

/** Characters not deployed: half of the average XP of the fighters (02 §7). */
export function idleProgress(c: Content, gameState: GameState, rng: Rng): GameEvent[] {
  const involved = new Set(
    Object.values(gameState.units)
      .filter((e) => e.source.kind === 'character')
      .map((e) => (e.source as { id: string }).id),
  )
  const stats = [...involved].filter((id) => gameState.characters[id]?.status === 'released').map((id) => gameState.encounterExp[id] ?? 0)
  if (stats.length === 0) return []
  const cut = stats.reduce((a, b) => a + b, 0) / stats.length
  const half = Math.round(cut / 2)
  if (half <= 0) return []
  return Object.values(gameState.characters)
    .filter((f) => f.status === 'released' && !involved.has(f.id))
    .flatMap((f) => progress(c, f, { exp: half }, 'nicht eingesetzt (halber Schnitt)', rng))
}

// ── Commands ──────────────────────────────────────────────────────────────────

export function characterCommand(c: Content, gameState: GameState, actor: Actor, b: CharacterCommand, rng: Rng): Result {
  const gm = actor.role === 'gm'
  const gmOnly = () => (gm ? null : fail('Das darf nur die Spielleitung.'))
  const inCamp = () => (gameState.encounter ? fail('Das geht nur im Lager (wenn keine Begegnung läuft).') : null)
  const character = (id: string): CharacterState | string => {
    const f = gameState.characters[id]
    if (!f) return 'Diese Figur gibt es nicht.'
    if (!mayEditCharacter(actor, f)) return 'Das ist nicht deine Figur.'
    return f
  }
  const released = (id: string): CharacterState | string => {
    const f = character(id)
    if (typeof f === 'string') return f
    if (f.status !== 'released') return `${f.creation.name} ist noch nicht freigegeben.`
    return f
  }

  switch (b.type) {
    case 'submit_character': {
      const p = checkCreation(c, b.creation)
      if (p.length) return fail(p.join(' '))
      const e: Creation = { ...b.creation, name: b.creation.name.trim(), description: (b.creation.description ?? '').slice(0, 2000) }
      if (b.character) {
        const f = character(b.character)
        if (typeof f === 'string') return fail(f)
        if (f.status === 'released') return fail('Freigegebene Figuren lassen sich nicht neu einreichen.')
        return ok({ type: 'character/submitted', character: f.id, owner: f.owner, ownerName: f.ownerName, creation: e })
      }
      if (!gm && Object.values(gameState.characters).filter((x) => x.owner === actor.id && x.status !== 'released').length >= OPEN_DRAFTS)
        return fail(`Du hast schon ${OPEN_DRAFTS} Figuren, die auf die Spielleitung warten. Überarbeite eine davon.`)
      const id = characterIdFrom(e.name, [...Object.keys(gameState.characters), ...c.characters.keys()])
      return ok({ type: 'character/submitted', character: id, owner: gm ? null : actor.id, ownerName: actor.name, creation: e })
    }
    case 'return_character': {
      const no = gmOnly()
      if (no) return no
      const f = gameState.characters[b.character]
      if (!f || f.status !== 'submitted') return fail('Nur eingereichte Figuren lassen sich zurückgeben.')
      return ok({ type: 'character/returned', character: f.id, comment: b.comment.trim().slice(0, 1000) })
    }
    case 'release_character': {
      const no = gmOnly()
      if (no) return no
      const f = gameState.characters[b.character]
      if (!f || f.status === 'released') return fail('Diese Figur wartet nicht auf Freigabe.')
      const e: Creation = b.personal ? { ...f.creation, personal: b.personal } : f.creation
      const p = checkCreation(c, e)
      if (p.length) return fail(p.join(' '))
      return ok(
        { type: 'character/released', character: f.id, creation: e, start: startProgress(c, e) },
        { type: 'assignment/set', character: f.id, player: f.owner, playerName: f.ownerName },
      )
    }
    case 'delete_character': {
      const f = character(b.character)
      if (typeof f === 'string') return fail(f)
      if (f.status === 'released' && !gm) return fail('Freigegebene Figuren kann nur die SL löschen.')
      if (gameState.units[`figur:${f.id}`]) return fail('Die Figur kämpft gerade.')
      return ok({ type: 'character/deleted', character: f.id })
    }
    case 'grant_exp': {
      const no = gmOnly()
      if (no) return no
      if (!Number.isFinite(b.amount) || b.amount <= 0 || b.amount > 1000) return fail('EP: 1 bis 1000.')
      const out: GameEvent[] = []
      for (const id of b.characters) {
        const f = gameState.characters[id]
        if (!f || f.status !== 'released') return fail(`Figur ${id} ist nicht freigegeben.`)
        out.push(...progress(c, f, { exp: b.amount }, b.reason?.trim() || 'Meilenstein', rng))
      }
      return out.length ? ok(...out) : fail('Keine Figur gewählt.')
    }
    case 'training': {
      const no = gmOnly() ?? inCamp()
      if (no) return no
      const f = gameState.characters[b.character]
      if (!f || f.status !== 'released') return fail('Diese Figur ist nicht freigegeben.')
      if (!WEAPON_TYPES.includes(b.kind as WeaponType) && !MOVEMENT_RANK_TYPES.includes(b.kind as MovementRankType))
        return fail('Unbekannte Waffen- oder Bewegungsart.')
      if (!Number.isInteger(b.amount) || b.amount < 1 || b.amount > 20) return fail('Training: 1 bis 20 Rang-EP (02 §6: üblich 5–10).')
      return ok(
        ...withLearning(
          c,
          f,
          [{ type: 'character/progress', character: f.id, exp: 0, rankExp: { [b.kind]: b.amount }, classExp: 0, reason: 'Training im Lager' }],
          'Training im Lager',
        ),
      )
    }
    case 'change_class': {
      const no = inCamp()
      if (no) return no
      const f = released(b.character)
      if (typeof f === 'string') return fail(f)
      const k = c.classes.get(b.classId)
      if (!k) return fail('Unbekannte Klasse.')
      if (k.id === f.classId) return fail(`${f.creation.name} ist schon ${k.name}.`)
      const free = classUnlocked(c, f, k.id)
      if (!free.free && !gm) return fail(`${k.name} ist noch nicht freigeschaltet: ${free.reason}.`)
      return ok(...withLearning(c, f, [{ type: 'character/class', character: f.id, classId: k.id, stats: withClassFloor(f.stats, k) }], `wird ${k.name}`))
    }
    case 'unlock_story': {
      const no = gmOnly()
      if (no) return no
      const f = gameState.characters[b.character]
      const k = c.classes.get(b.classId)
      if (!f || !k) return fail('Figur oder Klasse unbekannt.')
      return ok({ type: 'character/story_unlocked', character: f.id, classId: k.id })
    }
    case 'inventory': {
      const no = inCamp()
      if (no) return no
      const f = released(b.character)
      if (typeof f === 'string') return fail(f)
      const inv = [...f.inventory]
      const convoy = [...gameState.konvoi]
      if (b.action === 'equip') {
        const [x] = inv.splice(b.index, 1)
        if (!x) return fail('Diesen Gegenstand gibt es nicht.')
        inv.unshift(x)
      } else if (b.action === 'unequip') {
        if (inv.length <= 1) return fail('Mindestens ein Gegenstand bleibt bei der Figur.')
        const [x] = inv.splice(b.index, 1)
        if (!x) return fail('Diesen Gegenstand gibt es nicht.')
        convoy.push(x)
      } else {
        if (inv.length >= MAX_INVENTORY) return fail(`Höchstens ${MAX_INVENTORY} Gegenstände pro Figur.`)
        const [x] = convoy.splice(b.index, 1)
        if (!x) return fail('Diesen Gegenstand gibt es im Konvoi nicht.')
        inv.push(x)
      }
      return ok({ type: 'character/inventory', character: f.id, inventory: inv, konvoi: convoy })
    }
    case 'give_item': {
      const no = gmOnly()
      if (no) return no
      if (!c.weapons.has(b.item) && !c.items.has(b.item)) return fail('Unbekannter Gegenstand.')
      if (b.character === null) {
        const f = Object.values(gameState.characters).find((x) => x.status === 'released')
        if (!f) return fail('Der Konvoi gehört zur Gruppe; erst muss eine Figur freigegeben sein.')
        return ok({ type: 'character/inventory', character: f.id, inventory: f.inventory, konvoi: [...gameState.konvoi, b.item] })
      }
      const f = gameState.characters[b.character]
      if (!f || f.status !== 'released') return fail('Diese Figur ist nicht freigegeben.')
      if (f.inventory.length >= MAX_INVENTORY)
        return ok({ type: 'character/inventory', character: f.id, inventory: f.inventory, konvoi: [...gameState.konvoi, b.item] })
      return ok({ type: 'character/inventory', character: f.id, inventory: [...f.inventory, b.item], konvoi: gameState.konvoi })
    }
    case 'remove_item': {
      const no = gmOnly()
      if (no) return no
      if (b.character === null) {
        const f = Object.values(gameState.characters).find((x) => x.status === 'released')
        if (!f || !gameState.konvoi[b.index]) return fail('Diesen Gegenstand gibt es im Konvoi nicht.')
        return ok({ type: 'character/inventory', character: f.id, inventory: f.inventory, konvoi: gameState.konvoi.filter((_, i) => i !== b.index) })
      }
      const f = gameState.characters[b.character]
      if (!f || !f.inventory[b.index]) return fail('Diesen Gegenstand gibt es nicht.')
      if (f.inventory.length <= 1) return fail('Mindestens ein Gegenstand bleibt bei der Figur.')
      return ok({ type: 'character/inventory', character: f.id, inventory: f.inventory.filter((_, i) => i !== b.index), konvoi: gameState.konvoi })
    }
    case 'equip_abilities': {
      const no = gm ? null : inCamp()
      if (no) return no
      let name: string
      let g: Slots
      if (isHeir(c, gameState, b.character)) {
        // Heirs (E-115): the GM, or whoever plays the heir
        if (!gm && gameState.assignment[b.character] !== (actor as { id: string }).id) return fail('Das ist nicht deine Figur.')
        const base = c.characters.get(b.character)!
        name = base.name
        g = heirLearned(c, base, gameState.heirSlots?.[b.character])
      } else {
        const f = released(b.character)
        if (typeof f === 'string') return fail(f)
        name = f.creation.name
        g = characterLearned(c, f)
      }
      const abl = b.abilities ?? []
      const art = b.arts ?? []
      if (new Set(abl).size !== abl.length || new Set(art).size !== art.length) return fail('Nichts doppelt ausrüsten.')
      if (abl.length > SLOTS.abilities) return fail(`Höchstens ${SLOTS.abilities} Fähigkeiten.`)
      const maxK = artSlotsOf(
        c.classes.get(isHeir(c, gameState, b.character) ? c.characters.get(b.character)!.path.at(-1)! : gameState.characters[b.character]!.classId),
      )
      if (art.length > maxK) return fail(`Höchstens ${maxK} Kampftechniken.`)
      const foreignA = abl.find((id) => !g.abilities.includes(id))
      if (foreignA) return fail(`${c.abilities.get(foreignA)?.name ?? foreignA} hat ${name} nicht gelernt.`)
      const foreignC = art.find((id) => !g.arts.includes(id))
      if (foreignC) return fail(`${c.combatArts.get(foreignC)?.name ?? foreignC} hat ${name} nicht gelernt.`)
      return ok({ type: 'character/equipped', character: b.character, abilities: abl, arts: art })
    }
    case 'grant_ability': {
      const no = gmOnly()
      if (no) return no
      const heir = isHeir(c, gameState, b.character)
      const f = gameState.characters[b.character]
      if (!heir && (!f || f.status !== 'released')) return fail('Diese Figur ist nicht freigegeben.')
      const known = b.kind === 'art' ? c.combatArts.get(b.id) : c.abilities.get(b.id)
      if (!known) return fail(b.kind === 'art' ? 'Unbekannte Kampftechnik.' : 'Unbekannte Fähigkeit.')
      if (b.kind === 'ability' && (known as { source: string }).source === 'class') return fail('Klassenfähigkeiten kommen mit der Klasse.')
      const ev: GameEvent = { type: 'character/granted', character: b.character, kind: b.kind, id: b.id, revoke: !!b.revoke }
      if (heir) return ok(...grantToHeir(c, gameState, b.character, ev))
      return ok(...(b.revoke ? [ev] : withLearning(c, f!, [ev], 'von der SL verliehen')))
    }
  }
}

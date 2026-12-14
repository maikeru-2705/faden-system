/** Events of a fight: movement, attacks, healing, phases, statuses, items and objects on the map. */
import type { GameEvent } from '../events.ts'
import { LEGACY_CLOUD } from '@faden/content'
import { type GameState, type UnitState } from '../state.ts'
import { withUnit, rememberAction, countersAfter } from './helpers.ts'
import { afterPhaseEnd } from '../statuses.ts'

const TYPES = new Set<GameEvent['type']>([
  'unit/moved',
  'unit/withdrawn',
  'unit/relocated',
  'unit/rest',
  'unit/status',
  'unit/weapon',
  'combat',
  'healing',
  'roused',
  'waited',
  'phase/changed',
  'unit/appeared',
  'gm/unit',
  'barrier/hit',
  'barrier/opened',
  'gambit/announced',
  'gambit/announcement_cleared',
  'aura/rolled',
  'phase/effects',
  'action/effect',
  'plugin/effects',
  'reinforcement/arrived',
  'item/used',
  'unit/swapped',
  'unit/rescued',
  'unit/dropped',
  'object/opened',
  'unit/item',
  'action/used',
])
export type CombatEvent = Extract<
  GameEvent,
  {
    type:
      | 'unit/moved'
      | 'unit/withdrawn'
      | 'unit/relocated'
      | 'unit/rest'
      | 'unit/status'
      | 'unit/weapon'
      | 'combat'
      | 'healing'
      | 'roused'
      | 'waited'
      | 'phase/changed'
      | 'unit/appeared'
      | 'gm/unit'
      | 'barrier/hit'
      | 'barrier/opened'
      | 'gambit/announced'
      | 'gambit/announcement_cleared'
      | 'aura/rolled'
      | 'phase/effects'
      | 'action/effect'
      | 'plugin/effects'
      | 'reinforcement/arrived'
      | 'item/used'
      | 'unit/swapped'
      | 'unit/rescued'
      | 'unit/dropped'
      | 'object/opened'
      | 'unit/item'
      | 'action/used'
  }
>
export const isCombatEvent = (ev: GameEvent): ev is CombatEvent => TYPES.has(ev.type)

/** `s` already has the next sequence number. */
export function applyCombatEvent(s: GameState, ev: CombatEvent): GameState {
  switch (ev.type) {
    case 'unit/moved':
      // After the action: remaining movement (Canto) used up
      return withUnit(s, ev.id, (e) => ({
        ...e,
        x: ev.x,
        y: ev.y,
        hasMoved: true,
        moved: e.moved + ev.cost,
        before: !e.hasMoved && !e.hasActed && !ev.final ? [e.x, e.y] : null,
        ...(e.hasActed ? { rest: 0 } : {}),
      }))
    case 'unit/withdrawn':
      return withUnit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y, hasMoved: false, moved: 0, before: null }))
    case 'unit/relocated': {
      let next = withUnit(s, ev.from, (e) => ({ ...e, hasActed: true, actions: rememberAction(e, 'keine'), before: null }))
      for (const f of ev.tiles) next = withUnit(next, f.id, (e) => ({ ...e, x: f.x, y: f.y, before: null }))
      return next
    }
    case 'unit/rest':
      return withUnit(s, ev.id, (e) => ({ ...e, rest: ev.rest }))
    case 'unit/status':
      return withUnit(s, ev.id, (e) => ({ ...e, statuses: ev.statuses, ...countersAfter(e, ev) }))
    case 'unit/weapon':
      return withUnit(s, ev.id, (e) => ({ ...e, weapon: ev.weapon }))
    case 'combat': {
      let next = withUnit(s, ev.attacker, (e) => ({
        ...e,
        hasActed: true,
        actions: rememberAction(e, ev.art ? `kunst:${ev.art}` : `waffe:${ev.weapon}`),
        durability: ev.durability ? { ...e.durability, [ev.weapon]: Math.max(0, (e.durability[ev.weapon] ?? 0) - ev.durability) } : e.durability,
      }))
      for (const f of ev.follow) {
        next = withUnit(next, f.id, (e) => ({
          ...e,
          hp: f.hp,
          downed: f.downed ?? e.downed,
          ...(f.fallen ? { active: false, status: 'fallen' as const } : {}),
          ...countersAfter(e, f),
          ...(f.statuses ? { statuses: f.statuses } : {}),
          ...(f.x !== undefined && f.y !== undefined ? { x: f.x, y: f.y } : {}),
        }))
      }
      // Count victories (E-123): whoever falls to 0 HP in the fight counts for the other side of the fight
      for (const f of ev.follow) {
        const before = s.units[f.id]
        if (!before || before.hp <= 0 || f.hp > 0) continue
        const winner = f.id === ev.attacker ? ev.defender : f.id === ev.defender ? ev.attacker : null
        if (winner) next = withUnit(next, winner, (e) => ({ ...e, victories: (e.victories ?? 0) + 1 }))
      }
      return next
    }
    case 'healing': {
      const next = withUnit(s, ev.from, (e) => ({
        ...e,
        hasActed: true,
        actions: rememberAction(e, 'keine'),
        ...(ev.selfHpAfter !== undefined ? { hp: ev.selfHpAfter } : {}),
        ...(ev.consumption ? { durability: { ...e.durability, [ev.staff]: Math.max(0, (e.durability[ev.staff] ?? 0) - ev.consumption) } } : {}),
      }))
      return withUnit(next, ev.target, (e) => ({
        ...e,
        hp: ev.hpAfter,
        ...(ev.standsUp ? { downed: null, stoodUpUsed: true, hasActed: true } : {}),
      }))
    }
    case 'roused': {
      const next = withUnit(s, ev.from, (e) => ({ ...e, hasActed: true, actions: rememberAction(e, 'keine') }))
      return withUnit(next, ev.target, (e) => ({ ...e, ...countersAfter(e, { ...ev, torpor: ev.torporAfter }) }))
    }
    case 'waited':
      return withUnit(s, ev.id, (e) => ({ ...e, hasActed: true, actions: rememberAction(e, 'keine') }))
    case 'phase/changed': {
      const units: Record<string, UnitState> = {}
      for (const e of Object.values(s.units)) {
        // Statuses that expire with the ending phase drop out; remaining movement lapses
        const statuses = afterPhaseEnd(e.statuses, s.round, s.phase)
        const base = { ...e, ...(statuses !== e.statuses ? { statuses } : {}), ...(e.rest ? { rest: 0 } : {}) }
        units[e.id] =
          e.side === ev.phase ? { ...base, hasMoved: false, hasActed: false, moved: 0, ...(e.turnsPerPhase ? { turnsLeft: e.turnsPerPhase - 1 } : {}) } : base
      }
      for (const b of ev.downed) {
        const e = units[b.id]
        if (e) units[b.id] = { ...e, downed: b.downedState, ...countersAfter(e, b), active: b.active, status: b.status }
      }
      // Crystal clouds dissolve after their last round
      const clouds = s.clouds?.filter((w) => w.untilRound >= ev.round)
      return { ...s, phase: ev.phase, round: ev.round, units, ...(s.clouds ? { clouds } : {}) }
    }
    case 'unit/appeared': {
      return { ...s, units: { ...s.units, [ev.unit.id]: ev.unit } }
    }
    case 'gm/unit':
      return withUnit(s, ev.id, (e) => {
        const { torpor, ...patch } = ev.patch
        return {
          ...e,
          ...patch,
          ...countersAfter(e, { torpor, ...(patch.counters ? { counters: patch.counters } : {}) }),
          ...(patch.x !== undefined || patch.y !== undefined ? { before: null } : {}),
        }
      })
    case 'barrier/hit':
      return withUnit(s, ev.id, (e) => (e.barrier ? { ...e, barrier: { ...e.barrier, circles: ev.circles, points: ev.points } } : e))
    case 'barrier/opened':
      return withUnit(s, ev.id, (e) => (e.barrier ? { ...e, barrier: { ...e.barrier, sealed: false } } : e))
    case 'gambit/announced':
      return { ...s, announcements: [...(s.announcements ?? []), ev.announcement] }
    case 'gambit/announcement_cleared':
      return { ...s, announcements: (s.announcements ?? []).filter((a) => a.id !== ev.id) }
    case 'aura/rolled': {
      let next = s
      for (const w of ev.rolls) next = withUnit(next, w.id, (e) => ({ ...e, auraActive: w.active }))
      return next
    }
    case 'phase/effects': {
      let next = s
      for (const a of ev.changes)
        next = withUnit(next, a.id, (e) => ({
          ...e,
          hp: a.hp,
          ...countersAfter(e, a),
          ...(a.downed ? { downed: a.downed } : {}),
          ...(a.fallen ? { active: false, status: 'fallen' as const } : {}),
        }))
      return next
    }
    case 'action/effect': {
      // Whoever casts has acted; count the use (E-97). Then the changes (also to themselves).
      let next = withUnit(s, ev.from, (e) => ({
        ...e,
        hasActed: true,
        actions: rememberAction(e, 'keine'),
        uses: { ...e.uses, [ev.ability]: { count: (e.uses?.[ev.ability]?.count ?? 0) + 1, round: s.round } },
      }))
      for (const a of ev.changes) {
        const { id, torpor, ...rest } = a
        next = withUnit(next, id, (e) => ({ ...e, ...rest, ...countersAfter(e, { torpor, ...(rest.counters ? { counters: rest.counters } : {}) }) }))
      }
      // Clouds stored before they carried counter, hit and name are Faden's crystal clouds
      return ev.cloud ? { ...next, clouds: [...(next.clouds ?? []), { ...LEGACY_CLOUD, ...ev.cloud }] } : next
    }
    case 'plugin/effects': {
      let next = ev.from ? withUnit(s, ev.from, (e) => ({ ...e, hasActed: true, actions: rememberAction(e, 'keine'), before: null })) : s
      for (const { id, ...rest } of ev.changes) next = withUnit(next, id, (e) => ({ ...e, ...rest }))
      return next
    }
    case 'reinforcement/arrived': {
      let next = s
      for (const a of ev.units)
        next = withUnit(next, a.id, (e) => ({ ...e, active: true, status: 'ready', x: a.x, y: a.y, hasMoved: false, hasActed: false, moved: 0 }))
      return next
    }
    case 'item/used': {
      let next = withUnit(s, ev.from, (e) => {
        const charges = { ...(e.charges ?? {}), [ev.item]: ev.rest }
        let inventory = e.inventory ?? []
        if (ev.rest <= 0) {
          const i = inventory.indexOf(ev.item)
          inventory = inventory.filter((_, j) => j !== i)
          delete charges[ev.item]
        }
        return { ...e, inventory, charges, hasActed: true, actions: rememberAction(e, 'keine') }
      })
      next = withUnit(next, ev.target, (e) => ({
        ...e,
        hp: ev.hpAfter,
        ...countersAfter(e, { ...ev, torpor: ev.torporAfter }),
        ...(ev.standsUp ? { downed: null, stoodUpUsed: true, hasActed: true } : {}),
      }))
      return next
    }
    case 'unit/swapped': {
      // After swapping, the move can no longer be undone
      const next = withUnit(s, ev.a, (e) => ({ ...e, inventory: ev.inventoryA, charges: ev.chargesA, weapon: ev.weaponA, before: null }))
      return withUnit(next, ev.b, (e) => ({ ...e, inventory: ev.inventoryB, charges: ev.chargesB, weapon: ev.weaponB, before: null }))
    }
    case 'unit/rescued': {
      const next = withUnit(s, ev.from, (e) => ({ ...e, carries: ev.target, hasActed: true, actions: rememberAction(e, 'keine') }))
      return withUnit(next, ev.target, (e) => ({ ...e, active: false, carriedBy: ev.from }))
    }
    case 'unit/dropped': {
      const next = withUnit(s, ev.from, (e) => ({ ...e, carries: null, ...(ev.action ? { hasActed: true, actions: rememberAction(e, 'keine') } : {}) }))
      return withUnit(next, ev.target, (e) => ({ ...e, active: true, carriedBy: null, x: ev.x, y: ev.y }))
    }
    case 'object/opened': {
      let next: GameState = { ...s, opened: [...s.opened, `${ev.x},${ev.y}`] }
      next = withUnit(next, ev.from, (e) => {
        let inventory = e.inventory ?? []
        const charges = { ...(e.charges ?? {}) }
        if (ev.used) {
          charges[ev.used.item] = ev.used.rest
          if (ev.used.rest <= 0) {
            const i = inventory.indexOf(ev.used.item)
            inventory = inventory.filter((_, j) => j !== i)
            delete charges[ev.used.item]
          }
        }
        if (ev.item && ev.into === 'inventory') inventory = [...inventory, ev.item]
        return { ...e, inventory, charges, hasActed: true, actions: rememberAction(e, 'keine') }
      })
      if (ev.item && ev.into === 'konvoi') next = { ...next, konvoi: [...next.konvoi, ev.item] }
      return next
    }
    case 'unit/item':
      return withUnit(s, ev.id, (e) => ({
        ...e,
        inventory: [...(e.inventory ?? []), ev.item],
        charges: ev.charges ? { ...(e.charges ?? {}), [ev.item]: ev.charges } : e.charges,
        durability: ev.charges ? e.durability : { ...e.durability, [ev.item]: e.durability[ev.item] ?? 0 },
      }))
    case 'action/used':
      // Count the use (E-97); used up = it was the unit's action
      return withUnit(s, ev.from, (e) => ({
        ...e,
        ...(ev.used ? { hasActed: true, actions: rememberAction(e, `aktion:${ev.ability}`) } : {}),
        uses: { ...e.uses, [ev.ability]: { count: (e.uses?.[ev.ability]?.count ?? 0) + 1, round: s.round } },
      }))
  }
}

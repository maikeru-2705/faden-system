/** Events of a fight: movement, attacks, healing, phases, statuses, items and objects on the map. */
import type { GameEvent } from '../events.ts'
import { type GameState, type UnitState } from '../state.ts'
import { withUnit, rememberAction } from './helpers.ts'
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
      // Nach der Aktion: Restbewegung (Canto) verbraucht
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
      return withUnit(s, ev.id, (e) => ({ ...e, statuses: ev.statuses, ...(ev.torpor !== undefined ? { torpor: ev.torpor } : {}) }))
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
          ...(f.torpor !== undefined ? { torpor: f.torpor } : {}),
          ...(f.statuses ? { statuses: f.statuses } : {}),
          ...(f.x !== undefined && f.y !== undefined ? { x: f.x, y: f.y } : {}),
        }))
      }
      // Siege zählen (E-123): wer im Kampf auf 0 HP fällt, zählt für die andere Seite des Kampfs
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
      return withUnit(next, ev.target, (e) => ({ ...e, torpor: ev.torporAfter }))
    }
    case 'waited':
      return withUnit(s, ev.id, (e) => ({ ...e, hasActed: true, actions: rememberAction(e, 'keine') }))
    case 'phase/changed': {
      const units: Record<string, UnitState> = {}
      for (const e of Object.values(s.units)) {
        // Zustände, die mit der endenden Phase auslaufen, fallen weg; Restbewegung verfällt
        const statuses = afterPhaseEnd(e.statuses, s.round, s.phase)
        const base = { ...e, ...(statuses !== e.statuses ? { statuses: statuses } : {}), ...(e.rest ? { rest: 0 } : {}) }
        units[e.id] =
          e.side === ev.phase ? { ...base, hasMoved: false, hasActed: false, moved: 0, ...(e.turnsPerPhase ? { turnsLeft: e.turnsPerPhase - 1 } : {}) } : base
      }
      for (const b of ev.downed) {
        const e = units[b.id]
        if (e) units[b.id] = { ...e, downed: b.downedState, torpor: b.torpor, active: b.active, status: b.status }
      }
      // Kristallwolken lösen sich nach ihrer letzten Runde auf
      const clouds = s.clouds?.filter((w) => w.untilRound >= ev.round)
      return { ...s, phase: ev.phase, round: ev.round, units: units, ...(s.clouds ? { clouds: clouds } : {}) }
    }
    case 'unit/appeared': {
      return { ...s, units: { ...s.units, [ev.unit.id]: ev.unit } }
    }
    case 'gm/unit':
      return withUnit(s, ev.id, (e) => ({ ...e, ...ev.patch, ...(ev.patch.x !== undefined || ev.patch.y !== undefined ? { before: null } : {}) }))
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
          torpor: a.torpor,
          ...(a.downed ? { downed: a.downed } : {}),
          ...(a.fallen ? { active: false, status: 'fallen' as const } : {}),
        }))
      return next
    }
    case 'action/effect': {
      // Wer wirkt, hat gehandelt; Nutzung zählen (E-97). Danach die Änderungen (auch an sich selbst).
      let next = withUnit(s, ev.from, (e) => ({
        ...e,
        hasActed: true,
        actions: rememberAction(e, 'keine'),
        uses: { ...e.uses, [ev.ability]: { count: (e.uses?.[ev.ability]?.count ?? 0) + 1, round: s.round } },
      }))
      for (const a of ev.changes) {
        const { id, ...rest } = a
        next = withUnit(next, id, (e) => ({ ...e, ...rest }))
      }
      return ev.cloud ? { ...next, clouds: [...(next.clouds ?? []), ev.cloud] } : next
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
        return { ...e, inventory: inventory, charges: charges, hasActed: true, actions: rememberAction(e, 'keine') }
      })
      next = withUnit(next, ev.target, (e) => ({
        ...e,
        hp: ev.hpAfter,
        torpor: ev.torporAfter,
        ...(ev.standsUp ? { downed: null, stoodUpUsed: true, hasActed: true } : {}),
      }))
      return next
    }
    case 'unit/swapped': {
      // Nach dem Tauschen lässt sich der Zug nicht mehr zurücknehmen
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
        return { ...e, inventory: inventory, charges: charges, hasActed: true, actions: rememberAction(e, 'keine') }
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
      // Nutzung zählen (E-97); verbraucht = es war die Aktion der Einheit
      return withUnit(s, ev.from, (e) => ({
        ...e,
        ...(ev.used ? { hasActed: true, actions: rememberAction(e, `aktion:${ev.ability}`) } : {}),
        uses: { ...e.uses, [ev.ability]: { count: (e.uses?.[ev.ability]?.count ?? 0) + 1, round: s.round } },
      }))
  }
}

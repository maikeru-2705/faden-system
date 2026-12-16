/**
 * Gold, loot and shops. Gold belongs to each character. Prices are on items and weapons (`price`); a shop buys
 * back at half. Loot waits in a pool until someone claims it; a shop is opened by the GM, typically in camp.
 */
import type { Content } from '@faden/content'
import type { GameEvent } from './events.ts'
import type { GameState } from './state.ts'
import { MAX_INVENTORY } from './characters/commands.ts'

export const GOLD_MAX = 99_999
export const LOOT_POOL_MAX = 60

export const priceOf = (c: Content, id: string): number | null => c.items.get(id)?.price ?? c.weapons.get(id)?.price ?? null
export const sellPriceOf = (c: Content, id: string): number | null => {
  const p = priceOf(c, id)
  return p === null ? null : Math.floor(p / 2)
}
export const nameOfThing = (c: Content, id: string) => c.items.get(id)?.name ?? c.weapons.get(id)?.name ?? id
export const goldOf = (gameState: GameState, character: string) => gameState.characters[character]?.gold ?? 0

/** The inventory event that puts `item` with a character, or into the convoy when their pack is full. */
export function receive(gameState: GameState, character: string, item: string): GameEvent {
  const f = gameState.characters[character]!
  return f.inventory.length >= MAX_INVENTORY
    ? { type: 'character/inventory', character, inventory: f.inventory, konvoi: [...gameState.konvoi, item] }
    : { type: 'character/inventory', character, inventory: [...f.inventory, item], konvoi: gameState.konvoi }
}

/** What an encounter pays out when it is won: gold for every released character, loot into the pool. */
export function rewardEvents(c: Content, gameState: GameState): GameEvent[] {
  const reward = gameState.encounter ? c.encounters.get(gameState.encounter)?.reward : undefined
  if (!reward || gameState.outcome?.kind !== 'victory') return []
  const out: GameEvent[] = []
  if (reward.gold)
    for (const f of Object.values(gameState.characters))
      if (f.status === 'released') out.push({ type: 'gold/changed', character: f.id, delta: reward.gold, reason: 'Belohnung' })
  if (reward.loot.length) out.push({ type: 'loot/added', items: reward.loot })
  return out
}

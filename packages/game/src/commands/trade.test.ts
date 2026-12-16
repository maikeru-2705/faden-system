import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { loadContentFiles } from '@faden/content/contentFiles'
import { coreData, loadContent, withOwnContent } from '@faden/content'
import { apply, executeCommand, emptyCreation, emptyState, goldOf, type GameState } from '../index.ts'
import { type Actor } from '../result.ts'
import { type Command } from './types.ts'

const files = loadContentFiles()
const base = loadContent(withOwnContent(coreData(['faden']), files))
const [item, weapon] = [[...base.items.keys()][0]!, [...base.weapons.values()].find((w) => !w.natural && !w.spell)!.id]
const c = base
// Prices for the test: one item and one weapon are for sale, nothing else
for (const i of c.items.values()) (i as { price?: number }).price = i.id === item ? 40 : undefined
for (const w of c.weapons.values()) (w as { price?: number }).price = w.id === weapon ? 100 : undefined

const GM: Actor = { role: 'gm', name: 'Spielleitung' }
const PIA: Actor = { role: 'player', id: 'p1', name: 'Pia' }
const OTTO: Actor = { role: 'player', id: 'p2', name: 'Otto' }

const draft = (name: string): Command => ({
  type: 'submit_character',
  creation: {
    ...emptyCreation(c),
    name,
    points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
    personal: 'ruhige_hand',
    talents: ['sword', 'bow'],
  },
})

/** Ana (Pia's, 60 gold) and Ben (Otto's, no gold), both released through the normal flow. */
function table() {
  let state: GameState = emptyState()
  const run = (a: Actor, b: Command) => {
    const r = executeCommand(c, state, a, b, seededRng(1))
    if (r.ok) for (const e of r.events) state = apply(state, e)
    return r
  }
  for (const [who, name] of [
    [PIA, 'Ana'],
    [OTTO, 'Ben'],
  ] as const) {
    run(who, draft(name))
    run(GM, { type: 'release_character', character: Object.keys(state.characters).at(-1)! })
  }
  const [ana, ben] = Object.keys(state.characters)
  const ids = { ana: ana!, ben: ben! }
  run(GM, { type: 'grant_gold', character: ids.ana, amount: 60 })
  return {
    run,
    ids,
    get state() {
      return state
    },
  }
}

describe('gold and loot', () => {
  it('the GM hands out gold to one or to all; it never drops below 0', () => {
    const t = table()
    expect(t.run(PIA, { type: 'grant_gold', character: t.ids.ana, amount: 5 })).toMatchObject({ ok: false })
    t.run(GM, { type: 'grant_gold', character: null, amount: 25 })
    expect([goldOf(t.state, t.ids.ana), goldOf(t.state, t.ids.ben)]).toEqual([85, 25])
    t.run(GM, { type: 'grant_gold', character: t.ids.ben, amount: -500 })
    expect(goldOf(t.state, t.ids.ben)).toBe(0)
  })
  it('loot goes into a pool; a player claims it only for their own character; a full pack sends it to the convoy', () => {
    const t = table()
    t.run(GM, { type: 'add_loot', items: [item, item] })
    expect(t.state.loot).toHaveLength(2)
    expect(t.run(PIA, { type: 'claim_loot', index: 0, character: t.ids.ben })).toMatchObject({ ok: false })
    expect(t.run(PIA, { type: 'claim_loot', index: 0, character: t.ids.ana }).ok).toBe(true)
    expect(t.state.characters[t.ids.ana]!.inventory).toEqual(['eisenschwert', item])
    expect(t.state.loot).toHaveLength(1)
    t.run(GM, { type: 'grant_gold', character: null, amount: 1 })
    const full = { ...t.state.characters[t.ids.ben]!, inventory: ['a', 'b', 'c', 'd', 'e'] }
    const s = { ...t.state, characters: { ...t.state.characters, [t.ids.ben]: full } }
    const r = executeCommand(c, s, OTTO, { type: 'claim_loot', index: 0, character: t.ids.ben }, seededRng(1))
    expect(r.ok && r.events.some((e) => e.type === 'character/inventory' && e.konvoi.includes(item))).toBe(true)
  })
})

describe('shop', () => {
  const open = (t: ReturnType<typeof table>) => t.run(GM, { type: 'open_shop', name: 'Händler', stock: [{ item, count: 1 }, { item: weapon }] })
  it('only things with a price can be sold; the GM opens and closes it', () => {
    const t = table()
    expect(t.run(PIA, { type: 'open_shop', name: 'x', stock: [{ item }] })).toMatchObject({ ok: false })
    const noPrice = [...c.items.keys()].find((i) => i !== item)
    if (noPrice) expect(t.run(GM, { type: 'open_shop', name: 'x', stock: [{ item: noPrice }] })).toMatchObject({ ok: false })
    expect(open(t).ok).toBe(true)
    expect(t.run(GM, { type: 'close_shop' }).ok).toBe(true)
    expect(t.state.shop).toBeNull()
  })
  it('buying costs the price, needs the gold, uses up limited stock, and only for own characters', () => {
    const t = table()
    expect(t.run(PIA, { type: 'buy', character: t.ids.ana, item })).toMatchObject({ ok: false })
    open(t)
    expect(t.run(OTTO, { type: 'buy', character: t.ids.ana, item })).toMatchObject({ ok: false })
    expect(t.run(OTTO, { type: 'buy', character: t.ids.ben, item })).toMatchObject({ ok: false, error: expect.stringContaining('Zu wenig Gold') })
    expect(t.run(PIA, { type: 'buy', character: t.ids.ana, item }).ok).toBe(true)
    expect(goldOf(t.state, t.ids.ana)).toBe(20)
    expect(t.state.characters[t.ids.ana]!.inventory).toContain(item)
    expect(t.run(PIA, { type: 'buy', character: t.ids.ana, item })).toMatchObject({ ok: false })
    expect(t.run(PIA, { type: 'buy', character: t.ids.ana, item: weapon })).toMatchObject({ ok: false })
  })
  it('selling pays half; the last weapon stays; things without price are refused', () => {
    const t = table()
    open(t)
    t.run(GM, { type: 'give_item', character: t.ids.ana, item })
    const at = t.state.characters[t.ids.ana]!.inventory.indexOf(item)
    t.run(PIA, { type: 'sell', character: t.ids.ana, index: at })
    expect(goldOf(t.state, t.ids.ana)).toBe(80)
    expect(t.state.characters[t.ids.ana]!.inventory).not.toContain(item)
    expect(t.run(PIA, { type: 'sell', character: t.ids.ana, index: 0 })).toMatchObject({ ok: false })
  })
})

describe('encounter reward', () => {
  it('pays every released character and fills the loot pool, on victory only', async () => {
    const { rewardEvents } = await import('../index.ts')
    const t = table()
    const enc = [...c.encounters.values()][0]!
    expect(enc).toBeDefined()
    ;(enc as { reward?: unknown }).reward = { gold: 30, loot: [item] }
    const running = { ...t.state, encounter: enc.id }
    expect(rewardEvents(c, { ...running, outcome: { kind: 'defeat' } })).toEqual([])
    const events = rewardEvents(c, { ...running, outcome: { kind: 'victory' } })
    expect(events.filter((e) => e.type === 'gold/changed')).toHaveLength(2)
    expect(events.at(-1)).toEqual({ type: 'loot/added', items: [item] })
  })
})

describe('camp', () => {
  it('making camp opens it for everyone; only the GM breaks it; a fight ends it', () => {
    const t = table()
    expect(t.state.camp).toBeUndefined()
    t.run(GM, { type: 'make_camp' })
    expect(t.state.camp).toBe(true)
    expect(t.run(PIA, { type: 'break_camp' })).toMatchObject({ ok: false })
    expect(t.run(GM, { type: 'break_camp' }).ok).toBe(true)
    expect(t.state.camp).toBe(false)
    expect(t.run(GM, { type: 'break_camp' })).toMatchObject({ ok: false })
  })
})

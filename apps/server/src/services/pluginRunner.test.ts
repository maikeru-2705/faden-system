import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import type { Plugin } from '@faden/content'
import type { RuleContext } from '@faden/game'
import { PluginRunner, checkScript } from './pluginRunner.ts'
import { Database } from '../db/index.ts'
import { C, createTestApp, writeFixtureContent } from '../test-utils.ts'

const plugin = (rules: string): Plugin => ({ id: 'eigen_t', name: 'Test', version: '1', description: '', content: {}, rules })
const CTX: RuleContext = {
  hook: 'phaseStart',
  round: 1,
  phase: 'player',
  unit: 'a',
  units: [
    {
      id: 'a',
      name: 'A',
      side: 'player',
      x: 0,
      y: 0,
      hp: 10,
      maxHp: 20,
      active: true,
      downed: false,
      hasActed: false,
      counters: {},
      statuses: [],
      source: 'ysolde',
    },
    {
      id: 'b',
      name: 'B',
      side: 'enemy',
      x: 1,
      y: 0,
      hp: 10,
      maxHp: 10,
      active: true,
      downed: false,
      hasActed: false,
      counters: {},
      statuses: [],
      source: 'treibender',
    },
  ],
}
const runner = (rules: string) => {
  const r = new PluginRunner()
  r.update({ packs: ['eigen_t'], ownPlugins: [plugin(rules)] })
  return r
}

describe('rule scripts in the sandbox', () => {
  it('a hook returns effects built with faden.*; actions are listed', () => {
    const r = runner(`
      faden.on('phaseStart', (ctx) => ctx.units.filter((u) => u.side === 'enemy').map((u) => faden.damage(u, 2)))
      faden.action({ id: 'rally', name: 'Sammeln', targets: 'ally', range: [1, 2], side: 'player', run: (ctx) => [faden.heal(ctx.self, 5), faden.message('Auf!')] })
    `)
    expect(r.hook('phaseStart', CTX, seededRng(1))).toEqual([{ plugin: 'eigen_t', effects: [{ type: 'damage', unit: 'b', amount: 2 }] }])
    expect(r.actions()).toEqual([{ plugin: 'eigen_t', id: 'rally', name: 'Sammeln', description: '', targets: 'ally', range: [1, 2], side: 'player' }])
    expect(r.action('eigen_t', 'rally', CTX, seededRng(1))).toEqual({
      effects: [
        { type: 'heal', unit: 'a', amount: 5 },
        { type: 'message', text: 'Auf!' },
      ],
    })
    expect(r.action('eigen_t', 'rally', { ...CTX, unit: 'b' }, seededRng(1))).toEqual({ error: 'Sammeln: nur für die Spielerseite.' })
    r.dispose()
  })

  it('an endless loop is stopped, and the next call works again', () => {
    const r = runner(`let n = 0; faden.on('phaseStart', () => { n++; if (n === 1) for (;;) {} ; return [] })`)
    expect(r.hook('phaseStart', CTX, seededRng(1))[0]!.error).toMatch(/Zeit überschritten/)
    expect(r.hook('phaseStart', CTX, seededRng(1))).toEqual([{ plugin: 'eigen_t', effects: [] }])
    r.dispose()
  })

  it('a memory bomb is stopped; the scripts run again afterwards', () => {
    const r = runner(`
      faden.on('phaseStart', () => { const a = []; for (;;) a.push(new Array(100000).fill(1)) })
      faden.action({ id: 'ping', name: 'Ping', run: () => [faden.message('pong')] })
    `)
    // Either QuickJS runs out of memory or the server stops waiting and ends the worker; either way the call fails
    expect(r.hook('phaseStart', CTX, seededRng(1))[0]!.error).toMatch(/out of memory|Zeit überschritten/)
    // The plugin was set up again and answers
    expect(r.action('eigen_t', 'ping', CTX, seededRng(1))).toEqual({ effects: [{ type: 'message', text: 'pong' }] })
    r.dispose()
  }, 30_000)

  it('there is no way out: no modules, process, network, clock or host objects', () => {
    const r = runner(
      `faden.on('phaseStart', () => [faden.message([typeof require, typeof process, typeof fetch, typeof Date, typeof XMLHttpRequest, typeof std, typeof os, typeof WebAssembly].join(','))])`,
    )
    expect(r.hook('phaseStart', CTX, seededRng(1))[0]!.effects).toEqual([
      { type: 'message', text: 'undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined' },
    ])
    expect(checkScript(plugin(`import fs from 'fs'`))).toMatchObject({ ok: false })
    expect(checkScript(plugin(`const x = (`))).toMatchObject({ ok: false, error: expect.stringContaining('SyntaxError') })
    // The context is a frozen copy: a script cannot change the engine's state directly
    const r2 = runner(
      `faden.on('phaseStart', (ctx) => { ctx.units[0].hp = 1; ctx.units[0].counters.x = 1; return [faden.message(ctx.units[0].hp + '/' + ctx.units[0].counters.x)] })`,
    )
    expect(r2.hook('phaseStart', CTX, seededRng(1))[0]!.effects).toEqual([{ type: 'message', text: '10/undefined' }])
    expect(CTX.units[0]!.hp).toBe(10)
    r.dispose()
    r2.dispose()
  })

  it('randomness comes from the engine: the same seed gives the same result', () => {
    const r = runner(`faden.on('phaseStart', (ctx) => [faden.message(ctx.roll(100) + '/' + Math.floor(Math.random() * 1000))])`)
    const a = r.hook('phaseStart', CTX, seededRng(42))
    const b = r.hook('phaseStart', CTX, seededRng(42))
    const other = r.hook('phaseStart', CTX, seededRng(7))
    expect(a).toEqual(b)
    expect(a).not.toEqual(other)
    r.dispose()
  })

  it('a script that does not load is reported, the others still run', () => {
    const r = new PluginRunner()
    r.update({
      packs: ['eigen_t', 'eigen_bad'],
      ownPlugins: [plugin(`faden.on('phaseStart', () => [])`), { ...plugin(`faden.on('nie', () => [])`), id: 'eigen_bad' }],
    })
    expect(r.errors.get('eigen_bad')).toContain('Unbekannter Zeitpunkt')
    expect(r.hook('phaseStart', CTX, seededRng(1))).toEqual([{ plugin: 'eigen_t', effects: [] }])
    r.dispose()
  })
})

describe('rule scripts in a campaign', () => {
  it('a switched-on plugin with a script acts in the game; clients learn its actions', async () => {
    const db = new Database(':memory:')
    writeFixtureContent(db)
    const t = await createTestApp({ db })
    const cookie = await t.gmCookie()
    const MORALE = {
      name: 'Moral',
      version: '1',
      content: { counters: [{ id: 'morale', name: 'Moral', max: 3, rouse: 0, levels: [{ at: 3, out: true, short: 'flieht' }] }] },
      rules: `
        faden.on('encounterStart', (ctx) => ctx.units.filter((u) => u.side === 'enemy').map((u) => faden.setCounter(u, 'morale', 1)))
        faden.action({ id: 'rally', name: 'Sammeln', run: (ctx) => [faden.message(ctx.self.name + ' ruft zum Sammeln.')] })
      `,
    }
    expect((await t.app.inject({ method: 'PUT', url: `${C}/gm/plugins/eigen_moral`, headers: { cookie }, payload: MORALE })).statusCode).toBe(200)
    expect((await t.app.inject({ method: 'PUT', url: `${C}/gm/rules`, headers: { cookie }, payload: { packs: ['faden', 'eigen_moral'] } })).statusCode).toBe(
      200,
    )
    const rt = t.campaign
    expect(rt.contentFor({ role: 'gm', id: null, name: 'SL' }).pluginActions).toEqual([
      { plugin: 'eigen_moral', id: 'rally', name: 'Sammeln', description: '', targets: 'self', range: [0, 0] },
    ])
    const GM = { role: 'gm', name: 'SL' } as const
    const encounter = [...rt.store.content.encounters.keys()][0]!
    const started = rt.session.run(rt.store.content, GM, { type: 'start_encounter', encounter }, 'SL', rt.rules())
    expect(started.ok).toBe(true)
    const enemy = Object.values(rt.session.state.units).find((e) => e.side === 'enemy' && e.active)!
    expect(enemy.counters).toEqual({ morale: 1 })
    expect(rt.session.events.some((e) => e.event.type === 'plugin/effects')).toBe(true)
  })
})

describe('checking a script for the editor', () => {
  it('errors name the line of the plugin script', () => {
    const p = (rules: string): Plugin => ({ id: 'eigen_t', name: 'Test', version: '1', description: '', content: {}, rules })
    expect(checkScript(p(`faden.on('phaseStart', () => [])\nconst x = (`))).toMatchObject({ ok: false, error: expect.stringMatching(/SyntaxError.*Zeile 2/) })
    expect(checkScript(p(`\n\nnotDefined()`))).toMatchObject({ ok: false, error: expect.stringMatching(/ReferenceError.*Zeile 3/) })
    expect(checkScript(p(`faden.action({ id: 'go', name: 'Los', run: () => [] })`))).toMatchObject({
      ok: true,
      actions: [expect.objectContaining({ id: 'go' })],
    })
  })
})

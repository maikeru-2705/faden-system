/**
 * Characterization tests for known problems from the refactoring audit.
 *
 * Every test describes the CORRECT behavior. Tests marked `it.fails` document a confirmed bug: they pass
 * as long as the bug is there. When a fix lands, the test starts failing; then turn it into a plain `it`.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Database } from './db/index.ts'
import { migrateContentFiles } from './services/contentFolderImport.ts'
import { C, startTestServer, type Message, type TestServer } from './test-utils.ts'

type Units = Record<string, { x: number; y: number; hp: number; status?: string; use?: unknown; side: string }>

let server: TestServer | undefined
afterEach(async () => {
  await server?.close()
  server = undefined
})

/** GM and one player (controlling Bram) in act 1 of the one-shot; Bram stands next to an enemy. */
async function act1WithBramNextToEnemy() {
  server = await startTestServer()
  const gmCookie = await server.gmLogin()
  const player = await server.invitePlayer(gmCookie, 'Anna')
  const gm = await server.connect(gmCookie)
  await gm.next('welcome')
  const ok = async (command: Message) => {
    const r = await gm.command(command)
    if (r.type !== 'events') throw new Error(`${String(command.type)}: ${String(r.text)}`)
    return r
  }
  await ok({ type: 'assign', character: 'bram', player: player.id })
  await ok({ type: 'start_encounter', encounter: 'oneshot_akt1_geschriebene', startZone: 'brueckenkopf_west', participants: ['bram', 'nima'] })
  // g5 stands at (6, 9); put Bram right next to it
  await ok({ type: 'gm_unit', id: 'figur:bram', patch: { x: 5, y: 9 } })
  return { gm, gmCookie, player, ok }
}

describe('undo', () => {
  it('undoes a whole command, not just its last event', async () => {
    server = await startTestServer()
    const gm = await server.connect(await server.gmLogin())
    await gm.next('welcome')
    const ok = async (command: Message) => {
      const r = await gm.command(command)
      if (r.type !== 'events') throw new Error(`${String(command.type)}: ${String(r.text)}`)
      return r
    }
    await ok({ type: 'start_encounter', encounter: 'oneshot_akt2_unterbruecke', participants: ['bram', 'nima'] })
    await ok({ type: 'end_phase' }) // → enemy phase, round 1
    await ok({ type: 'end_phase' }) // → player phase, round 2
    const before = await stateOf()
    // → enemy phase, round 2: one command, two events (phase change + reinforcements arrive)
    const end = await ok({ type: 'end_phase' })
    expect((end.list as Array<{ event: { type: string } }>).map((e) => e.event.type)).toEqual(['phase/changed', 'reinforcement/arrived'])
    gm.send({ type: 'undo', request: 'undo-1' })
    const after = (await gm.next('state')).state as typeof before
    expect(after).toEqual(before)
    expect(await gm.next('ok')).toMatchObject({ request: 'undo-1' })
  })
})

/** The current state as the GM sees it (fresh connection → 'willkommen'). */
async function stateOf(): Promise<{ units: Units }> {
  const c = await server!.connect(await server!.gmLogin())
  return (await c.next('welcome')).state as { units: Units }
}

describe('command validation', () => {
  it('rejects a move with non-numeric coordinates instead of storing them', async () => {
    const { player } = await act1WithBramNextToEnemy()
    const p = await server!.connect(player.cookie)
    await p.next('welcome')
    const r = await p.command({ type: 'move', id: 'figur:bram', x: '4', y: '9' })
    expect(r.type).toBe('error')
  })
})

describe('what players can see', () => {
  it('players do not receive reinforcements that have not arrived yet', async () => {
    server = await startTestServer()
    const gmCookie = await server.gmLogin()
    const player = await server.invitePlayer(gmCookie, 'Anna')
    const gm = await server.connect(gmCookie)
    await gm.next('welcome')
    const r = await gm.command({ type: 'start_encounter', encounter: 'oneshot_akt2_unterbruecke', participants: ['bram', 'nima'] })
    expect(r.type).toBe('events')
    const gmUnits = (await stateOf()).units
    // The GM sees the waiting Herold (with its secret condition) …
    expect(Object.values(gmUnits).some((u) => u.status === 'awaiting_deployment')).toBe(true)
    // … the player must not.
    const p = await server.connect(player.cookie)
    const playerUnits = ((await p.next('welcome')).state as { units: Units }).units
    expect(Object.values(playerUnits).filter((u) => u.status === 'awaiting_deployment')).toEqual([])
  })

  it('a connected player gets the start without hidden units, and the reinforcements once they arrive', async () => {
    server = await startTestServer()
    const gmCookie = await server.gmLogin()
    const player = await server.invitePlayer(gmCookie, 'Anna')
    const gm = await server.connect(gmCookie)
    await gm.next('welcome')
    const p = await server.connect(player.cookie)
    await p.next('welcome')

    await gm.command({ type: 'start_encounter', encounter: 'oneshot_akt2_unterbruecke', participants: ['bram', 'nima'] })
    const waitingId = Object.entries((await stateOf()).units).find(([, u]) => u.status === 'awaiting_deployment')?.[0]
    expect(waitingId).toBeDefined()
    // The start reaches the player as an ordinary event, minus the waiting unit
    const start = (await p.next('events')).list as Array<{ event: { type: string; units: Array<{ id: string }> } }>
    expect(start[0]!.event.type).toBe('encounter/started')
    expect(start[0]!.event.units.map((u) => u.id)).not.toContain(waitingId)

    await gm.command({ type: 'end_phase' })
    await gm.command({ type: 'end_phase' })
    await gm.command({ type: 'end_phase' }) // round 2, enemy phase: the reinforcements arrive
    // The player could not apply the arrival (they never had the unit), so they get the whole state
    const synced = (await p.next('state')).state as { units: Units }
    const gmNow = (await stateOf()).units
    const arrived = Object.keys(gmNow).filter((id) => gmNow[id]!.status === 'ready' && !start[0]!.event.units.some((u) => u.id === id))
    expect(arrived.length).toBeGreaterThan(0)
    for (const id of arrived) expect(synced.units[id]).toEqual(gmNow[id])
    // Reinforcements that are still waiting stay hidden
    expect(Object.values(synced.units).filter((u) => u.status === 'awaiting_deployment')).toEqual([])
  })

  it('players do not see other players’ unreleased characters', async () => {
    server = await startTestServer()
    const gmCookie = await server.gmLogin()
    const anna = await server.invitePlayer(gmCookie, 'Anna')
    const ben = await server.invitePlayer(gmCookie, 'Ben')
    const a = await server.connect(anna.cookie)
    await a.next('welcome')
    const b = await server.connect(ben.cookie)
    await b.next('welcome')
    const { emptyCreation } = await import('@faden/game')
    const { loadCoreContent } = await import('@faden/content/contentFiles')
    const creation = {
      ...emptyCreation(loadCoreContent()),
      name: 'Geheim',
      points: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
      personal: 'ruhige_hand',
      talents: ['sword', 'bow'],
    }
    const r = await a.command({ type: 'submit_character', creation })
    expect(r.type).toBe('events')
    // Anna sees her draft, Ben does not (not even as an event)
    const annaState = (await (await server.connect(anna.cookie)).next('welcome')).state as { characters: Record<string, unknown> }
    expect(Object.keys(annaState.characters)).toHaveLength(1)
    const benState = (await (await server.connect(ben.cookie)).next('welcome')).state as { characters: Record<string, unknown> }
    expect(Object.keys(benState.characters)).toEqual([])
    const benLog = (await (await server.connect(ben.cookie)).next('welcome')).events as Array<{ event: { type: string } }>
    expect(benLog.map((e) => e.event.type)).not.toContain('character/submitted')

    // Nor later events about that draft (here: the GM sends it back with a comment)
    const id = (r.list as Array<{ event: { type: string; character?: string } }>).find((e) => e.event.type === 'character/submitted')!.event.character!
    const gm = await server.connect(gmCookie)
    await gm.next('welcome')
    expect((await gm.command({ type: 'return_character', character: id, comment: 'Bitte die Werte prüfen' })).type).toBe('events')
    const benLater = (await (await server.connect(ben.cookie)).next('welcome')).events as Array<{ event: { type: string } }>
    expect(benLater.map((e) => e.event.type).filter((t) => t.startsWith('character/'))).toEqual([])
    const annaLater = (await (await server.connect(anna.cookie)).next('welcome')).events as Array<{ event: { type: string } }>
    expect(annaLater.map((e) => e.event.type)).toContain('character/returned')
  })
})

describe('robustness of the stored log', () => {
  it('a server with an unknown event in its log still starts', async () => {
    const db = new Database(':memory:')
    db.appendEvent('SL', { type: 'chat', text: 'davor' } as never)
    db.appendEvent('SL', { type: 'does_not_exist' } as never)
    db.appendEvent('SL', { type: 'chat', text: 'danach' } as never)
    server = await startTestServer(db)
    const gm = await server.connect(await server.gmLogin())
    expect((await gm.next('welcome')).type).toBe('welcome')
  })
})

describe('content migration from folders (umzug)', () => {
  it('a broken JSON file is reported, not thrown at startup', () => {
    const dir = mkdtempSync(join(tmpdir(), 'umzug-'))
    try {
      mkdirSync(join(dir, 'maps'))
      writeFileSync(join(dir, 'maps', 'kaputt.json'), '{ das ist kein json')
      const db = new Database(':memory:')
      const result = migrateContentFiles(db, [dir])
      expect(result.kind).toBe('error')
      expect(db.contentCount()).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('moves valid folder content into an empty database once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'umzug-'))
    try {
      mkdirSync(join(dir, 'categories'))
      writeFileSync(join(dir, 'categories', 'testvolk.json'), JSON.stringify({ id: 'testvolk', name: 'Testvolk', kind: 'template' }))
      const db = new Database(':memory:')
      const first = migrateContentFiles(db, [dir])
      expect(first).toMatchObject({ kind: 'migrated', count: 1 })
      expect(db.contentCount()).toBe(1)
      expect(migrateContentFiles(db, [dir])).toEqual({ kind: 'nobody' })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('editing content during a fight', () => {
  it('the map and the encounter of the running fight cannot be changed; others can', async () => {
    server = await startTestServer()
    const gmCookie = await server.gmLogin()
    const gm = await server.connect(gmCookie)
    await gm.next('welcome')
    const encounter = 'oneshot_akt1_geschriebene'
    const r = await gm.command({ type: 'start_encounter', encounter, startZone: 'brueckenkopf_west', participants: ['bram', 'nima'] })
    expect(r.type).toBe('events')
    const gameState = (await stateOf()) as unknown as { map: string }
    const put = (url: string, payload: unknown) => server!.app.inject({ method: 'PUT', url, payload: payload as object, headers: { cookie: gmCookie } })
    const contentData = (await (await server.connect(gmCookie)).next('welcome')).content as {
      maps: Array<{ id: string }>
      encounters: Array<{ id: string }>
    }
    const map = contentData.maps.find((k) => k.id === gameState.map)!
    const others = contentData.encounters.find((b) => b.id !== encounter)!
    expect((await put(`${C}/gm/maps/${map.id}`, map)).statusCode).toBe(409)
    expect(
      (
        await put(
          `${C}/gm/encounters/${encounter}`,
          contentData.encounters.find((b) => b.id === encounter),
        )
      ).statusCode,
    ).toBe(409)
    expect((await put(`${C}/gm/encounters/${others.id}`, others)).statusCode).toBe(200)
  })
})

describe('broken stored content', () => {
  it('an item that clashes with a built-in ID is left out and reported; everything else still loads', async () => {
    const { coreData } = await import('@faden/content')
    const { contentFromDatabase } = await import('./services/contentStore.ts')
    const { writeFixtureContent } = await import('./test-utils.ts')
    const db = new Database(':memory:')
    writeFixtureContent(db)
    const before = contentFromDatabase(db)
    const core = coreData().abilities[0] as { id: string }
    db.writeContent([{ kind: 'abilities', id: core.id, data: core }])
    const skipped: Array<{ kind: string; id: string; problems: string[] }> = []
    const content = contentFromDatabase(db, (s) => skipped.push(...s))
    expect(skipped).toEqual([{ kind: 'abilities', id: core.id, problems: [expect.stringContaining('doppelte ID')] }])
    // Encounters (which depend on maps) and everything else survived
    expect([...content.encounters.keys()]).toEqual([...before.encounters.keys()])
    expect([...content.maps.keys()]).toEqual([...before.maps.keys()])
    expect(content.encounters.size).toBeGreaterThan(0)
  })
})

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
import { Database } from './db.ts'
import { migrateContentFiles } from './umzug.ts'
import { startTestServer, type Message, type TestServer } from './test-utils.ts'

type Units = Record<string, { x: number; y: number; hp: number; status?: string; einsatz?: unknown; seite: string }>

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
  await gm.next('willkommen')
  const ok = async (command: Message) => {
    const r = await gm.command(command)
    if (r.typ !== 'ereignisse') throw new Error(`${String(command.typ)}: ${String(r.text)}`)
    return r
  }
  await ok({ typ: 'zuteilen', figur: 'bram', spieler: player.id })
  await ok({ typ: 'begegnung_starten', begegnung: 'oneshot_akt1_geschriebene', startzone: 'brueckenkopf_west', teilnehmer: ['bram', 'nima'] })
  // g5 stands at (6, 9); put Bram right next to it
  await ok({ typ: 'sl_einheit', id: 'figur:bram', patch: { x: 5, y: 9 } })
  return { gm, gmCookie, player, ok }
}

describe('undo', () => {
  it('undoes a whole command, not just its last event', async () => {
    server = await startTestServer()
    const gm = await server.connect(await server.gmLogin())
    await gm.next('willkommen')
    const ok = async (command: Message) => {
      const r = await gm.command(command)
      if (r.typ !== 'ereignisse') throw new Error(`${String(command.typ)}: ${String(r.text)}`)
      return r
    }
    await ok({ typ: 'begegnung_starten', begegnung: 'oneshot_akt2_unterbruecke', teilnehmer: ['bram', 'nima'] })
    await ok({ typ: 'phase_beenden' }) // → enemy phase, round 1
    await ok({ typ: 'phase_beenden' }) // → player phase, round 2
    const before = await stateOf()
    // → enemy phase, round 2: one command, two events (phase change + reinforcements arrive)
    const end = await ok({ typ: 'phase_beenden' })
    expect((end.liste as Array<{ ereignis: { typ: string } }>).map((e) => e.ereignis.typ)).toEqual(['phase/gewechselt', 'verstaerkung/eingetroffen'])
    gm.send({ typ: 'rueckgaengig', anfrage: 'undo-1' })
    const after = (await gm.next('stand')).stand as typeof before
    expect(after).toEqual(before)
    expect(await gm.next('ok')).toMatchObject({ anfrage: 'undo-1' })
  })
})

/** The current state as the GM sees it (fresh connection → 'willkommen'). */
async function stateOf(): Promise<{ einheiten: Units }> {
  const c = await server!.connect(await server!.gmLogin())
  return (await c.next('willkommen')).stand as { einheiten: Units }
}

describe('command validation', () => {
  it('rejects a move with non-numeric coordinates instead of storing them', async () => {
    const { player } = await act1WithBramNextToEnemy()
    const p = await server!.connect(player.cookie)
    await p.next('willkommen')
    const r = await p.command({ typ: 'bewegen', id: 'figur:bram', x: '4', y: '9' })
    expect(r.typ).toBe('fehler')
  })
})

describe('what players can see', () => {
  it('players do not receive reinforcements that have not arrived yet', async () => {
    server = await startTestServer()
    const gmCookie = await server.gmLogin()
    const player = await server.invitePlayer(gmCookie, 'Anna')
    const gm = await server.connect(gmCookie)
    await gm.next('willkommen')
    const r = await gm.command({ typ: 'begegnung_starten', begegnung: 'oneshot_akt2_unterbruecke', teilnehmer: ['bram', 'nima'] })
    expect(r.typ).toBe('ereignisse')
    const gmUnits = (await stateOf()).einheiten
    // The GM sees the waiting Herold (with its secret condition) …
    expect(Object.values(gmUnits).some((u) => u.status === 'wartet_auf_einsatz')).toBe(true)
    // … the player must not.
    const p = await server.connect(player.cookie)
    const playerUnits = ((await p.next('willkommen')).stand as { einheiten: Units }).einheiten
    expect(Object.values(playerUnits).filter((u) => u.status === 'wartet_auf_einsatz')).toEqual([])
  })

  it('a connected player gets the start without hidden units, and the reinforcements once they arrive', async () => {
    server = await startTestServer()
    const gmCookie = await server.gmLogin()
    const player = await server.invitePlayer(gmCookie, 'Anna')
    const gm = await server.connect(gmCookie)
    await gm.next('willkommen')
    const p = await server.connect(player.cookie)
    await p.next('willkommen')

    await gm.command({ typ: 'begegnung_starten', begegnung: 'oneshot_akt2_unterbruecke', teilnehmer: ['bram', 'nima'] })
    const waitingId = Object.entries((await stateOf()).einheiten).find(([, u]) => u.status === 'wartet_auf_einsatz')?.[0]
    expect(waitingId).toBeDefined()
    // The start reaches the player as an ordinary event, minus the waiting unit
    const start = (await p.next('ereignisse')).liste as Array<{ ereignis: { typ: string; einheiten: Array<{ id: string }> } }>
    expect(start[0]!.ereignis.typ).toBe('begegnung/gestartet')
    expect(start[0]!.ereignis.einheiten.map((u) => u.id)).not.toContain(waitingId)

    await gm.command({ typ: 'phase_beenden' })
    await gm.command({ typ: 'phase_beenden' })
    await gm.command({ typ: 'phase_beenden' }) // round 2, enemy phase: the reinforcements arrive
    // The player could not apply the arrival (they never had the unit), so they get the whole state
    const synced = (await p.next('stand')).stand as { einheiten: Units }
    const gmNow = (await stateOf()).einheiten
    const arrived = Object.keys(gmNow).filter((id) => gmNow[id]!.status === 'kampfbereit' && !start[0]!.ereignis.einheiten.some((u) => u.id === id))
    expect(arrived.length).toBeGreaterThan(0)
    for (const id of arrived) expect(synced.einheiten[id]).toEqual(gmNow[id])
    // Reinforcements that are still waiting stay hidden
    expect(Object.values(synced.einheiten).filter((u) => u.status === 'wartet_auf_einsatz')).toEqual([])
  })

  it('players do not see other players’ unreleased characters', async () => {
    server = await startTestServer()
    const gmCookie = await server.gmLogin()
    const anna = await server.invitePlayer(gmCookie, 'Anna')
    const ben = await server.invitePlayer(gmCookie, 'Ben')
    const a = await server.connect(anna.cookie)
    await a.next('willkommen')
    const b = await server.connect(ben.cookie)
    await b.next('willkommen')
    const { emptyCreation } = await import('@faden/game')
    const creation = {
      ...emptyCreation(),
      name: 'Geheim',
      punkte: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
      persoenlich: 'ruhige_hand',
      talente: ['schwert', 'bogen'],
    }
    const r = await a.command({ typ: 'figur_einreichen', erschaffung: creation })
    expect(r.typ).toBe('ereignisse')
    // Anna sees her draft, Ben does not (not even as an event)
    const annaState = (await (await server.connect(anna.cookie)).next('willkommen')).stand as { figuren: Record<string, unknown> }
    expect(Object.keys(annaState.figuren)).toHaveLength(1)
    const benState = (await (await server.connect(ben.cookie)).next('willkommen')).stand as { figuren: Record<string, unknown> }
    expect(Object.keys(benState.figuren)).toEqual([])
    const benLog = (await (await server.connect(ben.cookie)).next('willkommen')).ereignisse as Array<{ ereignis: { typ: string } }>
    expect(benLog.map((e) => e.ereignis.typ)).not.toContain('figur/eingereicht')
  })
})

describe('robustness of the stored log', () => {
  it('a server with an unknown event in its log still starts', async () => {
    const db = new Database(':memory:')
    db.appendEvent('SL', { typ: 'chat', text: 'davor' } as never)
    db.appendEvent('SL', { typ: 'gibt_es_nicht' } as never)
    db.appendEvent('SL', { typ: 'chat', text: 'danach' } as never)
    server = await startTestServer(db)
    const gm = await server.connect(await server.gmLogin())
    expect((await gm.next('willkommen')).typ).toBe('willkommen')
  })
})

describe('content migration from folders (umzug)', () => {
  it('a broken JSON file is reported, not thrown at startup', () => {
    const dir = mkdtempSync(join(tmpdir(), 'umzug-'))
    try {
      mkdirSync(join(dir, 'karten'))
      writeFileSync(join(dir, 'karten', 'kaputt.json'), '{ das ist kein json')
      const db = new Database(':memory:')
      const result = migrateContentFiles(db, [dir])
      expect(result.art).toBe('fehler')
      expect(db.contentCount()).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('moves valid folder content into an empty database once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'umzug-'))
    try {
      mkdirSync(join(dir, 'kategorien'))
      writeFileSync(join(dir, 'kategorien', 'testvolk.json'), JSON.stringify({ id: 'testvolk', name: 'Testvolk', art: 'vorlage' }))
      const db = new Database(':memory:')
      const first = migrateContentFiles(db, [dir])
      expect(first).toMatchObject({ art: 'umgezogen', anzahl: 1 })
      expect(db.contentCount()).toBe(1)
      expect(migrateContentFiles(db, [dir])).toEqual({ art: 'keiner' })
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
    await gm.next('willkommen')
    const encounter = 'oneshot_akt1_geschriebene'
    const r = await gm.command({ typ: 'begegnung_starten', begegnung: encounter, startzone: 'brueckenkopf_west', teilnehmer: ['bram', 'nima'] })
    expect(r.typ).toBe('ereignisse')
    const gameState = (await stateOf()) as unknown as { karte: string }
    const put = (url: string, payload: unknown) => server!.app.inject({ method: 'PUT', url, payload: payload as object, headers: { cookie: gmCookie } })
    const contentData = (await (await server.connect(gmCookie)).next('willkommen')).inhalt as {
      karten: Array<{ id: string }>
      begegnungen: Array<{ id: string }>
    }
    const map = contentData.karten.find((k) => k.id === gameState.karte)!
    const others = contentData.begegnungen.find((b) => b.id !== encounter)!
    expect((await put(`/api/sl/karten/${map.id}`, map)).statusCode).toBe(409)
    expect(
      (
        await put(
          `/api/sl/begegnungen/${encounter}`,
          contentData.begegnungen.find((b) => b.id === encounter),
        )
      ).statusCode,
    ).toBe(409)
    expect((await put(`/api/sl/begegnungen/${others.id}`, others)).statusCode).toBe(200)
  })
})

describe('broken stored content', () => {
  it('an item that clashes with a built-in ID is left out and reported; everything else still loads', async () => {
    const { coreData } = await import('@faden/content')
    const { contentFromDatabase } = await import('./app.ts')
    const { writeFixtureContent } = await import('./test-utils.ts')
    const db = new Database(':memory:')
    writeFixtureContent(db)
    const before = contentFromDatabase(db)
    const core = coreData().faehigkeiten[0] as { id: string }
    db.writeContent([{ art: 'faehigkeiten', id: core.id, daten: core }])
    const skipped: Array<{ art: string; id: string; probleme: string[] }> = []
    const content = contentFromDatabase(db, (s) => skipped.push(...s))
    expect(skipped).toEqual([{ art: 'faehigkeiten', id: core.id, probleme: [expect.stringContaining('doppelte ID')] }])
    // Encounters (which depend on maps) and everything else survived
    expect([...content.begegnungen.keys()]).toEqual([...before.begegnungen.keys()])
    expect([...content.karten.keys()]).toEqual([...before.karten.keys()])
    expect(content.begegnungen.size).toBeGreaterThan(0)
  })
})

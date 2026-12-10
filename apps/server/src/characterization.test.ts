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
import { Datenbank } from './db.ts'
import { inhalteUmziehen } from './umzug.ts'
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
  const ok = async (befehl: Message) => {
    const r = await gm.command(befehl)
    if (r.typ !== 'ereignisse') throw new Error(`${String(befehl.typ)}: ${String(r.text)}`)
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
    const ok = async (befehl: Message) => {
      const r = await gm.command(befehl)
      if (r.typ !== 'ereignisse') throw new Error(`${String(befehl.typ)}: ${String(r.text)}`)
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
  it.fails('rejects a move with non-numeric coordinates instead of storing them', async () => {
    const { player } = await act1WithBramNextToEnemy()
    const p = await server!.connect(player.cookie)
    await p.next('willkommen')
    const r = await p.command({ typ: 'bewegen', id: 'figur:bram', x: '4', y: '9' })
    expect(r.typ).toBe('fehler')
  })
})

describe('what players can see', () => {
  it.fails('players do not receive reinforcements that have not arrived yet', async () => {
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
})

describe('robustness of the stored log', () => {
  it('a server with an unknown event in its log still starts', async () => {
    const db = new Datenbank(':memory:')
    db.ereignisAnhaengen('SL', { typ: 'chat', text: 'davor' } as never)
    db.ereignisAnhaengen('SL', { typ: 'gibt_es_nicht' } as never)
    db.ereignisAnhaengen('SL', { typ: 'chat', text: 'danach' } as never)
    server = await startTestServer(db)
    const gm = await server.connect(await server.gmLogin())
    expect((await gm.next('willkommen')).typ).toBe('willkommen')
  })
})

describe('content migration from folders (umzug)', () => {
  it.fails('a broken JSON file is reported, not thrown at startup', () => {
    const dir = mkdtempSync(join(tmpdir(), 'umzug-'))
    try {
      mkdirSync(join(dir, 'karten'))
      writeFileSync(join(dir, 'karten', 'kaputt.json'), '{ das ist kein json')
      const db = new Datenbank(':memory:')
      const result = inhalteUmziehen(db, [dir])
      expect(result.art).toBe('fehler')
      expect(db.inhalteAnzahl()).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('moves valid folder content into an empty database once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'umzug-'))
    try {
      mkdirSync(join(dir, 'kategorien'))
      writeFileSync(join(dir, 'kategorien', 'testvolk.json'), JSON.stringify({ id: 'testvolk', name: 'Testvolk', art: 'vorlage' }))
      const db = new Datenbank(':memory:')
      const first = inhalteUmziehen(db, [dir])
      expect(first).toMatchObject({ art: 'umgezogen', anzahl: 1 })
      expect(db.inhalteAnzahl()).toBe(1)
      expect(inhalteUmziehen(db, [dir])).toEqual({ art: 'keiner' })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

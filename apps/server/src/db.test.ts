import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Ereignis } from '@faden/game'
import { Datenbank } from './db.ts'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

const chat = (text: string) => ({ typ: 'chat', text }) as unknown as Ereignis
const phase = () => ({ typ: 'phase/gewechselt' }) as unknown as Ereignis
const types = (db: Datenbank) => db.alleEreignisse().map((e) => (e.ereignis as { typ: string; text?: string }).text ?? e.ereignis.typ)
const userVersion = (db: Datenbank) => (db.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version

let dir: string | undefined
afterEach(() => {
  const d = dir
  dir = undefined
  if (d) rmSync(d, { recursive: true, force: true })
})

describe('schema migrations', () => {
  it('a new database is at the latest version', () => {
    expect(userVersion(new Datenbank(':memory:'))).toBe(1)
  })

  it('an existing database from before migrations keeps its events and gets the new column', () => {
    dir = mkdtempSync(join(tmpdir(), 'faden-db-'))
    const path = join(dir, 'faden.db')
    const old = new DatabaseSync(path)
    old.exec('CREATE TABLE ereignisse (seq INTEGER PRIMARY KEY AUTOINCREMENT, zeit TEXT NOT NULL, von TEXT NOT NULL, json TEXT NOT NULL)')
    old.prepare('INSERT INTO ereignisse (zeit, von, json) VALUES (?, ?, ?)').run('2026-01-01T00:00:00Z', 'SL', JSON.stringify(chat('alt')))
    old.close()

    const db = new Datenbank(path)
    expect(userVersion(db)).toBe(1)
    expect(types(db)).toEqual(['alt'])
    db.db.close()
    // Opening again does not run the migration twice
    const again = new Datenbank(path)
    expect(userVersion(again)).toBe(1)
    again.db.close()
  })
})

describe('events', () => {
  it('stores all events of a command or none of them', () => {
    const db = new Datenbank(':memory:')
    const unserializable = { typ: 'chat', text: 10n } as unknown as Ereignis
    expect(() => db.appendEvents('SL', [chat('a'), unserializable], 'c1')).toThrow()
    expect(db.alleEreignisse()).toEqual([])
  })

  it('undo takes back every event of the last command, skipping chat after it', () => {
    const db = new Datenbank(':memory:')
    db.appendEvents('SL', [phase()], 'c1')
    db.appendEvents('SL', [phase(), phase(), phase()], 'c2')
    db.appendEvents('Anna', [chat('hallo')], 'c3')
    expect(db.undoLastCommand()).toBe(3)
    expect(types(db)).toEqual(['phase/gewechselt', 'hallo'])
    expect(db.undoLastCommand()).toBe(1)
    expect(db.undoLastCommand()).toBe(0)
  })

  it('events from before command ids are taken back one at a time', () => {
    const db = new Datenbank(':memory:')
    db.ereignisAnhaengen('SL', phase())
    db.ereignisAnhaengen('SL', phase())
    expect(db.undoLastCommand()).toBe(1)
    expect(db.alleEreignisse()).toHaveLength(1)
  })

  it('a row with broken JSON is reported and skipped', () => {
    const db = new Datenbank(':memory:')
    db.ereignisAnhaengen('SL', chat('davor'))
    db.db.prepare('INSERT INTO ereignisse (zeit, von, json) VALUES (?, ?, ?)').run('2026-01-01T00:00:00Z', 'SL', '{ kaputt')
    db.ereignisAnhaengen('SL', chat('danach'))
    const corrupt: number[] = []
    const events = db.alleEreignisse(({ seq }) => corrupt.push(seq))
    expect(events.map((e) => (e.ereignis as { text?: string }).text)).toEqual(['davor', 'danach'])
    expect(corrupt).toEqual([2])
  })
})

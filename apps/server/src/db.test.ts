import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameEvent } from '@faden/game'
import { Database } from './db.ts'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

const chat = (text: string) => ({ typ: 'chat', text }) as unknown as GameEvent
const phase = () => ({ typ: 'phase/gewechselt' }) as unknown as GameEvent
const types = (db: Database) => db.allEvents().map((e) => (e.ereignis as { typ: string; text?: string }).text ?? e.ereignis.typ)
const userVersion = (db: Database) => (db.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version

let dir: string | undefined
afterEach(() => {
  const d = dir
  dir = undefined
  if (d) rmSync(d, { recursive: true, force: true })
})

describe('schema migrations', () => {
  it('a new database is at the latest version', () => {
    expect(userVersion(new Database(':memory:'))).toBe(1)
  })

  it('an existing database from before migrations keeps its events and gets the new column', () => {
    dir = mkdtempSync(join(tmpdir(), 'faden-db-'))
    const path = join(dir, 'faden.db')
    const old = new DatabaseSync(path)
    old.exec('CREATE TABLE ereignisse (seq INTEGER PRIMARY KEY AUTOINCREMENT, zeit TEXT NOT NULL, von TEXT NOT NULL, json TEXT NOT NULL)')
    old.prepare('INSERT INTO ereignisse (zeit, von, json) VALUES (?, ?, ?)').run('2026-01-01T00:00:00Z', 'SL', JSON.stringify(chat('alt')))
    old.close()

    const db = new Database(path)
    expect(userVersion(db)).toBe(1)
    expect(types(db)).toEqual(['alt'])
    db.db.close()
    // Opening again does not run the migration twice
    const again = new Database(path)
    expect(userVersion(again)).toBe(1)
    again.db.close()
  })
})

describe('events', () => {
  it('stores all events of a command or none of them', () => {
    const db = new Database(':memory:')
    const unserializable = { typ: 'chat', text: 10n } as unknown as GameEvent
    expect(() => db.appendEvents('SL', [chat('a'), unserializable], 'c1')).toThrow()
    expect(db.allEvents()).toEqual([])
  })

  it('undo takes back every event of the last command, skipping chat after it', () => {
    const db = new Database(':memory:')
    db.appendEvents('SL', [phase()], 'c1')
    db.appendEvents('SL', [phase(), phase(), phase()], 'c2')
    db.appendEvents('Anna', [chat('hallo')], 'c3')
    expect(db.undoLastCommand()).toBe(3)
    expect(types(db)).toEqual(['phase/gewechselt', 'hallo'])
    expect(db.undoLastCommand()).toBe(1)
    expect(db.undoLastCommand()).toBe(0)
  })

  it('events from before command ids are taken back one at a time', () => {
    const db = new Database(':memory:')
    db.appendEvent('SL', phase())
    db.appendEvent('SL', phase())
    expect(db.undoLastCommand()).toBe(1)
    expect(db.allEvents()).toHaveLength(1)
  })

  it('a row with broken JSON is reported and skipped', () => {
    const db = new Database(':memory:')
    db.appendEvent('SL', chat('davor'))
    db.db.prepare('INSERT INTO ereignisse (zeit, von, json) VALUES (?, ?, ?)').run('2026-01-01T00:00:00Z', 'SL', '{ kaputt')
    db.appendEvent('SL', chat('danach'))
    const corrupt: number[] = []
    const events = db.allEvents(({ seq }) => corrupt.push(seq))
    expect(events.map((e) => (e.ereignis as { text?: string }).text)).toEqual(['davor', 'danach'])
    expect(corrupt).toEqual([2])
  })
})

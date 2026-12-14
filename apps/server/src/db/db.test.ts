import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameEvent } from '@faden/game'
import { CONFIG, Database } from './index.ts'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

const chat = (text: string) => ({ type: 'chat', text }) as unknown as GameEvent
const phase = () => ({ type: 'phase/changed' }) as unknown as GameEvent
const types = (db: Database) => db.allEvents().map((e) => (e.event as { type: string; text?: string }).text ?? e.event.type)
const userVersion = (db: Database) => (db.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version

let dir: string | undefined
afterEach(() => {
  const d = dir
  dir = undefined
  if (d) rmSync(d, { recursive: true, force: true })
})

describe('schema migrations', () => {
  it('a new database is at the latest version', () => {
    expect(userVersion(new Database(':memory:'))).toBe(4)
  })

  it('an existing database from before migrations keeps its events and gets the new column', () => {
    dir = mkdtempSync(join(tmpdir(), 'faden-db-'))
    const path = join(dir, 'faden.db')
    const old = new DatabaseSync(path)
    old.exec('CREATE TABLE ereignisse (seq INTEGER PRIMARY KEY AUTOINCREMENT, zeit TEXT NOT NULL, von TEXT NOT NULL, json TEXT NOT NULL)')
    old.prepare('INSERT INTO ereignisse (zeit, von, json) VALUES (?, ?, ?)').run('2026-01-01T00:00:00Z', 'SL', JSON.stringify(chat('alt')))
    old.close()

    const db = new Database(path)
    expect(userVersion(db)).toBe(4)
    expect(types(db)).toEqual(['alt'])
    db.db.close()
    // Opening again does not run the migration twice
    const again = new Database(path)
    expect(userVersion(again)).toBe(4)
    again.db.close()
  })

  it('a German database (before the English rename) is backed up, then renamed and upcast', () => {
    dir = mkdtempSync(join(tmpdir(), 'faden-db-'))
    const path = join(dir, 'faden.db')
    const old = new DatabaseSync(path)
    old.exec(`
      CREATE TABLE konfig (schluessel TEXT PRIMARY KEY, wert TEXT NOT NULL);
      CREATE TABLE spieler (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, erstellt TEXT NOT NULL, widerrufen INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE sitzungen (id_hash TEXT PRIMARY KEY, rolle TEXT NOT NULL, spieler_id TEXT, erstellt TEXT NOT NULL, ablauf TEXT NOT NULL);
      CREATE TABLE ereignisse (seq INTEGER PRIMARY KEY AUTOINCREMENT, zeit TEXT NOT NULL, von TEXT NOT NULL, json TEXT NOT NULL, command_id TEXT);
      CREATE TABLE musik (id TEXT PRIMARY KEY, name TEXT NOT NULL, liste TEXT NOT NULL, dauer REAL NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0, mime TEXT NOT NULL, groesse INTEGER NOT NULL, erstellt TEXT NOT NULL);
      CREATE TABLE inhalte (art TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, geaendert TEXT NOT NULL, PRIMARY KEY (art, id));
      PRAGMA user_version = 1;
    `)
    const now = '2026-01-01T00:00:00Z'
    old.prepare('INSERT INTO konfig VALUES (?, ?)').run('sl_passwort', 'hash')
    old
      .prepare('INSERT INTO konfig VALUES (?, ?)')
      .run('musik_zustand', JSON.stringify({ titel: 't1', start: null, position: 3, wiederholen: 'titel', zufall: false }))
    old.prepare('INSERT INTO spieler VALUES (?, ?, ?, ?, ?)').run('p1', 'Anna', 'th', now, 1)
    old.prepare('INSERT INTO sitzungen VALUES (?, ?, ?, ?, ?)').run('s1', 'spieler', 'p1', now, '2999-01-01T00:00:00Z')
    old.prepare('INSERT INTO sitzungen VALUES (?, ?, ?, ?, ?)').run('s2', 'sl', null, now, '2999-01-01T00:00:00Z')
    old
      .prepare('INSERT INTO ereignisse (zeit, von, json, command_id) VALUES (?, ?, ?, ?)')
      .run(now, 'SL', JSON.stringify({ typ: 'zuteilung/gesetzt', figur: 'bram', spieler: 'p1' }), 'c1')
    old.prepare('INSERT INTO musik VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('m1', 'Lied', 'kampf', 61.5, 0, 'audio/ogg', 100, now)
    old
      .prepare('INSERT INTO inhalte VALUES (?, ?, ?, ?)')
      .run('gegner', 'soldat', JSON.stringify({ id: 'soldat', familie: 'wunschlose', kategorie: 'menschen' }), now)
    old.close()

    const db = new Database(path)
    expect(userVersion(db)).toBe(4)
    expect(readdirSync(dir).filter((f) => f.startsWith('faden-before-v4-'))).toHaveLength(1)
    expect(db.config(CONFIG.gmPassword)).toBe('hash')
    expect(JSON.parse(db.config(CONFIG.musicState)!)).toEqual({ title: 't1', start: null, position: 3, repeat: 'title', random: false })
    expect(db.player('p1')).toMatchObject({ name: 'Anna', revoked: 1, created: now })
    expect(db.session('s1')).toMatchObject({ role: 'player', player_id: 'p1' })
    expect(db.session('s2')).toMatchObject({ role: 'gm', player_id: null })
    expect(db.allEvents()).toEqual([{ seq: 1, time: now, from: 'SL', event: { type: 'assignment/set', character: 'bram', player: 'p1' } }])
    expect(db.musicList()).toEqual([{ id: 'm1', name: 'Lied', list: 'kampf', duration: 61.5, pos: 0, mime: 'audio/ogg', size: 100 }])
    expect(db.loadContentRows().enemies).toEqual([{ id: 'soldat', family: 'wishless', category: 'menschen' }])
    db.db.close()
  })

  it('a version 2 database gets the new magic kinds in events and content', () => {
    dir = mkdtempSync(join(tmpdir(), 'faden-db-'))
    const path = join(dir, 'faden.db')
    const v2 = new Database(path)
    v2.db.exec('PRAGMA user_version = 2')
    v2.appendEvents('SL', [{ type: 'character/rank_exp', character: 'nima', rankExp: { wish_magic: 3, sword: 1 } } as unknown as GameEvent], 'c1')
    v2.db
      .prepare('INSERT INTO content (kind, id, json, changed) VALUES (?, ?, ?, ?)')
      .run('abilities', 'eigen_x', JSON.stringify({ id: 'eigen_x', effects: [{ type: 'range', weaponType: ['will_magic'], plus: 1 }] }), '2026-01-01')
    v2.db.close()

    const db = new Database(path)
    expect(userVersion(db)).toBe(4)
    expect(db.allEvents()[0]!.event).toEqual({ type: 'character/rank_exp', character: 'nima', rankExp: { white_magic: 3, sword: 1 } })
    expect(db.loadContentRows().abilities).toEqual([{ id: 'eigen_x', effects: [{ type: 'range', weaponType: ['black_magic'], plus: 1 }] }])
    db.db.close()
  })
})

describe('plugins', () => {
  it('a version 3 database keeps its rule packs as switched-on plugins and gets the plugins table', () => {
    dir = mkdtempSync(join(tmpdir(), 'faden-db-'))
    const path = join(dir, 'faden.db')
    const v3 = new Database(path)
    v3.db.exec('DROP TABLE plugins')
    v3.db.exec('PRAGMA user_version = 3')
    v3.setConfig('rule_packs', '["faden"]')
    v3.db.close()

    const db = new Database(path)
    expect(userVersion(db)).toBe(4)
    expect(db.config(CONFIG.plugins)).toBe('["faden"]')
    expect(db.config('rule_packs')).toBeUndefined()
    db.writePlugin('eigen_moral', { id: 'eigen_moral', name: 'Moral' })
    expect(db.pluginRows()).toEqual([{ id: 'eigen_moral', name: 'Moral' }])
    db.writePlugin('eigen_moral', null)
    expect(db.pluginRows()).toEqual([])
    db.db.close()
  })
})

describe('events', () => {
  it('stores all events of a command or none of them', () => {
    const db = new Database(':memory:')
    const unserializable = { type: 'chat', text: 10n } as unknown as GameEvent
    expect(() => db.appendEvents('SL', [chat('a'), unserializable], 'c1')).toThrow()
    expect(db.allEvents()).toEqual([])
  })

  it('undo takes back every event of the last command, skipping chat after it', () => {
    const db = new Database(':memory:')
    db.appendEvents('SL', [phase()], 'c1')
    db.appendEvents('SL', [phase(), phase(), phase()], 'c2')
    db.appendEvents('Anna', [chat('hallo')], 'c3')
    expect(db.undoLastCommand()).toBe(3)
    expect(types(db)).toEqual(['phase/changed', 'hallo'])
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
    db.db.prepare('INSERT INTO events (time, author, json) VALUES (?, ?, ?)').run('2026-01-01T00:00:00Z', 'SL', '{ kaputt')
    db.appendEvent('SL', chat('danach'))
    const corrupt: number[] = []
    const events = db.allEvents(({ seq }) => corrupt.push(seq))
    expect(events.map((e) => (e.event as { text?: string }).text)).toEqual(['davor', 'danach'])
    expect(corrupt).toEqual([2])
  })
})

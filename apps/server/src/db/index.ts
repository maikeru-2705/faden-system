/**
 * Persistence with the SQLite built into Node (node:sqlite) – one file, no native packages (E-62).
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createRequire } from 'node:module'
import type { DatabaseSync as DatabaseSyncTyp } from 'node:sqlite'

// Load node:sqlite at runtime: Vite (tests) does not know the new module yet and would rewrite the import.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
import type { GameEvent, StoredEvent, MusicTrack } from '@faden/game'
import { CONTENT_KINDS, emptyContent, type ContentKind, type ContentFiles } from '@faden/content/contentFiles'
import { upcastContent, upcastContentKind, upcastEvent, upcastJson } from '@faden/content/migrations'

/** Keys of the config table. */
export const CONFIG = {
  gmPassword: 'gm_password',
  musicState: 'music_state',
  musicBeforeCombat: 'music_before_combat',
  contentMigrated: 'content_migrated',
  /** Plugins switched on for the campaign (JSON list of plugin ids). */
  plugins: 'plugins',
  /** The GM's own names (JSON, TermsChange). */
  terms: 'terms',
} as const

export interface PlayerRow {
  id: string
  name: string
  revoked: number
  created: string
}

export interface SessionRow {
  role: 'gm' | 'player'
  player_id: string | null
  expires: string
}

/**
 * The schema as it was before migrations were tracked (user_version 0). Never change it: a new database is
 * created like this and then migrated, so old and new databases end up identical.
 */
const SCHEMA_V0 = `
  CREATE TABLE IF NOT EXISTS konfig (schluessel TEXT PRIMARY KEY, wert TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS spieler (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
    erstellt TEXT NOT NULL, widerrufen INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS sitzungen (
    id_hash TEXT PRIMARY KEY, rolle TEXT NOT NULL, spieler_id TEXT, erstellt TEXT NOT NULL, ablauf TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ereignisse (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, zeit TEXT NOT NULL, von TEXT NOT NULL, json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS musik (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, liste TEXT NOT NULL, dauer REAL NOT NULL DEFAULT 0,
    pos INTEGER NOT NULL DEFAULT 0, mime TEXT NOT NULL, groesse INTEGER NOT NULL, erstellt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS inhalte (
    art TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, geaendert TEXT NOT NULL, PRIMARY KEY (art, id)
  );
`

/** Schema migrations, index + 1 = the user_version they lead to. */
const MIGRATIONS: ReadonlyArray<(db: DatabaseSyncTyp) => void> = [
  // 1: events remember the command that produced them, so undo can take back the whole command
  (db) => db.exec('ALTER TABLE ereignisse ADD COLUMN command_id TEXT'),
  // 2: English names for tables, columns, config keys and stored JSON (docs/glossar.md)
  (db) => englishSchema(db),
  // 3: magic kinds named for what they do (wish_magic → white_magic, will_magic → black_magic)
  (db) => upcastStoredJson(db),
  // 4: rule packs become plugins; the GM's own plugins get a table
  (db) => {
    db.exec('CREATE TABLE IF NOT EXISTS plugins (id TEXT PRIMARY KEY, json TEXT NOT NULL, changed TEXT NOT NULL)')
    db.exec("UPDATE config SET name = 'plugins' WHERE name = 'rule_packs'")
  },
]

/** Runs the upcast over every stored event, content item and JSON setting; values already current stay as they are. */
function upcastStoredJson(db: DatabaseSyncTyp) {
  const setEvent = db.prepare('UPDATE events SET json = ? WHERE seq = ?')
  for (const r of db.prepare('SELECT seq, json FROM events').all() as Array<{ seq: number; json: string }>) setEvent.run(upcastText(r.json, upcastEvent), r.seq)
  const setContent = db.prepare('UPDATE content SET json = ? WHERE kind = ? AND id = ?')
  for (const r of db.prepare('SELECT kind, id, json FROM content').all() as Array<{ kind: string; id: string; json: string }>)
    setContent.run(upcastText(r.json, upcastContent), r.kind, r.id)
  const setConfig = db.prepare('UPDATE config SET value = ? WHERE name = ?')
  for (const name of [CONFIG.musicState, CONFIG.musicBeforeCombat]) {
    const row = db.prepare('SELECT value FROM config WHERE name = ?').get(name) as { value: string } | undefined
    if (row) setConfig.run(upcastText(row.value, upcastJson), name)
  }
}

function englishSchema(db: DatabaseSyncTyp) {
  const renames: Array<[string, string, Array<[string, string]>]> = [
    [
      'konfig',
      'config',
      [
        ['schluessel', 'name'],
        ['wert', 'value'],
      ],
    ],
    [
      'spieler',
      'players',
      [
        ['erstellt', 'created'],
        ['widerrufen', 'revoked'],
      ],
    ],
    [
      'sitzungen',
      'sessions',
      [
        ['rolle', 'role'],
        ['spieler_id', 'player_id'],
        ['erstellt', 'created'],
        ['ablauf', 'expires'],
      ],
    ],
    [
      'ereignisse',
      'events',
      [
        ['zeit', 'time'],
        ['von', 'author'],
      ],
    ],
    [
      'musik',
      'music_tracks',
      [
        ['liste', 'list'],
        ['dauer', 'duration'],
        ['groesse', 'size'],
        ['erstellt', 'created'],
      ],
    ],
    [
      'inhalte',
      'content',
      [
        ['art', 'kind'],
        ['geaendert', 'changed'],
      ],
    ],
  ]
  for (const [from, to, columns] of renames) {
    db.exec(`ALTER TABLE ${from} RENAME TO ${to}`)
    for (const [a, b] of columns) db.exec(`ALTER TABLE ${to} RENAME COLUMN ${a} TO ${b}`)
  }

  const keys: Array<[string, string, boolean]> = [
    ['sl_passwort', CONFIG.gmPassword, false],
    ['musik_zustand', CONFIG.musicState, true],
    ['musik_vor_kampf', CONFIG.musicBeforeCombat, true],
    ['inhalte_umgezogen', CONFIG.contentMigrated, true],
  ]
  const readConfig = db.prepare('SELECT value FROM config WHERE name = ?')
  const writeConfig = db.prepare('UPDATE config SET name = ?, value = ? WHERE name = ?')
  for (const [from, to, json] of keys) {
    const row = readConfig.get(from) as { value: string } | undefined
    if (row) writeConfig.run(to, json ? upcastText(row.value, upcastJson) : row.value, from)
  }

  db.exec(`UPDATE sessions SET role = CASE role WHEN 'sl' THEN 'gm' WHEN 'spieler' THEN 'player' ELSE role END`)

  const setEvent = db.prepare('UPDATE events SET json = ? WHERE seq = ?')
  for (const r of db.prepare('SELECT seq, json FROM events').all() as Array<{ seq: number; json: string }>) setEvent.run(upcastText(r.json, upcastEvent), r.seq)

  const setContent = db.prepare('UPDATE content SET kind = ?, json = ? WHERE kind = ? AND id = ?')
  for (const r of db.prepare('SELECT kind, id, json FROM content').all() as Array<{ kind: string; id: string; json: string }>)
    setContent.run(upcastContentKind(r.kind), upcastText(r.json, upcastContent), r.kind, r.id)
}

/** Upcasts stored JSON text; text that is not valid JSON stays as it is (replay reports it later). */
function upcastText(text: string, upcast: (value: unknown) => unknown): string {
  try {
    return JSON.stringify(upcast(JSON.parse(text)))
  } catch {
    return text
  }
}

/**
 * A database written by a newer version of the platform must not be opened by an older one: the older code would
 * read and write a layout it does not know. Closes the file and says what to do.
 */
export function refuseNewer(db: DatabaseSyncTyp, known: number, path: string) {
  const found = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
  if (found <= known) return
  db.close()
  throw new Error(
    `Die Datenbank ${path} stammt von einer neueren Version der Plattform (Stand ${found}, diese Version kennt ${known}). ` +
      'Bitte die Plattform aktualisieren, statt sie mit dem älteren Stand zu öffnen.',
  )
}

/** A stored event row that could not be read back. */
export interface CorruptEvent {
  seq: number
  error: unknown
}

export class Database {
  readonly db: DatabaseSyncTyp

  /** Consistent copy of the database into a file (E-101), also during the game. */
  backup(target: string) {
    this.db.prepare('VACUUM INTO ?').run(target)
  }

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    refuseNewer(this.db, MIGRATIONS.length, path)
    this.db.exec('PRAGMA journal_mode = WAL')
    if (this.version() === 0) this.db.exec(SCHEMA_V0)
    this.migrate(path)
  }

  private version(): number {
    return (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
  }

  /**
   * Ordered schema changes, tracked in PRAGMA user_version. Each one runs once, in its own transaction.
   * Never edit or reorder an entry that has shipped; append a new one instead.
   */
  private migrate(path: string) {
    const current = this.version()
    if (current >= MIGRATIONS.length) return
    // A database with data gets a copy first; restoring it means replacing faden.db with that file
    if (path !== ':memory:' && this.hasData()) this.backup(`${path.replace(/\.db$/, '')}-before-v${MIGRATIONS.length}-${Date.now()}.db`)
    for (let version = current; version < MIGRATIONS.length; version++) {
      this.db.exec('BEGIN')
      try {
        MIGRATIONS[version]!(this.db)
        this.db.exec(`PRAGMA user_version = ${version + 1}`)
        this.db.exec('COMMIT')
      } catch (err) {
        this.db.exec('ROLLBACK')
        throw err
      }
    }
  }

  private hasData(): boolean {
    const tables = this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as Array<{ name: string }>
    return tables.some(({ name }) => (this.db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get() as { n: number }).n > 0)
  }

  // ── Configuration ──
  config(key: string): string | undefined {
    const r = this.db.prepare('SELECT value FROM config WHERE name = ?').get(key) as { value: string } | undefined
    return r?.value
  }
  setConfig(key: string, value: string) {
    this.db.prepare('INSERT INTO config (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value').run(key, value)
  }

  // ── Own plugins ──
  pluginRows(): unknown[] {
    const rows = this.db.prepare('SELECT json FROM plugins ORDER BY id').all() as Array<{ json: string }>
    return rows.flatMap((r) => {
      try {
        return [JSON.parse(r.json) as unknown]
      } catch {
        return []
      }
    })
  }
  /** Stores (data) or deletes (null) an own plugin. */
  writePlugin(id: string, data: unknown) {
    if (data === null) this.db.prepare('DELETE FROM plugins WHERE id = ?').run(id)
    else
      this.db
        .prepare('INSERT INTO plugins (id, json, changed) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, changed = excluded.changed')
        .run(id, JSON.stringify(data), new Date().toISOString())
  }

  // ── Music (E-75) ──
  musicList(): MusicTrack[] {
    return this.db.prepare('SELECT id, name, list, duration, pos, mime, size FROM music_tracks ORDER BY list, pos, name').all() as unknown as MusicTrack[]
  }
  createMusic(t: MusicTrack) {
    this.db
      .prepare('INSERT INTO music_tracks (id, name, list, duration, pos, mime, size, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(t.id, t.name, t.list, t.duration, t.pos, t.mime, t.size, new Date().toISOString())
  }
  changeMusic(id: string, p: Partial<Pick<MusicTrack, 'name' | 'list' | 'pos'>>) {
    const old = this.db.prepare('SELECT name, list, pos FROM music_tracks WHERE id = ?').get(id) as Pick<MusicTrack, 'name' | 'list' | 'pos'> | undefined
    if (!old) return false
    const n = { ...old, ...p }
    this.db.prepare('UPDATE music_tracks SET name = ?, list = ?, pos = ? WHERE id = ?').run(n.name, n.list, n.pos, id)
    return true
  }
  deleteMusic(id: string) {
    return Number(this.db.prepare('DELETE FROM music_tracks WHERE id = ?').run(id).changes) > 0
  }

  // ── Players ──
  createPlayer(id: string, name: string, tokenHash: string) {
    this.db.prepare('INSERT INTO players (id, name, token_hash, created) VALUES (?, ?, ?, ?)').run(id, name, tokenHash, new Date().toISOString())
  }
  listPlayers(): PlayerRow[] {
    return this.db.prepare('SELECT id, name, revoked, created FROM players ORDER BY created').all() as unknown as PlayerRow[]
  }
  playerByToken(tokenHash: string): PlayerRow | undefined {
    return this.db.prepare('SELECT id, name, revoked, created FROM players WHERE token_hash = ?').get(tokenHash) as PlayerRow | undefined
  }
  player(id: string): PlayerRow | undefined {
    return this.db.prepare('SELECT id, name, revoked, created FROM players WHERE id = ?').get(id) as PlayerRow | undefined
  }
  /** Seats with their invitation hash (the platform takes the links over once). */
  playerTokens(): Array<{ id: string; token_hash: string; revoked: number }> {
    return this.db.prepare('SELECT id, token_hash, revoked FROM players').all() as unknown as Array<{ id: string; token_hash: string; revoked: number }>
  }
  eventCount(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM events').get() as { n: number }).n
  }
  close() {
    this.db.close()
  }
  renamePlayer(id: string, name: string) {
    this.db.prepare('UPDATE players SET name = ? WHERE id = ?').run(name, id)
  }
  revokePlayer(id: string) {
    this.db.prepare('UPDATE players SET revoked = 1 WHERE id = ?').run(id)
    this.db.prepare("DELETE FROM sessions WHERE role = 'player' AND player_id = ?").run(id)
  }
  newPlayerToken(id: string, tokenHash: string) {
    this.db.prepare('UPDATE players SET token_hash = ?, revoked = 0 WHERE id = ?').run(tokenHash, id)
    this.db.prepare("DELETE FROM sessions WHERE role = 'player' AND player_id = ?").run(id)
  }

  // ── Sessions ──
  createSession(idHash: string, role: 'gm' | 'player', playerId: string | null, days: number) {
    const now = new Date()
    const flow = new Date(now.getTime() + days * 86_400_000)
    this.db
      .prepare('INSERT INTO sessions (id_hash, role, player_id, created, expires) VALUES (?, ?, ?, ?, ?)')
      .run(idHash, role, playerId, now.toISOString(), flow.toISOString())
  }
  session(idHash: string): SessionRow | undefined {
    const s = this.db.prepare('SELECT role, player_id, expires FROM sessions WHERE id_hash = ?').get(idHash) as SessionRow | undefined
    if (!s) return undefined
    if (new Date(s.expires) < new Date()) {
      this.deleteSession(idHash)
      return undefined
    }
    return s
  }
  deleteSession(idHash: string) {
    this.db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(idHash)
  }

  // ── Events ──
  appendEvent(from: string, e: GameEvent): StoredEvent {
    return this.appendEvents(from, [e], null)[0]!
  }
  /** Stores all events of one command in a single transaction: either all of them or none. */
  appendEvents(from: string, events: readonly GameEvent[], commandId: string | null): StoredEvent[] {
    const time = new Date().toISOString()
    const insert = this.db.prepare('INSERT INTO events (time, author, json, command_id) VALUES (?, ?, ?, ?)')
    const stored: StoredEvent[] = []
    this.db.exec('BEGIN')
    try {
      for (const e of events) {
        const r = insert.run(time, from, JSON.stringify(e), commandId)
        stored.push({ seq: Number(r.lastInsertRowid), time, from, event: e })
      }
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
    return stored
  }
  /** All events in order. Rows whose JSON cannot be read are skipped and reported through `onCorrupt`. */
  allEvents(onCorrupt?: (c: CorruptEvent) => void): StoredEvent[] {
    const rows = this.db.prepare('SELECT seq, time, author, json FROM events ORDER BY seq').all() as Array<{
      seq: number
      time: string
      author: string
      json: string
    }>
    const out: StoredEvent[] = []
    for (const r of rows) {
      try {
        out.push({ seq: r.seq, time: r.time, from: r.author, event: JSON.parse(r.json) as GameEvent })
      } catch (error) {
        onCorrupt?.({ seq: r.seq, error })
      }
    }
    return out
  }
  /**
   * Takes back the last command that changed the game (chat and free checks are skipped): every event it
   * produced. Events stored before commands had an id are taken back one at a time.
   * Returns how many events were removed (0 = nothing to undo).
   */
  undoLastCommand(): number {
    const rows = this.db.prepare('SELECT seq, json, command_id FROM events ORDER BY seq DESC LIMIT 200').all() as Array<{
      seq: number
      json: string
      command_id: string | null
    }>
    for (const r of rows) {
      let type: string | undefined
      try {
        type = (JSON.parse(r.json) as GameEvent).type
      } catch {
        type = undefined
      }
      if (type === 'chat' || type === 'check') continue
      const result =
        r.command_id === null
          ? this.db.prepare('DELETE FROM events WHERE seq = ?').run(r.seq)
          : this.db.prepare('DELETE FROM events WHERE command_id = ?').run(r.command_id)
      return Number(result.changes)
    }
    return 0
  }

  // ── Content (E-141) ──
  /** All content, sorted by ID within each kind. */
  loadContentRows(): ContentFiles {
    const out = emptyContent()
    const rows = this.db.prepare('SELECT kind, json FROM content ORDER BY kind, id').all() as Array<{ kind: string; json: string }>
    for (const r of rows) if ((CONTENT_KINDS as readonly string[]).includes(r.kind)) out[r.kind as ContentKind].push(JSON.parse(r.json))
    return out
  }
  contentCount(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM content').get() as { n: number }).n
  }
  /** Writes changes in one go (daten null = delete): all or nothing. */
  writeContent(changes: Array<{ kind: ContentKind; id: string; data: unknown | null }>) {
    const now = new Date().toISOString()
    const set = this.db.prepare(
      'INSERT INTO content (kind, id, json, changed) VALUES (?, ?, ?, ?) ON CONFLICT (kind, id) DO UPDATE SET json = excluded.json, changed = excluded.changed',
    )
    const away = this.db.prepare('DELETE FROM content WHERE kind = ? AND id = ?')
    this.db.exec('BEGIN')
    try {
      for (const a of changes) {
        if (a.data === null) away.run(a.kind, a.id)
        else set.run(a.kind, a.id, JSON.stringify(a.data), now)
      }
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }
}

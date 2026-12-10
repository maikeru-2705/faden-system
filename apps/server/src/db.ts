/**
 * Persistenz mit dem in Node eingebauten SQLite (node:sqlite) – eine Datei, keine nativen Pakete (E-62).
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createRequire } from 'node:module'
import type { DatabaseSync as DatabaseSyncTyp } from 'node:sqlite'

// node:sqlite zur Laufzeit laden: Vite (Tests) kennt das neue Modul noch nicht und würde den Import umschreiben.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
import type { Ereignis, GespeichertesEreignis, MusikTitel } from '@faden/game'
import { INHALT_ARTEN, leereInhalte, type InhaltArt, type Inhalte } from '@faden/content/dateien'

export interface SpielerZeile {
  id: string
  name: string
  widerrufen: number
  erstellt: string
}

export interface SitzungZeile {
  rolle: 'sl' | 'spieler'
  spieler_id: string | null
  ablauf: string
}

/** Schema migrations, index + 1 = the user_version they lead to. */
const MIGRATIONS: ReadonlyArray<(db: DatabaseSyncTyp) => void> = [
  // 1: events remember the command that produced them, so undo can take back the whole command
  (db) => db.exec('ALTER TABLE ereignisse ADD COLUMN command_id TEXT'),
]

/** A stored event row that could not be read back. */
export interface CorruptEvent {
  seq: number
  error: unknown
}

export class Datenbank {
  readonly db: DatabaseSyncTyp

  /** Konsistente Kopie der Datenbank in eine Datei (E-101), auch während des Spiels. */
  sichern(ziel: string) {
    this.db.prepare('VACUUM INTO ?').run(ziel)
  }

  constructor(pfad: string) {
    if (pfad !== ':memory:') mkdirSync(dirname(pfad), { recursive: true })
    this.db = new DatabaseSync(pfad)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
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
      -- Inhalte der SL (E-141): Karten, Begegnungen, Szenen, eigene Fähigkeiten, Figuren, Gegner, Kategorien
      CREATE TABLE IF NOT EXISTS inhalte (
        art TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, geaendert TEXT NOT NULL, PRIMARY KEY (art, id)
      );
    `)
    this.migrate()
  }

  /**
   * Ordered schema changes, tracked in PRAGMA user_version. Each one runs once, in its own transaction.
   * Never edit or reorder an entry that has shipped; append a new one instead.
   */
  private migrate() {
    const current = (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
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

  // ── Konfiguration ──
  konfig(schluessel: string): string | undefined {
    const r = this.db.prepare('SELECT wert FROM konfig WHERE schluessel = ?').get(schluessel) as { wert: string } | undefined
    return r?.wert
  }
  setzeKonfig(schluessel: string, wert: string) {
    this.db.prepare('INSERT INTO konfig (schluessel, wert) VALUES (?, ?) ON CONFLICT(schluessel) DO UPDATE SET wert = excluded.wert').run(schluessel, wert)
  }

  // ── Musik (E-75) ──
  musikListe(): MusikTitel[] {
    return this.db.prepare('SELECT id, name, liste, dauer, pos, mime, groesse FROM musik ORDER BY liste, pos, name').all() as unknown as MusikTitel[]
  }
  musikAnlegen(t: MusikTitel) {
    this.db
      .prepare('INSERT INTO musik (id, name, liste, dauer, pos, mime, groesse, erstellt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(t.id, t.name, t.liste, t.dauer, t.pos, t.mime, t.groesse, new Date().toISOString())
  }
  musikAendern(id: string, p: Partial<Pick<MusikTitel, 'name' | 'liste' | 'pos'>>) {
    const alt = this.db.prepare('SELECT name, liste, pos FROM musik WHERE id = ?').get(id) as Pick<MusikTitel, 'name' | 'liste' | 'pos'> | undefined
    if (!alt) return false
    const n = { ...alt, ...p }
    this.db.prepare('UPDATE musik SET name = ?, liste = ?, pos = ? WHERE id = ?').run(n.name, n.liste, n.pos, id)
    return true
  }
  musikLoeschen(id: string) {
    return Number(this.db.prepare('DELETE FROM musik WHERE id = ?').run(id).changes) > 0
  }

  // ── Spieler ──
  spielerAnlegen(id: string, name: string, tokenHash: string) {
    this.db.prepare('INSERT INTO spieler (id, name, token_hash, erstellt) VALUES (?, ?, ?, ?)').run(id, name, tokenHash, new Date().toISOString())
  }
  spielerListe(): SpielerZeile[] {
    return this.db.prepare('SELECT id, name, widerrufen, erstellt FROM spieler ORDER BY erstellt').all() as unknown as SpielerZeile[]
  }
  spielerPerToken(tokenHash: string): SpielerZeile | undefined {
    return this.db.prepare('SELECT id, name, widerrufen, erstellt FROM spieler WHERE token_hash = ?').get(tokenHash) as SpielerZeile | undefined
  }
  spieler(id: string): SpielerZeile | undefined {
    return this.db.prepare('SELECT id, name, widerrufen, erstellt FROM spieler WHERE id = ?').get(id) as SpielerZeile | undefined
  }
  spielerUmbenennen(id: string, name: string) {
    this.db.prepare('UPDATE spieler SET name = ? WHERE id = ?').run(name, id)
  }
  spielerWiderrufen(id: string) {
    this.db.prepare('UPDATE spieler SET widerrufen = 1 WHERE id = ?').run(id)
    this.db.prepare("DELETE FROM sitzungen WHERE rolle = 'spieler' AND spieler_id = ?").run(id)
  }
  spielerNeuesToken(id: string, tokenHash: string) {
    this.db.prepare('UPDATE spieler SET token_hash = ?, widerrufen = 0 WHERE id = ?').run(tokenHash, id)
    this.db.prepare("DELETE FROM sitzungen WHERE rolle = 'spieler' AND spieler_id = ?").run(id)
  }

  // ── Sitzungen ──
  sitzungAnlegen(idHash: string, rolle: 'sl' | 'spieler', spielerId: string | null, tage: number) {
    const jetzt = new Date()
    const ablauf = new Date(jetzt.getTime() + tage * 86_400_000)
    this.db
      .prepare('INSERT INTO sitzungen (id_hash, rolle, spieler_id, erstellt, ablauf) VALUES (?, ?, ?, ?, ?)')
      .run(idHash, rolle, spielerId, jetzt.toISOString(), ablauf.toISOString())
  }
  sitzung(idHash: string): SitzungZeile | undefined {
    const s = this.db.prepare('SELECT rolle, spieler_id, ablauf FROM sitzungen WHERE id_hash = ?').get(idHash) as SitzungZeile | undefined
    if (!s) return undefined
    if (new Date(s.ablauf) < new Date()) {
      this.sitzungLoeschen(idHash)
      return undefined
    }
    return s
  }
  sitzungLoeschen(idHash: string) {
    this.db.prepare('DELETE FROM sitzungen WHERE id_hash = ?').run(idHash)
  }

  // ── Ereignisse ──
  ereignisAnhaengen(von: string, e: Ereignis): GespeichertesEreignis {
    return this.appendEvents(von, [e], null)[0]!
  }
  /** Stores all events of one command in a single transaction: either all of them or none. */
  appendEvents(von: string, events: readonly Ereignis[], commandId: string | null): GespeichertesEreignis[] {
    const zeit = new Date().toISOString()
    const insert = this.db.prepare('INSERT INTO ereignisse (zeit, von, json, command_id) VALUES (?, ?, ?, ?)')
    const stored: GespeichertesEreignis[] = []
    this.db.exec('BEGIN')
    try {
      for (const e of events) {
        const r = insert.run(zeit, von, JSON.stringify(e), commandId)
        stored.push({ seq: Number(r.lastInsertRowid), zeit, von, ereignis: e })
      }
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
    return stored
  }
  /** All events in order. Rows whose JSON cannot be read are skipped and reported through `onCorrupt`. */
  alleEreignisse(onCorrupt?: (c: CorruptEvent) => void): GespeichertesEreignis[] {
    const rows = this.db.prepare('SELECT seq, zeit, von, json FROM ereignisse ORDER BY seq').all() as Array<{
      seq: number
      zeit: string
      von: string
      json: string
    }>
    const out: GespeichertesEreignis[] = []
    for (const r of rows) {
      try {
        out.push({ seq: r.seq, zeit: r.zeit, von: r.von, ereignis: JSON.parse(r.json) as Ereignis })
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
    const rows = this.db.prepare('SELECT seq, json, command_id FROM ereignisse ORDER BY seq DESC LIMIT 200').all() as Array<{
      seq: number
      json: string
      command_id: string | null
    }>
    for (const r of rows) {
      let typ: string | undefined
      try {
        typ = (JSON.parse(r.json) as Ereignis).typ
      } catch {
        typ = undefined
      }
      if (typ === 'chat' || typ === 'probe') continue
      const result =
        r.command_id === null
          ? this.db.prepare('DELETE FROM ereignisse WHERE seq = ?').run(r.seq)
          : this.db.prepare('DELETE FROM ereignisse WHERE command_id = ?').run(r.command_id)
      return Number(result.changes)
    }
    return 0
  }

  // ── Inhalte (E-141) ──
  /** Alle Inhalte, je Art nach ID sortiert. */
  inhalteLaden(): Inhalte {
    const out = leereInhalte()
    const rows = this.db.prepare('SELECT art, json FROM inhalte ORDER BY art, id').all() as Array<{ art: string; json: string }>
    for (const r of rows) if ((INHALT_ARTEN as readonly string[]).includes(r.art)) out[r.art as InhaltArt].push(JSON.parse(r.json))
    return out
  }
  inhalteAnzahl(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM inhalte').get() as { n: number }).n
  }
  /** Schreibt Änderungen in einem Zug (daten null = löschen): ganz oder gar nicht. */
  inhalteSchreiben(aenderungen: Array<{ art: InhaltArt; id: string; daten: unknown | null }>) {
    const jetzt = new Date().toISOString()
    const setzen = this.db.prepare(
      'INSERT INTO inhalte (art, id, json, geaendert) VALUES (?, ?, ?, ?) ON CONFLICT (art, id) DO UPDATE SET json = excluded.json, geaendert = excluded.geaendert',
    )
    const weg = this.db.prepare('DELETE FROM inhalte WHERE art = ? AND id = ?')
    this.db.exec('BEGIN')
    try {
      for (const a of aenderungen) {
        if (a.daten === null) weg.run(a.art, a.id)
        else setzen.run(a.art, a.id, JSON.stringify(a.daten), jetzt)
      }
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }
}

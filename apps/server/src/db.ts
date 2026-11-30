/**
 * Persistenz mit dem in Node eingebauten SQLite (node:sqlite) – eine Datei, keine nativen Pakete (E-62).
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createRequire } from 'node:module'
import type { DatabaseSync as DatabaseSyncTyp } from 'node:sqlite'

// node:sqlite zur Laufzeit laden: Vite (Tests) kennt das neue Modul noch nicht und würde den Import umschreiben.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')
import type { Ereignis, GespeichertesEreignis } from '@faden/game'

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

export class Datenbank {
  readonly db: DatabaseSyncTyp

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
    `)
  }

  // ── Konfiguration ──
  konfig(schluessel: string): string | undefined {
    const r = this.db.prepare('SELECT wert FROM konfig WHERE schluessel = ?').get(schluessel) as { wert: string } | undefined
    return r?.wert
  }
  setzeKonfig(schluessel: string, wert: string) {
    this.db.prepare('INSERT INTO konfig (schluessel, wert) VALUES (?, ?) ON CONFLICT(schluessel) DO UPDATE SET wert = excluded.wert').run(schluessel, wert)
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
    const zeit = new Date().toISOString()
    const r = this.db.prepare('INSERT INTO ereignisse (zeit, von, json) VALUES (?, ?, ?)').run(zeit, von, JSON.stringify(e))
    return { seq: Number(r.lastInsertRowid), zeit, von, ereignis: e }
  }
  alleEreignisse(): GespeichertesEreignis[] {
    const rows = this.db.prepare('SELECT seq, zeit, von, json FROM ereignisse ORDER BY seq').all() as Array<{ seq: number; zeit: string; von: string; json: string }>
    return rows.map((r) => ({ seq: r.seq, zeit: r.zeit, von: r.von, ereignis: JSON.parse(r.json) as Ereignis }))
  }
  /** Entfernt das letzte Ereignis, das nicht Chat oder Probe ist. Gibt seine seq zurück. */
  letztesSpielereignisLoeschen(): number | null {
    const rows = this.db.prepare('SELECT seq, json FROM ereignisse ORDER BY seq DESC LIMIT 200').all() as Array<{ seq: number; json: string }>
    for (const r of rows) {
      const typ = (JSON.parse(r.json) as Ereignis).typ
      if (typ === 'chat' || typ === 'probe') continue
      this.db.prepare('DELETE FROM ereignisse WHERE seq = ?').run(r.seq)
      return r.seq
    }
    return null
  }
}

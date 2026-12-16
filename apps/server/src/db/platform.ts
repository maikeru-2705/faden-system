/**
 * The platform database (data/platform.db): accounts, their sessions, campaigns, who plays in which campaign,
 * invitations and sign-up links. Each campaign keeps its own game database (db/index.ts) in its own folder.
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createRequire } from 'node:module'
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite'

import { refuseNewer } from './index.ts'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

export type CampaignRole = 'gm' | 'player'

export interface AccountRow {
  id: string
  name: string
  password_hash: string
  is_admin: number
  created: string
}

export interface CampaignRow {
  id: string
  name: string
  description: string
  dir: string
  created: string
  archived: number
}

export interface MembershipRow {
  campaign_id: string
  account_id: string
  role: CampaignRole
  /** The player's ID inside the campaign (figures name it as their owner); null for the GM. */
  player_id: string | null
}

export interface InviteRow {
  campaign_id: string
  player_id: string
  used_by: string | null
}

/** Migrations, index + 1 = the user_version they lead to. Never change one that has shipped; append. */
const MIGRATIONS: ReadonlyArray<(db: DatabaseSyncType) => void> = [
  (db) =>
    db.exec(`
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
        is_admin INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL
      );
      CREATE TABLE sessions (
        id_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        created TEXT NOT NULL, expires TEXT NOT NULL
      );
      CREATE TABLE campaigns (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', dir TEXT NOT NULL,
        created TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE memberships (
        campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        role TEXT NOT NULL, player_id TEXT, created TEXT NOT NULL,
        PRIMARY KEY (campaign_id, account_id)
      );
      CREATE UNIQUE INDEX memberships_player ON memberships (campaign_id, player_id) WHERE player_id IS NOT NULL;
      CREATE TABLE invites (
        token_hash TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
        player_id TEXT NOT NULL, used_by TEXT, created TEXT NOT NULL
      );
      CREATE TABLE signup_links (
        token_hash TEXT PRIMARY KEY, created_by TEXT NOT NULL, created TEXT NOT NULL, expires TEXT NOT NULL, used_by TEXT
      );
    `),
]

const now = () => new Date().toISOString()
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

export class PlatformDatabase {
  readonly db: DatabaseSyncType

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    refuseNewer(this.db, MIGRATIONS.length, path)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec('PRAGMA foreign_keys = ON')
    this.migrate()
  }

  close() {
    this.db.close()
  }

  /** Consistent copy of the database into a file, also while the server runs. */
  backup(target: string) {
    this.db.prepare('VACUUM INTO ?').run(target)
  }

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

  private depth = 0
  /** Runs `work` in one transaction: all of it or nothing. Inside another transaction it simply joins it. */
  transaction<T>(work: () => T): T {
    if (this.depth > 0) return work()
    this.db.exec('BEGIN')
    this.depth++
    try {
      const result = work()
      this.db.exec('COMMIT')
      return result
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    } finally {
      this.depth--
    }
  }

  // ── Accounts ──
  accountCount(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM accounts').get() as { n: number }).n
  }
  createAccount(a: { id: string; name: string; passwordHash: string; isAdmin: boolean }) {
    this.db
      .prepare('INSERT INTO accounts (id, name, password_hash, is_admin, created) VALUES (?, ?, ?, ?, ?)')
      .run(a.id, a.name, a.passwordHash, a.isAdmin ? 1 : 0, now())
  }
  account(id: string): AccountRow | undefined {
    return this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as AccountRow | undefined
  }
  /** Names are compared without regard to case: "Mira" and "mira" are the same account. */
  accountByName(name: string): AccountRow | undefined {
    return this.db.prepare('SELECT * FROM accounts WHERE name = ? COLLATE NOCASE').get(name) as AccountRow | undefined
  }
  listAccounts(): Array<Omit<AccountRow, 'password_hash'>> {
    return this.db.prepare('SELECT id, name, is_admin, created FROM accounts ORDER BY name COLLATE NOCASE').all() as unknown as Array<
      Omit<AccountRow, 'password_hash'>
    >
  }
  setPassword(accountId: string, passwordHash: string) {
    this.db.prepare('UPDATE accounts SET password_hash = ? WHERE id = ?').run(passwordHash, accountId)
  }
  /** The admin flag of the first account; others get it only by hand. */
  admins(): AccountRow[] {
    return this.db.prepare('SELECT * FROM accounts WHERE is_admin = 1').all() as unknown as AccountRow[]
  }

  // ── Sessions ──
  createSession(idHash: string, accountId: string, days: number) {
    this.db.prepare('INSERT INTO sessions (id_hash, account_id, created, expires) VALUES (?, ?, ?, ?)').run(idHash, accountId, now(), inDays(days))
  }
  /** The account of a session; an expired session is removed. */
  sessionAccount(idHash: string): string | undefined {
    const s = this.db.prepare('SELECT account_id, expires FROM sessions WHERE id_hash = ?').get(idHash) as { account_id: string; expires: string } | undefined
    if (!s) return undefined
    if (new Date(s.expires) < new Date()) {
      this.deleteSession(idHash)
      return undefined
    }
    return s.account_id
  }
  deleteSession(idHash: string) {
    this.db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(idHash)
  }
  /** Logs an account out everywhere except, optionally, the current session (after a password change). */
  deleteSessionsOf(accountId: string, except?: string) {
    this.db.prepare('DELETE FROM sessions WHERE account_id = ? AND id_hash IS NOT ?').run(accountId, except ?? null)
  }

  // ── Campaigns ──
  createCampaign(c: { id: string; name: string; description?: string; dir: string }) {
    this.db.prepare('INSERT INTO campaigns (id, name, description, dir, created) VALUES (?, ?, ?, ?, ?)').run(c.id, c.name, c.description ?? '', c.dir, now())
  }
  campaign(id: string): CampaignRow | undefined {
    return this.db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id) as CampaignRow | undefined
  }
  campaigns(): CampaignRow[] {
    return this.db.prepare('SELECT * FROM campaigns ORDER BY created').all() as unknown as CampaignRow[]
  }
  /** Where the campaign's folder is: relative to the data folder, or absolute for a folder outside it. */
  setCampaignDir(id: string, dir: string) {
    this.db.prepare('UPDATE campaigns SET dir = ? WHERE id = ?').run(dir, id)
  }
  campaignCount(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM campaigns').get() as { n: number }).n
  }
  updateCampaign(id: string, p: { name?: string; description?: string; archived?: boolean }) {
    const old = this.campaign(id)
    if (!old) return false
    this.db
      .prepare('UPDATE campaigns SET name = ?, description = ?, archived = ? WHERE id = ?')
      .run(p.name ?? old.name, p.description ?? old.description, p.archived === undefined ? old.archived : p.archived ? 1 : 0, id)
    return true
  }
  /** Campaigns nobody leads yet (the campaign of an install from before the platform, until the first setup). */
  campaignsWithoutGm(): CampaignRow[] {
    return this.db
      .prepare("SELECT * FROM campaigns c WHERE NOT EXISTS (SELECT 1 FROM memberships m WHERE m.campaign_id = c.id AND m.role = 'gm') ORDER BY created")
      .all() as unknown as CampaignRow[]
  }
  /** The campaigns an account belongs to, with its role there. */
  campaignsOf(accountId: string): Array<CampaignRow & { role: CampaignRole; player_id: string | null }> {
    return this.db
      .prepare(
        `SELECT c.*, m.role, m.player_id FROM memberships m JOIN campaigns c ON c.id = m.campaign_id
         WHERE m.account_id = ? ORDER BY c.archived, c.created`,
      )
      .all(accountId) as unknown as Array<CampaignRow & { role: CampaignRole; player_id: string | null }>
  }

  // ── Memberships ──
  addMember(m: { campaignId: string; accountId: string; role: CampaignRole; playerId: string | null }) {
    this.db
      .prepare('INSERT INTO memberships (campaign_id, account_id, role, player_id, created) VALUES (?, ?, ?, ?, ?)')
      .run(m.campaignId, m.accountId, m.role, m.playerId, now())
  }
  membership(campaignId: string, accountId: string): MembershipRow | undefined {
    return this.db
      .prepare('SELECT campaign_id, account_id, role, player_id FROM memberships WHERE campaign_id = ? AND account_id = ?')
      .get(campaignId, accountId) as MembershipRow | undefined
  }
  members(campaignId: string): Array<MembershipRow & { account_name: string }> {
    return this.db
      .prepare(
        `SELECT m.campaign_id, m.account_id, m.role, m.player_id, a.name AS account_name FROM memberships m
         JOIN accounts a ON a.id = m.account_id WHERE m.campaign_id = ? ORDER BY m.created`,
      )
      .all(campaignId) as unknown as Array<MembershipRow & { account_name: string }>
  }
  /** Frees a seat: the account that held this player leaves the campaign (revoked or re-invited). */
  removePlayerMember(campaignId: string, playerId: string) {
    this.db.prepare('DELETE FROM memberships WHERE campaign_id = ? AND player_id = ?').run(campaignId, playerId)
  }

  // ── Invitations: one open link per seat ──
  /** A new link for a seat replaces any earlier one. */
  createInvite(tokenHash: string, campaignId: string, playerId: string) {
    this.transaction(() => {
      this.db.prepare('DELETE FROM invites WHERE campaign_id = ? AND player_id = ?').run(campaignId, playerId)
      this.db.prepare('INSERT INTO invites (token_hash, campaign_id, player_id, created) VALUES (?, ?, ?, ?)').run(tokenHash, campaignId, playerId, now())
    })
  }
  invite(tokenHash: string): InviteRow | undefined {
    return this.db.prepare('SELECT campaign_id, player_id, used_by FROM invites WHERE token_hash = ?').get(tokenHash) as InviteRow | undefined
  }
  markInviteUsed(tokenHash: string, accountId: string) {
    this.db.prepare('UPDATE invites SET used_by = ? WHERE token_hash = ?').run(accountId, tokenHash)
  }
  deleteInvites(campaignId: string, playerId: string) {
    this.db.prepare('DELETE FROM invites WHERE campaign_id = ? AND player_id = ?').run(campaignId, playerId)
  }

  // ── Sign-up links (from the admin, for people who should get an account without a campaign invite) ──
  createSignupLink(tokenHash: string, createdBy: string, days: number) {
    this.db.prepare('INSERT INTO signup_links (token_hash, created_by, created, expires) VALUES (?, ?, ?, ?)').run(tokenHash, createdBy, now(), inDays(days))
  }
  /** Valid = exists, unused and not expired. */
  signupLinkValid(tokenHash: string): boolean {
    const r = this.db.prepare('SELECT expires, used_by FROM signup_links WHERE token_hash = ?').get(tokenHash) as
      { expires: string; used_by: string | null } | undefined
    return !!r && r.used_by === null && new Date(r.expires) > new Date()
  }
  useSignupLink(tokenHash: string, accountId: string) {
    this.db.prepare('UPDATE signup_links SET used_by = ? WHERE token_hash = ?').run(accountId, tokenHash)
  }
}

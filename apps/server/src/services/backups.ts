/**
 * Automatic backups: once per calendar day (at start, or as soon as the day changes while the server runs) a
 * consistent copy of the platform database and of every campaign's database goes into data/backups/<date>/.
 * The newest few days are kept. Media (music, images, sounds) are not part of it; they only change when the GM
 * uploads something, and copying data/ covers them.
 *
 * Restoring: stop the server, copy platform.db back into the data folder and <campaign>.db over the campaign's
 * faden.db.
 */
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import type { CampaignRow, PlatformDatabase } from '../db/platform.ts'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

const DAY = /^\d{4}-\d{2}-\d{2}$/
/** Calendar day in local time, as the folder name. */
const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export interface BackupOptions {
  dataDir: string
  platform: PlatformDatabase
  /** Path of a campaign's database file. */
  campaignDb: (row: CampaignRow) => string
  /** How many days to keep (default 7). */
  keep?: number
  log: { info: (o: object, msg: string) => void; error: (o: object, msg: string) => void }
  now?: () => Date
  /** How often to look whether a backup is due (ms, default half an hour). */
  checkEveryMs?: number
}

export class BackupService {
  readonly dir: string
  readonly keep: number
  private timer?: NodeJS.Timeout

  constructor(private readonly o: BackupOptions) {
    this.dir = join(o.dataDir, 'backups')
    this.keep = o.keep ?? 7
  }

  /** The finished backups, oldest first. */
  list(): string[] {
    if (!existsSync(this.dir)) return []
    return readdirSync(this.dir)
      .filter((name) => DAY.test(name))
      .sort()
  }

  /** The newest backup: its day and when it was written. */
  latest(): { day: string; at: string } | null {
    const day = this.list().at(-1)
    return day ? { day, at: statSync(join(this.dir, day)).mtime.toISOString() } : null
  }

  /** Writes today's backup unless there is one already. Returns whether it wrote one. */
  runIfDue(): boolean {
    const day = dayOf((this.o.now ?? (() => new Date()))())
    if (this.list().includes(day)) return false
    this.run(day)
    return true
  }

  private run(day: string) {
    // Written under a temporary name first: a half-written folder never counts as a backup
    const tmp = join(this.dir, `${day}.tmp`)
    rmSync(tmp, { recursive: true, force: true })
    mkdirSync(tmp, { recursive: true })
    this.o.platform.backup(join(tmp, 'platform.db'))
    let campaigns = 0
    for (const row of this.o.platform.campaigns()) {
      const source = this.o.campaignDb(row)
      if (!existsSync(source)) continue
      try {
        // A connection of its own: works whether or not the campaign is open, and never touches its live handle
        const db = new DatabaseSync(source)
        try {
          db.prepare('VACUUM INTO ?').run(join(tmp, `${row.id}.db`))
          campaigns++
        } finally {
          db.close()
        }
      } catch (err) {
        this.o.log.error({ err, campaign: row.id }, 'backup of a campaign failed; the others go on')
      }
    }
    // On Windows a virus scanner or the indexer may hold the fresh files for a moment: try a few times
    for (let attempt = 1; ; attempt++) {
      try {
        renameSync(tmp, join(this.dir, day))
        break
      } catch (err) {
        if (attempt >= 5) throw err
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200)
      }
    }
    for (const old of this.list().slice(0, -this.keep)) rmSync(join(this.dir, old), { recursive: true, force: true })
    this.o.log.info({ day, campaigns, dir: this.dir }, 'backup written')
  }

  /** Backs up now if today's is missing, then keeps looking. A failed backup must never stop the server. */
  start() {
    const attempt = () => {
      try {
        this.runIfDue()
      } catch (err) {
        this.o.log.error({ err }, 'backup failed')
      }
    }
    attempt()
    this.timer = setInterval(attempt, this.o.checkEveryMs ?? 30 * 60_000)
    this.timer.unref()
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
  }
}

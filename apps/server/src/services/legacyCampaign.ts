/**
 * An install from before the platform had one game in data/faden.db. On the first start with the platform it
 * becomes the first campaign – in place, nothing is moved or copied – and its invitation links keep working
 * (they now lead to joining with an account). The first account set up becomes its GM (routes/platform.ts).
 */
import { basename, dirname } from 'node:path'
import { existsSync } from 'node:fs'
import { CONFIG, Database } from '../db/index.ts'
import type { PlatformDatabase } from '../db/platform.ts'

export const LEGACY_CAMPAIGN_ID = 'erste'

export function adoptLegacyCampaign(platform: PlatformDatabase, dbPath: string): { adopted: boolean; reason?: string } {
  if (platform.campaignCount() > 0 || !existsSync(dbPath)) return { adopted: false }
  if (basename(dbPath) !== 'faden.db')
    return { adopted: false, reason: `Die Datenbank muss faden.db heißen, um als Kampagne übernommen zu werden (${dbPath}).` }
  const db = new Database(dbPath)
  try {
    const used = db.contentCount() > 0 || db.eventCount() > 0 || db.listPlayers().length > 0 || db.config(CONFIG.gmPassword) !== undefined
    if (!used) return { adopted: false }
    platform.transaction(() => {
      platform.createCampaign({ id: LEGACY_CAMPAIGN_ID, name: 'Erste Kampagne', description: '', dir: dirname(dbPath) })
      for (const seat of db.playerTokens()) if (!seat.revoked) platform.createInvite(seat.token_hash, LEGACY_CAMPAIGN_ID, seat.id)
    })
    return { adopted: true }
  } finally {
    db.close()
  }
}

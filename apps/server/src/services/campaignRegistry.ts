/**
 * All campaigns of the platform: opens a campaign's runtime on first use and keeps it open; creates new
 * campaigns in data/campaigns/<id>/ (empty, from a starter, or as a copy of another campaign).
 */
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { FastifyBaseLogger } from 'fastify'
import { knownPlugins, pluginTerms, resolveTerms, termsDiff, type Content, type TermsChange } from '@faden/content'
import { CONTENT_KINDS, type ContentFiles } from '@faden/content/contentFiles'
import { CONFIG, Database } from '../db/index.ts'
import { setCampaignPacks } from './contentStore.ts'
import type { PlatformDatabase } from '../db/platform.ts'
import { campaignPaths } from '../dataPaths.ts'
import { createCampaignRuntime, type CampaignRuntime, type RuntimeOptions } from '../campaign/runtime.ts'
import { shortId } from '../security.ts'

export type Preset = { kind: 'empty' } | { kind: 'starter'; content: ContentFiles } | { kind: 'copy'; from: string }

export class CampaignRegistry {
  private readonly open = new Map<string, CampaignRuntime>()
  /** Databases this registry opened itself (closed with it; attached ones belong to the caller). */
  private readonly ownDatabases: Database[] = []

  constructor(
    private readonly platform: PlatformDatabase,
    /** Where new campaigns get their folder (data/campaigns). */
    private readonly campaignsDir: string,
    private readonly log: FastifyBaseLogger,
  ) {}

  /** The running campaign, opened on first use; undefined if there is no such campaign. */
  get(id: string): CampaignRuntime | undefined {
    const running = this.open.get(id)
    if (running) return running
    const row = this.platform.campaign(id)
    if (!row) return undefined
    const paths = campaignPaths(row.dir)
    const db = new Database(paths.dbPath)
    this.ownDatabases.push(db)
    const runtime = createCampaignRuntime({ id, platform: this.platform, log: this.log, db, ...paths })
    this.open.set(id, runtime)
    return runtime
  }

  /** Puts a runtime with the given database and folders in place (tests; a campaign row must exist). */
  attach(options: Omit<RuntimeOptions, 'platform' | 'log'> & { content?: Content }): CampaignRuntime {
    const runtime = createCampaignRuntime({ ...options, platform: this.platform, log: this.log })
    this.open.set(options.id, runtime)
    return runtime
  }

  loaded(): Iterable<CampaignRuntime> {
    return this.open.values()
  }

  /**
   * Creates a campaign and makes `accountId` its GM. Content for a starter is validated by the caller;
   * a copy takes over all content plus images, sounds and crit animations (not the game, players or music).
   */
  create(accountId: string, input: { name: string; description: string; preset: Preset; packs?: readonly string[]; terms?: TermsChange }): string {
    const id = this.freeId()
    const dir = resolve(this.campaignsDir, id)
    mkdirSync(dir, { recursive: true })
    const target = campaignPaths(dir)
    const db = new Database(target.dbPath)
    const packs = knownPlugins(input.packs ?? [])
    setCampaignPacks(db, packs)
    db.setConfig(CONFIG.terms, JSON.stringify(termsDiff(resolveTerms(...pluginTerms(packs)), resolveTerms(...pluginTerms(packs), input.terms))))
    if (input.preset.kind === 'starter') {
      const files = input.preset.content
      db.writeContent(CONTENT_KINDS.flatMap((kind) => (files[kind] as Array<{ id: string }>).map((x) => ({ kind, id: x.id, data: x }))))
    }
    if (input.preset.kind === 'copy') {
      const source = this.get(input.preset.from)
      const sourceRow = this.platform.campaign(input.preset.from)
      if (!source || !sourceRow) throw new Error('Quelle nicht gefunden.')
      const rows = source.db.loadContentRows()
      for (const p of source.store.content.ownPlugins) db.writePlugin(p.id, p)
      setCampaignPacks(db, source.store.content.packs, source.store.content.ownPlugins)
      db.setConfig(CONFIG.terms, JSON.stringify(source.store.content.ownTerms))
      db.writeContent(CONTENT_KINDS.flatMap((kind) => (rows[kind] as Array<{ id: string }>).map((x) => ({ kind, id: x.id, data: x }))))
      const from = campaignPaths(sourceRow.dir)
      for (const key of ['imageDir', 'soundsDir', 'critAnimationsDir'] as const) if (existsSync(from[key])) cpSync(from[key], target[key], { recursive: true })
    }
    db.db.close()
    this.platform.transaction(() => {
      this.platform.createCampaign({ id, name: input.name, description: input.description, dir })
      this.platform.addMember({ campaignId: id, accountId, role: 'gm', playerId: null })
    })
    return id
  }

  close() {
    for (const r of this.open.values()) r.close()
    this.open.clear()
    for (const db of this.ownDatabases.splice(0)) db.close()
  }

  private freeId(): string {
    for (;;) {
      const id = shortId()
        .replace(/[^A-Za-z0-9]/g, '')
        .toLowerCase()
      if (id.length >= 6 && !this.platform.campaign(id) && !existsSync(join(this.campaignsDir, id))) return id
    }
  }
}

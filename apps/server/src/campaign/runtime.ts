/**
 * One running campaign: its game database, content, game state, live connections and media services.
 * The platform (app.ts) opens one runtime per campaign on first use (services/campaignRegistry.ts).
 */
import type { FastifyBaseLogger } from 'fastify'
import type { WebSocket } from 'ws'
import {
  ContentError,
  coreData,
  knownPlugins,
  loadContent,
  pluginTerms,
  resolveTerms,
  termsDiff,
  withOwnContent,
  type Content,
  type TermsChange,
  parsePlugin,
  type Plugin,
} from '@faden/content'
import type { ContentKind } from '@faden/content/contentFiles'
import { CONFIG, type Database } from '../db/index.ts'
import type { PlatformDatabase } from '../db/platform.ts'
import { projectLogFor, projectStateFor, LOG_LENGTH, projectContentFor, projectImagesFor } from '../projection.ts'
import { GameSession } from '../services/gameSession.ts'
import { PluginRunner } from '../services/pluginRunner.ts'
import { MusicService } from '../services/music.ts'
import { ImageService } from '../services/images.ts'
import { SoundService } from '../services/sounds.ts'
import { CritAnimationService } from '../services/critAnimations.ts'
import { contentFromDatabase, checkContentChanges, rawContent, setCampaignPacks } from '../services/contentStore.ts'

/** Who is looking: GM or player of this campaign (id = the player's ID inside the campaign, null for the GM). */
export interface Me {
  role: 'gm' | 'player'
  id: string | null
  name: string
  accountId?: string
}

export interface Connection {
  socket: WebSocket
  me: Me
}

export type Change = { kind: ContentKind; id: string; data: unknown | null }
export type Result = { ok: true } | { ok: false; code: number; error: string; problems?: string[] }

export interface RuntimeOptions {
  id: string
  db: Database
  platform: PlatformDatabase
  log: FastifyBaseLogger
  /** Content at start; without it the content comes from the database (as when the server runs). */
  content?: Content
  musicDir?: string
  imageDir?: string
  soundsDir?: string
  critAnimationsDir?: string
}

export function createCampaignRuntime(opt: RuntimeOptions) {
  const { db, platform, log } = opt
  /** The loaded content; replaced as a whole when the GM changes something. */
  const store: { content: Content } = {
    content:
      opt.content ??
      contentFromDatabase(db, (skipped) => {
        for (const s of skipped)
          log.error({ campaign: opt.id, kind: s.kind, id: s.id, problems: s.problems }, 'stored content does not load; left out until it is fixed')
      }),
  }
  const session = new GameSession(db, log)
  const connections = new Set<Connection>()
  /** The plugins' rule scripts; they follow the content, rebuilt only when a script or the switched-on list changes. */
  const runner = new PluginRunner()
  const rules = () => {
    if (runner.update(store.content))
      for (const [plugin, error] of runner.errors) log.warn({ campaign: opt.id, plugin, error }, 'plugin rule script does not load')
    return runner
  }

  /** State and log as this viewer may see them (projection.ts): players get no GM secrets. */
  const stateFor = (me: Me) => projectStateFor(me, session.state, store.content)
  const logFor = (me: Me) => projectLogFor(me, session.events, session.state, store.content).slice(-LOG_LENGTH)
  const send = (v: Connection, message: unknown) => {
    if (v.socket.readyState === v.socket.OPEN) v.socket.send(JSON.stringify(message))
  }
  const broadcast = (message: unknown) => {
    for (const v of connections) send(v, message)
  }
  const present = () => {
    const online = new Map<string, string>()
    for (const v of connections) online.set(v.me.id ?? 'gm', v.me.name)
    return [...online.entries()].map(([id, name]) => ({ id, name }))
  }
  /** The seats of the campaign; the GM also sees revoked ones and which account holds each seat. */
  const playersFor = (me: Me) => {
    const holders = new Map(
      platform
        .members(opt.id)
        .filter((m) => m.player_id)
        .map((m) => [m.player_id!, m.account_name]),
    )
    return db
      .listPlayers()
      .filter((s) => !s.revoked || me.role === 'gm')
      .map((s) => ({ id: s.id, name: s.name, revoked: !!s.revoked, ...(me.role === 'gm' ? { account: holders.get(s.id) ?? null } : {}) }))
  }
  const sendPresence = () => {
    for (const v of connections) send(v, { type: 'presence', online: present(), player: playersFor(v.me) })
  }
  const sendState = () => {
    for (const v of connections) send(v, { type: 'state', state: stateFor(v.me), events: logFor(v.me) })
  }

  const musicData = () => (music ? { status: music.status, title: music.trackTitle(), now: Date.now() } : null)
  const music = opt.musicDir ? new MusicService(db, opt.musicDir, () => broadcast({ type: 'music', music: musicData() })) : null
  /** The image list as this viewer may see it: players get no images of hidden scenes or of maps not in play. */
  const imagesFor = (me: Me) => projectImagesFor(me, images?.list() ?? {}, session.state)
  const sendImages = (only?: (v: Connection) => boolean) => {
    for (const v of connections) if (!only || only(v)) send(v, { type: 'images', images: imagesFor(v.me) })
  }
  const images: ImageService | null = opt.imageDir ? new ImageService(opt.imageDir, () => sendImages()) : null
  const sounds = opt.soundsDir ? new SoundService(opt.soundsDir, () => broadcast({ type: 'sounds' })) : null
  const critAnimations = opt.critAnimationsDir
    ? new CritAnimationService(opt.critAnimationsDir, () => broadcast({ type: 'critAnimations', ...critAnimations!.answer() }))
    : null

  const contentFor = (me: Me) => projectContentFor(me, session.state, store.content, rules().actions())
  /** Everyone gets the content again; what players may see of the images changes with it (scene shown, map in play). */
  const sendContent = () => {
    for (const v of connections) send(v, { type: 'content', content: contentFor(v.me) })
    if (images) sendImages((v) => v.me.role !== 'gm')
  }
  /**
   * Checks all content with the changes (`data: null` = delete). Only if everything fits are they stored
   * and every connection gets the new content.
   */
  const changeContent = (
    changes: Change[],
    { atMost = 100, checkOnly = false, addPacks = [] as readonly string[], addPlugins = [] as readonly Plugin[] } = {},
  ): Result => {
    const checked = checkContentChanges(store.content, session.state, changes, atMost, addPacks, addPlugins)
    if (!checked.ok) return checked
    const next = checked.next
    if (checkOnly) return { ok: true }
    for (const p of next.ownPlugins) if (!store.content.ownPlugins.some((o) => o.id === p.id)) db.writePlugin(p.id, p)
    if (next.packs.join() !== store.content.packs.join()) setCampaignPacks(db, next.packs, next.ownPlugins)
    db.writeContent(changes.map(({ kind, id, data }) => ({ kind, id, data: data === null ? null : (next[kind] as ReadonlyMap<string, unknown>).get(id) })))
    store.content = next
    sendContent()
    return { ok: true }
  }

  /**
   * Rule packs and names of the campaign (GM). The content must still load with the new packs (Faden's content
   * needs the Faden pack); only the names that differ from the packs' are stored.
   */
  const changeRules = (input: { packs: readonly string[]; terms?: TermsChange }): Result => {
    const plugins = store.content.ownPlugins
    const packs = knownPlugins(input.packs, plugins)
    const wanted = resolveTerms(...pluginTerms(packs, plugins), input.terms)
    const own = termsDiff(resolveTerms(...pluginTerms(packs, plugins)), wanted)
    let next: Content
    try {
      next = loadContent(withOwnContent({ ...coreData(packs, plugins), terms: own }, rawContent(store.content)))
    } catch (err) {
      if (err instanceof ContentError)
        return { ok: false, code: 400, error: 'Die Inhalte der Kampagne passen nicht zu diesen Plugins.', problems: err.problems }
      throw err
    }
    setCampaignPacks(db, packs, plugins)
    db.setConfig(CONFIG.terms, JSON.stringify(own))
    store.content = next
    sendContent()
    return { ok: true }
  }

  /**
   * Stores (data) or deletes (null) an own plugin (GM). Its content must load together with the campaign's when it
   * is switched on; a deleted plugin is switched off, and the campaign's content must still load without it.
   */
  const savePlugin = (id: string, data: unknown, { checkOnly = false } = {}): Result => {
    let plugin: Plugin | null = null
    if (data !== null) {
      const parsed = parsePlugin({ ...(data && typeof data === 'object' ? data : {}), id })
      if (!parsed.plugin) return { ok: false, code: 400, error: 'Das Plugin ist unvollständig.', problems: parsed.problems }
      plugin = parsed.plugin
    } else if (!store.content.ownPlugins.some((p) => p.id === id)) return { ok: false, code: 404, error: 'Dieses Plugin gibt es nicht.' }
    const plugins = [...store.content.ownPlugins.filter((p) => p.id !== id), ...(plugin ? [plugin] : [])]
    const packs = plugin ? store.content.packs : store.content.packs.filter((p) => p !== id)
    const build = (on: readonly string[]) => loadContent(withOwnContent({ ...coreData(on, plugins), terms: store.content.ownTerms }, rawContent(store.content)))
    let next: Content
    try {
      next = build(packs)
      // Switched off, it must still work once it is switched on
      if (plugin && !packs.includes(plugin.id)) build([...packs, plugin.id])
    } catch (err) {
      if (err instanceof ContentError) return { ok: false, code: 400, error: 'Das Plugin passt nicht zu den Inhalten der Kampagne.', problems: err.problems }
      throw err
    }
    if (checkOnly) return { ok: true }
    db.writePlugin(id, plugin)
    if (packs.join() !== store.content.packs.join()) setCampaignPacks(db, packs, plugins)
    store.content = next
    sendContent()
    return { ok: true }
  }

  /** Closes the live connections of one player (seat revoked or handed to someone else). */
  const disconnectPlayer = (playerId: string, reason: string) => {
    for (const v of connections) if (v.me.id === playerId) v.socket.close(4001, reason)
  }

  const close = () => {
    for (const v of connections) v.socket.close(1001, 'Server wird beendet')
    music?.end()
    runner.dispose()
  }

  return {
    id: opt.id,
    db,
    store,
    session,
    connections,
    stateFor,
    logFor,
    send,
    present,
    playersFor,
    sendPresence,
    sendState,
    musicData,
    music,
    images,
    imagesFor,
    sounds,
    critAnimations,
    contentFor,
    sendContent,
    changeContent,
    changeRules,
    savePlugin,
    rules,
    disconnectPlayer,
    close,
  }
}
export type CampaignRuntime = ReturnType<typeof createCampaignRuntime>

/**
 * The platform around the campaigns: first setup, login, accounts, joining a campaign through an invitation,
 * sign-up links from the admin, creating and editing campaigns.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { TermsChange } from '@faden/content'
import type { ContentFiles } from '@faden/content/contentFiles'
import { CONFIG } from '../db/index.ts'
import type { PlatformDatabase } from '../db/platform.ts'
import type { Sessions } from '../auth.ts'
import type { CampaignRegistry, CampaignSeed } from '../services/campaignRegistry.ts'
import type { BackupService } from '../services/backups.ts'
import { passwordHash, secretHash, secretValue, shortId, verifyPassword } from '../security.ts'

export const PASSWORD_MIN = 8
const NAME_MAX = 40
const SIGNUP_DAYS = 14

export interface PlatformRouteOptions {
  /** Code printed to the server log at start; needed for the first setup (nobody else can claim the server). */
  setupCode?: string
  /** Automatic backups, if the server runs them. */
  backups?: BackupService
  /** Content of the fantasy starter (packages/content/starters/fantasy), validated at start. */
  starter?: ContentFiles
}

type Body = Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export function registerPlatformRoutes(
  app: FastifyInstance,
  platform: PlatformDatabase,
  registry: CampaignRegistry,
  sessions: Sessions,
  opt: PlatformRouteOptions,
) {
  const { accountFrom, startSession, endSession, loggedIn, adminOnly, sessionId } = sessions
  const RATE = { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }

  /** Name and password of a new account, or the reason they cannot be used. */
  const checkNewAccount = (b: Body): { name: string; password: string } | string => {
    const name = text(b.name)
    const password = typeof b.password === 'string' ? b.password : ''
    if (name.length < 2 || name.length > NAME_MAX) return `Der Name braucht 2 bis ${NAME_MAX} Zeichen.`
    if (password.length < PASSWORD_MIN) return `Das Passwort braucht mindestens ${PASSWORD_MIN} Zeichen.`
    if (platform.accountByName(name)) return 'Diesen Namen gibt es schon.'
    return { name, password }
  }
  const createAccount = async (name: string, password: string, isAdmin = false) => {
    const id = shortId()
    platform.createAccount({ id, name, passwordHash: await passwordHash(password), isAdmin })
    return id
  }
  const meAnswer = (accountId: string) => {
    const a = platform.account(accountId)!
    return {
      account: { id: a.id, name: a.name, isAdmin: a.is_admin === 1 },
      campaigns: platform.campaignsOf(a.id).map((c) => ({ id: c.id, name: c.name, description: c.description, role: c.role, archived: c.archived === 1 })),
    }
  }

  // ── First setup ─────────────────────────────────────────────────────────────
  app.get('/api/status', async () => ({ setupNeeded: platform.accountCount() === 0, starter: !!opt.starter }))

  /**
   * The first account becomes admin and GM of every campaign that has no GM yet (the campaign of an install
   * from before the platform). It needs the code from the server log, or the old GM password of such a campaign.
   */
  app.post('/api/setup', RATE, async (req, reply) => {
    if (platform.accountCount() > 0) return reply.code(409).send({ error: 'Die Plattform ist schon eingerichtet.' })
    const b = (req.body ?? {}) as Body
    const code = typeof b.code === 'string' ? b.code.trim() : ''
    const orphans = platform.campaignsWithoutGm()
    let unlocked = !!opt.setupCode && code === opt.setupCode
    for (const c of orphans) {
      if (unlocked) break
      const saved = registry.get(c.id)?.db.config(CONFIG.gmPassword)
      if (saved && code && (await verifyPassword(code, saved))) unlocked = true
    }
    if (!unlocked) return reply.code(403).send({ error: 'Der Einrichtungscode stimmt nicht.' })
    const checked = checkNewAccount(b)
    if (typeof checked === 'string') return reply.code(400).send({ error: checked })
    const id = await createAccount(checked.name, checked.password, true)
    platform.transaction(() => {
      for (const c of orphans) platform.addMember({ campaignId: c.id, accountId: id, role: 'gm', playerId: null })
    })
    startSession(reply, id)
    return meAnswer(id)
  })

  // ── Login ───────────────────────────────────────────────────────────────────
  app.post('/api/login', RATE, async (req, reply) => {
    const b = (req.body ?? {}) as Body
    const a = platform.accountByName(text(b.name))
    // The same answer for an unknown name and a wrong password
    if (!a || typeof b.password !== 'string' || !(await verifyPassword(b.password, a.password_hash))) {
      return reply.code(401).send({ error: 'Name oder Passwort falsch.' })
    }
    startSession(reply, a.id)
    return meAnswer(a.id)
  })
  app.post('/api/logout', async (req, reply) => {
    endSession(req, reply)
    return { ok: true }
  })
  app.get('/api/me', { preHandler: loggedIn }, async (req) => meAnswer(accountFrom(req)!.id))

  app.post('/api/account/password', { ...RATE, preHandler: loggedIn }, async (req, reply) => {
    const me = accountFrom(req)!
    const b = (req.body ?? {}) as Body
    const a = platform.account(me.id)!
    if (typeof b.current !== 'string' || !(await verifyPassword(b.current, a.password_hash)))
      return reply.code(403).send({ error: 'Das bisherige Passwort stimmt nicht.' })
    if (typeof b.next !== 'string' || b.next.length < PASSWORD_MIN)
      return reply.code(400).send({ error: `Das neue Passwort braucht mindestens ${PASSWORD_MIN} Zeichen.` })
    platform.setPassword(me.id, await passwordHash(b.next))
    // Every other device has to log in again
    platform.deleteSessionsOf(me.id, secretHash(sessionId(req)!))
    return { ok: true }
  })

  // ── Joining a campaign through an invitation ────────────────────────────────
  const inviteOf = (req: FastifyRequest) => {
    const token = (req.params as { token: string }).token
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return undefined
    const hash = secretHash(token)
    const invite = platform.invite(hash)
    if (!invite) return undefined
    const rt = registry.get(invite.campaign_id)
    const seat = rt?.db.player(invite.player_id)
    const campaign = platform.campaign(invite.campaign_id)
    if (!rt || !seat || seat.revoked || !campaign) return undefined
    return { hash, invite, rt, seat, campaign }
  }
  const GONE = 'Dieser Einladungslink gilt nicht (mehr). Bitte die Spielleitung um einen neuen.'

  app.get('/api/join/:token', async (req, reply) => {
    const found = inviteOf(req)
    if (!found) return reply.code(404).send({ error: GONE })
    return { campaign: found.campaign.name, seat: found.seat.name, used: found.invite.used_by !== null }
  })

  /** Logged in: the account takes the seat. Otherwise an account is created (name + password) in the same step. */
  app.post('/api/join/:token', RATE, async (req, reply) => {
    const found = inviteOf(req)
    if (!found) return reply.code(404).send({ error: GONE })
    const USED = 'Dieser Link wurde schon benutzt. Melde dich an, oder bitte die Spielleitung um einen neuen.'
    if (found.invite.used_by !== null) return reply.code(410).send({ error: USED })
    const existing = accountFrom(req)?.id
    let fresh: { name: string; hash: string } | undefined
    if (!existing) {
      const checked = checkNewAccount((req.body ?? {}) as Body)
      if (typeof checked === 'string') return reply.code(400).send({ error: checked })
      fresh = { name: checked.name, hash: await passwordHash(checked.password) }
    } else if (platform.membership(found.campaign.id, existing)) return reply.code(409).send({ error: 'Du gehörst schon zu dieser Kampagne.' })
    // Hashing the password took a moment in which a second request with the same link may have come in.
    // From here on nothing waits: the link is checked again and taken in one step, so it works exactly once.
    const id = existing ?? shortId()
    const claimed = platform.transaction((): 'ok' | 'used' | 'name' => {
      if (platform.invite(found.hash)?.used_by !== null) return 'used'
      if (fresh) {
        if (platform.accountByName(fresh.name)) return 'name'
        platform.createAccount({ id, name: fresh.name, passwordHash: fresh.hash, isAdmin: false })
      }
      platform.addMember({ campaignId: found.campaign.id, accountId: id, role: 'player', playerId: found.seat.id })
      platform.markInviteUsed(found.hash, id)
      return 'ok'
    })
    if (claimed === 'used') return reply.code(410).send({ error: USED })
    if (claimed === 'name') return reply.code(400).send({ error: 'Diesen Namen gibt es schon.' })
    if (fresh) startSession(reply, id)
    // The seat shows the account's name, so the table knows who is who
    found.rt.db.renamePlayer(found.seat.id, platform.account(id)!.name)
    found.rt.sendPresence()
    return { ...meAnswer(id), joined: found.campaign.id }
  })

  // ── Sign-up links (admin) ───────────────────────────────────────────────────
  app.post('/api/admin/signup-links', { preHandler: adminOnly }, async (req) => {
    const token = secretValue()
    platform.createSignupLink(secretHash(token), accountFrom(req)!.id, SIGNUP_DAYS)
    return { path: `/signup/${token}`, days: SIGNUP_DAYS }
  })
  /** When the databases were last backed up by themselves (shown to the admin in the lobby). */
  app.get('/api/admin/backups', { preHandler: adminOnly }, async () => ({
    enabled: !!opt.backups,
    last: opt.backups?.latest() ?? null,
    keep: opt.backups?.keep ?? 0,
  }))
  app.get('/api/admin/accounts', { preHandler: adminOnly }, async () =>
    platform.listAccounts().map((a) => ({ id: a.id, name: a.name, isAdmin: a.is_admin === 1, created: a.created })),
  )
  /** The admin sets a new password for someone who forgot theirs (there is no e-mail). */
  app.post('/api/admin/accounts/:id/password', { preHandler: adminOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const b = (req.body ?? {}) as Body
    if (!platform.account(id)) return reply.code(404).send({ error: 'Konto nicht gefunden.' })
    if (typeof b.password !== 'string' || b.password.length < PASSWORD_MIN)
      return reply.code(400).send({ error: `Das Passwort braucht mindestens ${PASSWORD_MIN} Zeichen.` })
    platform.setPassword(id, await passwordHash(b.password))
    platform.deleteSessionsOf(id)
    return { ok: true }
  })
  app.get('/api/signup/:token', async (req, reply) => {
    const { token } = req.params as { token: string }
    return platform.signupLinkValid(secretHash(token)) ? { ok: true } : reply.code(404).send({ error: 'Dieser Link gilt nicht (mehr).' })
  })
  app.post('/api/signup/:token', RATE, async (req, reply) => {
    const hash = secretHash((req.params as { token: string }).token)
    if (!platform.signupLinkValid(hash)) return reply.code(404).send({ error: 'Dieser Link gilt nicht (mehr).' })
    const checked = checkNewAccount((req.body ?? {}) as Body)
    if (typeof checked === 'string') return reply.code(400).send({ error: checked })
    const pw = await passwordHash(checked.password)
    // As with invitations: checked again and taken in one step after the wait, so one link makes one account
    const id = shortId()
    const claimed = platform.transaction((): 'ok' | 'used' | 'name' => {
      if (!platform.signupLinkValid(hash)) return 'used'
      if (platform.accountByName(checked.name)) return 'name'
      platform.createAccount({ id, name: checked.name, passwordHash: pw, isAdmin: false })
      platform.useSignupLink(hash, id)
      return 'ok'
    })
    if (claimed === 'used') return reply.code(404).send({ error: 'Dieser Link gilt nicht (mehr).' })
    if (claimed === 'name') return reply.code(400).send({ error: 'Diesen Namen gibt es schon.' })
    startSession(reply, id)
    return meAnswer(id)
  })

  // ── Campaigns ───────────────────────────────────────────────────────────────
  app.post('/api/campaigns', { preHandler: loggedIn }, async (req, reply) => {
    const me = accountFrom(req)!
    const b = (req.body ?? {}) as Body
    const name = text(b.name)
    const description = text(b.description).slice(0, 500)
    if (name.length < 2 || name.length > 60) return reply.code(400).send({ error: 'Der Name der Kampagne braucht 2 bis 60 Zeichen.' })
    let preset: CampaignSeed
    if (b.preset === 'empty') preset = { kind: 'empty' }
    else if (b.preset === 'starter') {
      if (!opt.starter) return reply.code(503).send({ error: 'Der Fantasy-Starter ist auf diesem Server nicht verfügbar.' })
      preset = { kind: 'starter', content: opt.starter }
    } else if (b.preset === 'copy') {
      const from = text(b.from)
      if (platform.membership(from, me.id)?.role !== 'gm') return reply.code(403).send({ error: 'Kopieren geht nur aus Kampagnen, die du leitest.' })
      preset = { kind: 'copy', from }
    } else return reply.code(400).send({ error: 'Unbekannte Vorlage.' })
    // Rule packs and names (wizard step "Namen"); a copy keeps those of its source
    const packs = Array.isArray(b.packs) ? (b.packs as unknown[]).filter((x): x is string => typeof x === 'string') : []
    const terms = b.terms && typeof b.terms === 'object' && !Array.isArray(b.terms) ? (b.terms as TermsChange) : undefined
    const id = registry.create(me.id, { name, description, preset, packs, ...(terms ? { terms } : {}) })
    return { id }
  })

  const gmOf = (req: FastifyRequest, reply: FastifyReply) => {
    const me = accountFrom(req)
    const { id } = req.params as { id: string }
    if (!me) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    if (platform.membership(id, me.id)?.role !== 'gm') return reply.code(403).send({ error: 'Nur die Spielleitung dieser Kampagne.' })
    return null
  }
  app.patch('/api/campaigns/:id', async (req, reply) => {
    const blocked = gmOf(req, reply)
    if (blocked) return blocked
    const { id } = req.params as { id: string }
    const b = (req.body ?? {}) as Body
    const name = b.name === undefined ? undefined : text(b.name)
    if (name !== undefined && (name.length < 2 || name.length > 60)) return reply.code(400).send({ error: 'Der Name der Kampagne braucht 2 bis 60 Zeichen.' })
    platform.updateCampaign(id, {
      ...(name !== undefined ? { name } : {}),
      ...(typeof b.description === 'string' ? { description: b.description.trim().slice(0, 500) } : {}),
      ...(typeof b.archived === 'boolean' ? { archived: b.archived } : {}),
    })
    return { ok: true }
  })
}

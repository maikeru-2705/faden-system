/**
 * The GM's seats of a campaign: invite a player (a seat plus a link), revoke a seat, give a seat a new link.
 * A seat is a player row in the campaign's database (figures name it as their owner); the account that took
 * the link holds the seat (platform database, memberships).
 */
import type { FastifyInstance } from 'fastify'
import type { PlatformDatabase } from '../db/platform.ts'
import type { CampaignScope } from '../campaign/scope.ts'
import { secretHash, secretValue, shortId } from '../security.ts'

export function registerPlayerRoutes(app: FastifyInstance, c: CampaignScope, platform: PlatformDatabase) {
  const { gmOnly } = c

  /** A fresh link for a seat; whoever held the seat leaves the campaign. */
  const newInvite = (campaignId: string, playerId: string) => {
    const token = secretValue()
    platform.transaction(() => {
      platform.removePlayerMember(campaignId, playerId)
      platform.createInvite(secretHash(token), campaignId, playerId)
    })
    return `/join/${token}`
  }

  app.get('/gm/players', { preHandler: gmOnly }, async (req) => {
    const rt = c.rt(req)
    return rt.playersFor(c.me(req)!)
  })

  app.post('/gm/players', { preHandler: gmOnly }, async (req, reply) => {
    const rt = c.rt(req)
    const { name } = (req.body ?? {}) as { name?: unknown }
    if (typeof name !== 'string' || !name.trim()) return reply.code(400).send({ error: 'Bitte einen Namen angeben.' })
    const id = shortId()
    // The seat's own token column is no longer used for login (the link lives in the platform); it stays unique
    rt.db.createPlayer(id, name.trim().slice(0, 40), secretHash(secretValue()))
    const path = newInvite(rt.id, id)
    rt.sendPresence()
    return { id, name: name.trim().slice(0, 40), path }
  })

  app.post('/gm/players/:id/revoke', { preHandler: gmOnly }, async (req, reply) => {
    const rt = c.rt(req)
    const { id } = req.params as { id: string }
    if (!rt.db.player(id)) return reply.code(404).send({ error: 'Spieler nicht gefunden.' })
    rt.db.revokePlayer(id)
    platform.transaction(() => {
      platform.removePlayerMember(rt.id, id)
      platform.deleteInvites(rt.id, id)
    })
    rt.disconnectPlayer(id, 'widerrufen')
    rt.sendPresence()
    return { ok: true }
  })

  app.post('/gm/players/:id/new-link', { preHandler: gmOnly }, async (req, reply) => {
    const rt = c.rt(req)
    const { id } = req.params as { id: string }
    const seat = rt.db.player(id)
    if (!seat) return reply.code(404).send({ error: 'Spieler nicht gefunden.' })
    rt.db.newPlayerToken(id, secretHash(secretValue()))
    const path = newInvite(rt.id, id)
    rt.disconnectPlayer(id, 'neuer Link')
    rt.sendPresence()
    return { id, name: seat.name, path }
  })
}

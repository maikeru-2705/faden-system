/**
 * Routes of one campaign live under /api/c/:campaign. The scope resolves the campaign of a request and the
 * caller's role in it; every route in the scope requires membership (the WebSocket checks it itself).
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { CampaignRegistry } from '../services/campaignRegistry.ts'
import type { Sessions } from '../auth.ts'
import type { CampaignRuntime, Me } from './runtime.ts'

export const CAMPAIGN_PREFIX = '/api/c/:campaign'

export interface CampaignScope {
  /** The campaign of the request; only call after `member` (or `gmOnly`) let the request through. */
  rt(req: FastifyRequest): CampaignRuntime
  /** The caller's role in the campaign of the request, or null. */
  me(req: FastifyRequest): Me | null
  /** Members only: 404 for an unknown campaign, 401 without login, 403 without a seat. */
  member(req: FastifyRequest, reply: FastifyReply): Promise<unknown>
  /** GM of this campaign only. */
  gmOnly(req: FastifyRequest, reply: FastifyReply): Promise<unknown>
}

export const campaignId = (req: FastifyRequest) => (req.params as { campaign?: string }).campaign ?? ''

export function campaignScope(registry: CampaignRegistry, sessions: Sessions): CampaignScope {
  const runtimeOf = (req: FastifyRequest) => registry.get(campaignId(req))
  const me = (req: FastifyRequest): Me | null => {
    const rt = runtimeOf(req)
    if (!rt) return null
    return sessions.meIn(req, rt.id, (playerId) => {
      const p = rt.db.player(playerId)
      return p ? { name: p.name, revoked: p.revoked === 1 } : undefined
    })
  }
  const member = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!runtimeOf(req)) return reply.code(404).send({ error: 'Diese Kampagne gibt es nicht.' })
    if (!sessions.accountFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    if (!me(req)) return reply.code(403).send({ error: 'Du gehörst nicht zu dieser Kampagne.' })
  }
  return {
    rt: (req) => {
      const rt = runtimeOf(req)
      if (!rt) throw new Error(`campaign ${campaignId(req)} not found`)
      return rt
    },
    me,
    member,
    gmOnly: async (req, reply) => {
      const blocked = await member(req, reply)
      if (blocked) return blocked
      if (me(req)?.role !== 'gm') return reply.code(403).send({ error: 'Nur für die Spielleitung.' })
    },
  }
}

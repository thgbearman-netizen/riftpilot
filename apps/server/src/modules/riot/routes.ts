import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AuthService } from '../auth/service.ts'
import type { RiotService } from './service.ts'
import type { RedisService } from '../../lib/redis.ts'
import { makeAuthGuard, requireAuth } from '../../plugins/auth.ts'
import { tooManyRequests } from '../../lib/errors.ts'

const accountParam = z.object({ accountId: z.string().uuid() })
const matchParam = z.object({ matchId: z.string().min(3).max(80) })
const championParam = z.object({ accountId: z.string().uuid(), championId: z.string().min(1).max(40) })
const linkSchema = z.object({
  gameName: z.string().trim().min(1).max(32),
  tagLine: z.string().trim().min(2).max(8),
  region: z.enum(['NA', 'EUW', 'EUNE', 'KR', 'BR', 'JP', 'OCE', 'TR', 'RU', 'LAN', 'LAS']),
})
const listMatchesQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
  offset: z.coerce.number().int().min(0).max(5000).optional(),
})

export function registerRiotRoutes(app: FastifyInstance, auth: AuthService, riot: RiotService, redis: RedisService): void {
  const guard = makeAuthGuard(auth)

  app.get('/v1/riot/accounts', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const result = await riot.listAccounts(context.userId)
    return { ...result, riotEnabled: riot.enabled }
  })

  app.get('/v1/riot/status', { preHandler: guard }, async () => ({
    enabled: riot.enabled,
    ownershipVerification: 'unavailable',
    ownershipDetail: 'Verified Riot account ownership requires an approved Riot Sign-On integration. Public API links are marked unverified.',
  }))

  app.post('/v1/riot/accounts/link', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    const body = linkSchema.parse(request.body)
    const rate = await redis.consume(`riot-link:${context.userId}`, 6, 600)
    if (!rate.allowed) throw tooManyRequests('Riot link limit reached. Try again later.', rate.retryAfter)
    const account = await riot.link(context.userId, body)
    return reply.status(201).send(account)
  })

  app.post('/v1/riot/accounts/:accountId/activate', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const params = accountParam.parse(request.params)
    return riot.setActive(context.userId, params.accountId)
  })

  app.delete('/v1/riot/accounts/:accountId', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    const params = accountParam.parse(request.params)
    await riot.remove(context.userId, params.accountId)
    return reply.status(204).send()
  })

  app.post('/v1/riot/accounts/:accountId/sync', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const params = accountParam.parse(request.params)
    const rate = await redis.consume(`riot-sync:${context.userId}`, 6, 600)
    if (!rate.allowed) throw tooManyRequests('Riot sync limit reached. Try again later.', rate.retryAfter)
    return riot.sync(context.userId, params.accountId)
  })

  app.get('/v1/riot/accounts/:accountId/matches', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const params = accountParam.parse(request.params)
    const query = listMatchesQuery.parse(request.query)
    return riot.matches(context.userId, params.accountId, query.limit ?? 10, query.offset ?? 0)
  })

  app.get('/v1/riot/accounts/:accountId/champion-performance', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const params = accountParam.parse(request.params)
    return riot.championPerformance(context.userId, params.accountId)
  })

  app.get('/v1/riot/accounts/:accountId/champions/:championId/insights', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const params = championParam.parse(request.params)
    return riot.championInsights(context.userId, params.accountId, params.championId)
  })

  app.get('/v1/riot/matches/:matchId', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const params = matchParam.parse(request.params)
    return riot.match(context.userId, params.matchId)
  })
}

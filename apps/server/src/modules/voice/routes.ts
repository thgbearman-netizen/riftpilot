import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AuthService } from '../auth/service.ts'
import type { VoiceService } from './service.ts'
import type { RedisService } from '../../lib/redis.ts'
import { makeAuthGuard, requireAuth } from '../../plugins/auth.ts'
import { tooManyRequests } from '../../lib/errors.ts'

const params = z.object({ communityId: z.string().uuid(), channelId: z.string().uuid() })
const signalSchema = params.extend({
  toUserId: z.string().uuid(),
  signalType: z.enum(['offer', 'answer', 'candidate']),
  data: z.unknown(),
})

export function registerVoiceRoutes(app: FastifyInstance, auth: AuthService, voice: VoiceService, redis: RedisService): void {
  const guard = makeAuthGuard(auth)

  app.get('/v1/communities/:communityId/channels/:channelId/voice', { preHandler: guard }, async (request) => {
    const input = params.parse(request.params)
    return voice.participants(requireAuth(request).userId, input.communityId, input.channelId)
  })

  app.post('/v1/communities/:communityId/channels/:channelId/voice/join', { preHandler: guard }, async (request) => {
    const input = params.parse(request.params)
    return voice.join(requireAuth(request).userId, input.communityId, input.channelId)
  })

  app.post('/v1/communities/:communityId/channels/:channelId/voice/leave', { preHandler: guard }, async (request, reply) => {
    const input = params.parse(request.params)
    await voice.leave(requireAuth(request).userId, input.communityId, input.channelId)
    return reply.status(204).send()
  })

  app.post('/v1/communities/:communityId/channels/:channelId/voice/heartbeat', { preHandler: guard }, async (request, reply) => {
    const input = params.parse(request.params)
    await voice.heartbeat(requireAuth(request).userId, input.communityId, input.channelId)
    return reply.status(204).send()
  })

  app.post('/v1/voice/signal', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    const input = signalSchema.parse(request.body)
    const rate = await redis.consume(`voice-signal:${context.userId}`, 240, 60)
    if (!rate.allowed) throw tooManyRequests('Voice signaling is too frequent.', rate.retryAfter)
    await voice.signal(context.userId, input)
    return reply.status(204).send()
  })
}

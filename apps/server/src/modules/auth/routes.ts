import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { ServerConfig } from '@riftpilot/shared'
import type { AppConfig } from '../../config.ts'
import type { AuthService } from './service.ts'
import type { RedisService } from '../../lib/redis.ts'
import { requireAuth, makeAuthGuard } from '../../plugins/auth.ts'
import { clientIp, userAgent } from '../../lib/http.ts'
import { notFound, tooManyRequests } from '../../lib/errors.ts'
import { sha256 } from '../../lib/crypto.ts'

const googleSchema = z.object({
  idToken: z.string().min(20).max(20_000),
  deviceName: z.string().trim().min(1).max(80).optional(),
  inviteCode: z.string().trim().min(8).max(200).optional(),
})

const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(300),
  deviceName: z.string().trim().min(1).max(80).optional(),
})

const logoutSchema = z.object({
  allDevices: z.boolean().optional().default(false),
})

const sessionParamSchema = z.object({
  sessionId: z.string().uuid(),
})

const registrationInviteSchema = z.object({
  email: z.string().trim().email().max(200),
})

export function registerAuthRoutes(app: FastifyInstance, auth: AuthService, redis: RedisService, config: AppConfig): void {
  const guard = makeAuthGuard(auth)

  app.get('/v1/config', async (): Promise<ServerConfig> => ({
    googleEnabled: config.googleEnabled,
    googleClientId: config.googleClientId || null,
    riotEnabled: config.riotEnabled,
    environment: config.nodeEnv,
    sseHeartbeatMs: config.sseHeartbeatMs,
  }))

  app.post('/v1/auth/google', async (request, reply) => {
    const body = googleSchema.parse(request.body)
    const result = await auth.loginWithGoogle(body.idToken, {
      ip: clientIp(request),
      userAgent: userAgent(request),
      ...(body.deviceName ? { deviceName: body.deviceName } : {}),
    })
    return reply.header('cache-control', 'no-store').send(result)
  })

  app.post('/v1/auth/registration/verify', async (request, reply) => {
    const body = z.object({ pendingId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).parse(request.body)
    const rate = await redis.consume(`activation-verify:${clientIp(request)}`, 10, 600)
    if (!rate.allowed) throw tooManyRequests('Too many activation attempts.', rate.retryAfter)
    const result = await auth.verifyPendingRegistration(body.pendingId, body.code, { ip: clientIp(request), userAgent: userAgent(request) })
    return reply.header('cache-control', 'no-store').send(result)
  })

  app.post('/v1/auth/registration/resend', async (request, reply) => {
    const body = z.object({ pendingId: z.string().uuid() }).parse(request.body)
    const rate = await redis.consume(`activation-resend:${clientIp(request)}`, 5, 3600)
    if (!rate.allowed) throw tooManyRequests('Too many resend attempts.', rate.retryAfter)
    const result = await auth.resendActivation(body.pendingId)
    return reply.header('cache-control', 'no-store').send(result)
  })

  app.post('/v1/auth/refresh', async (request, reply) => {
    const body = refreshSchema.parse(request.body)
    const result = await auth.refresh(body.refreshToken, {
      ip: clientIp(request),
      userAgent: userAgent(request),
      ...(body.deviceName ? { deviceName: body.deviceName } : {}),
    })
    return reply.header('cache-control', 'no-store').send(result)
  })

  app.post('/v1/auth/logout', { preHandler: guard }, async (request, reply) => {
    const body = logoutSchema.parse(request.body ?? {})
    const context = requireAuth(request)
    const rate = await redis.consume(`auth-logout:${context.userId}`, 20, 60)
    if (!rate.allowed) throw tooManyRequests('Too many sign-out attempts.', rate.retryAfter)
    await auth.logout(context.userId, context.sessionId, body.allDevices)
    return reply.status(204).send()
  })

  app.post('/v1/auth/registration-invites', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    const rate = await redis.consume(`registration-invites:${context.userId}`, 10, 600)
    if (!rate.allowed) throw tooManyRequests('Too many invitation attempts.', rate.retryAfter)
    const body = registrationInviteSchema.parse(request.body)
    const result = await auth.createRegistrationInvite(context.userId, body.email)
    return reply.status(201).send(result)
  })

  app.get('/v1/auth/sessions', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const rate = await redis.consume(`auth-sessions-list:${context.userId}`, 120, 60)
    if (!rate.allowed) throw tooManyRequests('Too many session lookups.', rate.retryAfter)
    return auth.listSessions(context.userId, context.sessionId)
  })

  app.delete('/v1/auth/sessions/:sessionId', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    const rate = await redis.consume(`auth-sessions-revoke:${context.userId}`, 30, 60)
    if (!rate.allowed) throw tooManyRequests('Too many session revocations.', rate.retryAfter)
    const params = sessionParamSchema.parse(request.params)
    const sessions = await auth.listSessions(context.userId, context.sessionId)
    if (!sessions.some((session) => session.id === params.sessionId)) throw notFound('Session not found.')
    await auth.revokeSession(context.userId, params.sessionId)
    return reply.status(204).send()
  })
}

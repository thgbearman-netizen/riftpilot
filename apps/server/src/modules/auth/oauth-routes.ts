import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { GoogleOAuthService } from './google-oauth.ts'
import type { AppConfig } from '../../config.ts'
import type { RedisService } from '../../lib/redis.ts'
import { clientIp, userAgent } from '../../lib/http.ts'
import { tooManyRequests } from '../../lib/errors.ts'

const startQuery = z.object({
  invite_code: z.string().min(8).max(200).optional(),
  return_uri: z.string().url().max(2000),
  state: z.string().min(20).max(200),
})

const callbackQuery = z.object({
  code: z.string().max(4000).optional(),
  state: z.string().max(300).optional(),
  error: z.string().max(200).optional(),
  error_description: z.string().max(1000).optional(),
})

const exchangeSchema = z.object({
  code: z.string().min(20).max(200),
  deviceName: z.string().trim().min(1).max(80).optional(),
})

function htmlPage(title: string, message: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>body{background:#0b1020;color:#f6f2ff;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0}.card{max-width:520px;border:1px solid #2f3a58;border-radius:20px;padding:28px;background:#151b2e}h1{font-size:22px;margin:0 0 10px}p{color:#a8adc2;line-height:1.6}</style></head><body><div class="card"><h1>${title}</h1><p>${message}</p></div></body></html>`
}

export function registerOAuthRoutes(
  app: FastifyInstance,
  oauth: GoogleOAuthService,
  redis: RedisService,
  config: AppConfig,
): void {
  app.get('/v1/auth/google/start', async (request, reply) => {
    const query = startQuery.parse(request.query)
    const rate = await redis.consume(`oauth-start:${clientIp(request)}`, 30, 600)
    if (!rate.allowed) throw tooManyRequests('Too many sign-in attempts.', rate.retryAfter)
    const redirect = await oauth.start(query.return_uri, query.state, query.invite_code)
    return reply.redirect(redirect, 302)
  })

  app.get('/v1/auth/google/callback', async (request, reply) => {
    const query = callbackQuery.parse(request.query)
    if (query.error) {
      return reply.type('text/html').send(htmlPage('Google sign-in cancelled', query.error_description || 'Return to RiftPilot and try again.'))
    }
    try {
      const result = await oauth.callback(query.code ?? '', query.state ?? '', clientIp(request))
      return reply.redirect(result.redirectUri, 302)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Google sign-in failed.'
      request.log.warn({ err: error }, 'google oauth callback failed')
      return reply.status(400).type('text/html').send(htmlPage('Google sign-in failed', message))
    }
  })

  app.post('/v1/auth/desktop/exchange', async (request, reply) => {
    const body = exchangeSchema.parse(request.body)
    const rate = await redis.consume(`oauth-exchange:${clientIp(request)}`, 30, 600)
    if (!rate.allowed) throw tooManyRequests('Too many sign-in attempts.', rate.retryAfter)
    const result = await oauth.exchange(body.code, {
      ip: clientIp(request),
      userAgent: userAgent(request),
      ...(body.deviceName ? { deviceName: body.deviceName } : {}),
    })
    return reply.header('cache-control', 'no-store').send(result)
  })
}

import type { FastifyInstance } from 'fastify'
import type { SseEventEnvelope } from '@riftpilot/shared'
import type { AuthService } from '../auth/service.ts'
import type { RealtimeService } from '../../lib/realtime.ts'
import type { AppConfig } from '../../config.ts'
import { makeAuthGuard, requireAuth } from '../../plugins/auth.ts'
import { userAgent } from '../../lib/http.ts'

function parseLastEventId(header: unknown, query: unknown): number {
  const headerValue = Array.isArray(header) ? header[0] : header
  const queryValue = typeof query === 'object' && query && 'lastEventId' in query
    ? String((query as { lastEventId?: unknown }).lastEventId ?? '')
    : ''
  const value = Number(headerValue ?? queryValue ?? 0)
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0
}

function writeEvent(response: import('node:http').ServerResponse, event: SseEventEnvelope): void {
  response.write(`id: ${event.id}\n`)
  response.write(`event: ${event.type}\n`)
  response.write(`data: ${JSON.stringify(event)}\n\n`)
}

function writeEphemeral(response: import('node:http').ServerResponse, event: { type?: string; payload?: unknown }): void {
  response.write(`event: ${event.type ?? 'message'}\n`)
  response.write(`data: ${JSON.stringify(event)}\n\n`)
}

export function registerEventRoutes(
  app: FastifyInstance,
  auth: AuthService,
  realtime: RealtimeService,
  config: AppConfig,
): void {
  const guard = makeAuthGuard(auth)

  app.get('/v1/events', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    reply.hijack()
    const response = reply.raw
    response.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      'x-content-type-options': 'nosniff',
    })
    response.flushHeaders?.()

    const lastEventId = parseLastEventId(request.headers['last-event-id'], request.query)
    let connectionId: Awaited<ReturnType<RealtimeService['startPresence']>>
    try {
      connectionId = await realtime.startPresence(context.userId, userAgent(request))
    } catch (error) {
      response.write(`event: error\ndata: ${JSON.stringify({ code: 'presence_start_failed' })}\n\n`)
      response.end()
      return
    }
    const seen = new Set<number>()
    let replaying = true
    let closed = false
    let heartbeat: NodeJS.Timeout | null = null
    const buffered: SseEventEnvelope[] = []

    const send = (event: SseEventEnvelope) => {
      if (closed || seen.has(event.id)) return
      seen.add(event.id)
      writeEvent(response, event)
    }

    const unsubscribe = realtime.subscribeUser(context.userId, (event) => {
      if ((event as { ephemeral?: boolean }).ephemeral) {
        if (!closed) writeEphemeral(response, event as { type?: string; payload?: unknown })
        return
      }
      if (replaying) buffered.push(event)
      else send(event)
    })

    const close = () => {
      if (closed) return
      closed = true
      if (heartbeat) clearInterval(heartbeat)
      unsubscribe()
      void realtime.stopPresence(context.userId, connectionId.connectionId).catch(() => undefined)
      try {
        response.end()
      } catch {
        // Connection is already gone.
      }
    }

    response.write(`event: ready\ndata: ${JSON.stringify({ userId: context.userId, connectionId: connectionId.connectionId })}\n\n`)

    try {
      const replayEvents = await realtime.replay(context.userId, lastEventId)
      for (const event of replayEvents) send(event)
      replaying = false
      buffered.sort((a, b) => a.id - b.id).forEach(send)
    } catch {
      response.write(`event: error\ndata: ${JSON.stringify({ code: 'replay_failed' })}\n\n`)
      close()
      return
    }

    heartbeat = setInterval(() => {
      if (closed) return
      void (async () => {
        try {
          const active = await auth.sessionActive(context.userId, context.sessionId)
          if (!active) {
            close()
            return
          }
          const present = await realtime.heartbeatPresence(connectionId.connectionId)
          if (!present) {
            close()
            return
          }
          response.write(`: heartbeat ${new Date().toISOString()}\n\n`)
        } catch {
          close()
        }
      })()
    }, config.sseHeartbeatMs)
    heartbeat.unref?.()

    request.raw.on('close', close)
    request.raw.on('error', close)
  })
}

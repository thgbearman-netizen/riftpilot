import type { FastifyInstance } from 'fastify'
import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { CommunityService } from './service.ts'
import { makeAuthGuard, requireAuth } from '../../plugins/auth.ts'
import type { AuthService } from '../auth/service.ts'
import type { RedisService } from '../../lib/redis.ts'
import type { AppConfig } from '../../config.ts'
import { clientIp } from '../../lib/http.ts'
import { badRequest, tooManyRequests } from '../../lib/errors.ts'
import { normalizeRaster, sniffRaster } from '../../lib/images.ts'

const communityParam = z.object({ communityId: z.string().uuid() })
const channelParam = z.object({ communityId: z.string().uuid(), channelId: z.string().uuid() })
const createSchema = z.object({
  name: z.string().trim().min(3).max(40),
  tag: z.string().trim().min(2).max(5),
  description: z.string().trim().max(160),
  visibility: z.enum(['public', 'private']).optional(),
})
const channelSchema = z.object({
  name: z.string().trim().min(2).max(40),
  topic: z.string().trim().max(160).optional(),
  kind: z.enum(['text', 'announcement', 'voice']).optional(),
  position: z.number().int().min(0).max(100).optional(),
  private: z.boolean().optional(),
  badge: z.string().trim().max(24).optional(),
  badgeColor: z.enum(['violet', 'teal', 'rose', 'gold', 'blue']).optional(),
})

export function registerCommunityRoutes(app: FastifyInstance, auth: AuthService, communities: CommunityService, redis: RedisService, config: AppConfig): void {
  const guard = makeAuthGuard(auth)

  app.get('/v1/communities', { preHandler: guard }, async (request) => {
    return communities.list(requireAuth(request).userId)
  })

  app.post('/v1/communities', { preHandler: guard }, async (request, reply) => {
    const body = createSchema.parse(request.body)
    const result = await communities.create(requireAuth(request).userId, body)
    return reply.status(201).send(result)
  })

  app.get('/v1/communities/:communityId', { preHandler: guard }, async (request) => {
    const params = communityParam.parse(request.params)
    return communities.get(requireAuth(request).userId, params.communityId)
  })

  app.post('/v1/communities/:communityId/join', { preHandler: guard }, async (request) => {
    const params = communityParam.parse(request.params)
    return communities.join(requireAuth(request).userId, params.communityId)
  })

  app.post('/v1/communities/:communityId/leave', { preHandler: guard }, async (request, reply) => {
    const params = communityParam.parse(request.params)
    await communities.leave(requireAuth(request).userId, params.communityId)
    return reply.status(204).send()
  })

  app.get('/v1/communities/:communityId/bans', { preHandler: guard }, async (request) => {
    const params = communityParam.parse(request.params)
    return communities.bans(requireAuth(request).userId, params.communityId)
  })

  app.post('/v1/communities/:communityId/bans', { preHandler: guard }, async (request, reply) => {
    const params = communityParam.parse(request.params)
    const body = z.object({ userId: z.string().uuid(), reason: z.string().trim().max(500).default(''), expiresInHours: z.number().int().min(1).max(2160).optional() }).parse(request.body)
    await communities.banMember(requireAuth(request).userId, params.communityId, body.userId, { reason: body.reason, ...(body.expiresInHours ? { expiresInHours: body.expiresInHours } : {}) })
    return reply.status(204).send()
  })

  app.delete('/v1/communities/:communityId/bans/:userId', { preHandler: guard }, async (request, reply) => {
    const params = communityParam.extend({ userId: z.string().uuid() }).parse(request.params)
    await communities.unbanMember(requireAuth(request).userId, params.communityId, params.userId)
    return reply.status(204).send()
  })

  app.get('/v1/communities/:communityId/audit', { preHandler: guard }, async (request) => {
    const params = communityParam.parse(request.params)
    return communities.audit(requireAuth(request).userId, params.communityId)
  })

  app.get('/v1/communities/:communityId/members', { preHandler: guard }, async (request) => {
    const params = communityParam.parse(request.params)
    return communities.members(requireAuth(request).userId, params.communityId)
  })

  app.post('/v1/communities/:communityId/channels', { preHandler: guard }, async (request, reply) => {
    const params = communityParam.parse(request.params)
    const body = channelSchema.parse(request.body)
    const channel = await communities.createChannel(requireAuth(request).userId, params.communityId, body)
    return reply.status(201).send(channel)
  })

  app.patch('/v1/communities/:communityId/channels/:channelId', { preHandler: guard }, async (request) => {
    const params = channelParam.parse(request.params)
    const body = z
      .object({
        name: z.string().trim().min(3).max(40).optional(),
        topic: z.string().trim().max(160).optional(),
        private: z.boolean().optional(),
        badge: z.string().trim().max(24).optional(),
        badgeColor: z.enum(['violet', 'teal', 'rose', 'gold', 'blue']).optional(),
      })
      .refine((value) => Object.values(value).some((item) => item !== undefined), 'Provide a change.')
      .parse(request.body)
    return communities.updateChannel(requireAuth(request).userId, params.communityId, params.channelId, body)
  })

  app.get('/v1/communities/:communityId/channels/:channelId/webhooks', { preHandler: guard }, async (request) => {
    const params = channelParam.parse(request.params)
    return communities.listWebhooks(requireAuth(request).userId, params.communityId, params.channelId)
  })

  app.post('/v1/communities/:communityId/channels/:channelId/webhooks', { preHandler: guard }, async (request, reply) => {
    const params = channelParam.parse(request.params)
    const body = z.object({ name: z.string().trim().min(1).max(80) }).parse(request.body)
    const result = await communities.createWebhook(requireAuth(request).userId, params.communityId, params.channelId, body.name)
    return reply.status(201).send({ webhook: result.webhook, token: result.token, endpoint: `${config.publicUrl.replace(/\/$/, '')}${result.path}` })
  })

  app.delete('/v1/communities/:communityId/channels/:channelId/webhooks/:webhookId', { preHandler: guard }, async (request, reply) => {
    const params = channelParam.extend({ webhookId: z.string().uuid() }).parse(request.params)
    await communities.deleteWebhook(requireAuth(request).userId, params.communityId, params.channelId, params.webhookId)
    return reply.status(204).send()
  })

  app.post('/v1/webhooks/:webhookId', async (request, reply) => {
    const params = z.object({ webhookId: z.string().uuid() }).parse(request.params)
    const body = z.object({ content: z.string().trim().min(1).max(2000) }).parse(request.body)
    const token = String(request.headers['x-webhook-token'] ?? '')
    if (!token) throw badRequest('Missing webhook token.', 'webhook_token_required')
    const rate = await redis.consume(`webhook:${params.webhookId}:${clientIp(request)}`, 30, 60)
    if (!rate.allowed) throw tooManyRequests('Webhook rate limit reached.', rate.retryAfter)
    await communities.executeWebhook(params.webhookId, token, body.content)
    return reply.status(204).send()
  })

  app.get('/v1/communities/:communityId/channels/:channelId/invites', { preHandler: guard }, async (request) => {
    const params = channelParam.parse(request.params)
    return communities.listInvites(requireAuth(request).userId, params.communityId, params.channelId)
  })

  app.post('/v1/communities/:communityId/channels/:channelId/invites', { preHandler: guard }, async (request, reply) => {
    const params = channelParam.parse(request.params)
    const body = z.object({
      email: z.string().trim().email().max(200).optional(),
      maxUses: z.number().int().min(1).max(100).optional(),
      expiresInHours: z.number().int().min(1).max(168).optional(),
    }).parse(request.body)
    const result = await communities.createInvite(requireAuth(request).userId, params.communityId, params.channelId, body)
    return reply.status(201).send(result)
  })

  app.delete('/v1/communities/:communityId/channels/:channelId/invites/:inviteId', { preHandler: guard }, async (request, reply) => {
    const params = channelParam.extend({ inviteId: z.string().uuid() }).parse(request.params)
    await communities.revokeInvite(requireAuth(request).userId, params.communityId, params.channelId, params.inviteId)
    return reply.status(204).send()
  })

  app.post('/v1/invites/:token/accept', { preHandler: guard }, async (request) => {
    const { token } = z.object({ token: z.string().min(16).max(200) }).parse(request.params)
    return communities.acceptInvite(requireAuth(request).userId, token)
  })

  app.get('/v1/invites/:token', async (request, reply) => {
    const { token } = z.object({ token: z.string().min(16).max(200) }).parse(request.params)
    const preview = await communities.previewInvite(token)
    if (!preview) return reply.status(404).send({ error: 'invite_not_found', message: 'This invite is invalid.' })
    return reply.header('cache-control', 'no-store').send(preview)
  })

  app.get('/invite/:token', async (request, reply) => {
    const { token } = z.object({ token: z.string().min(16).max(200) }).parse(request.params)
    const preview = await communities.previewInvite(token)
    const safe = escapeHtml
    reply.type('text/html; charset=utf-8')
    if (!preview) return reply.status(404).send('<h1>Invite not found</h1><p>This invite is invalid or expired.</p>')
    const deepLink = `riftpilot://invite/${token}`
    return reply.send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RiftPilot invite</title></head><body style="background:#070b14;color:#f4f1f7;font-family:system-ui,sans-serif;padding:32px"><div style="max-width:520px;margin:80px auto;border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:28px"><div style="color:#ff8a8d;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase">RiftPilot invite</div><h1 style="margin:12px 0 8px">${safe(preview.communityName)}</h1><p style="color:#a7aec1">You are invited to <strong>#${safe(preview.channelName)}</strong>.</p><p style="color:#7d869d;font-size:12px">Expires ${safe(new Date(preview.expiresAt).toLocaleString())}. ${preview.valid ? 'This invite is active.' : 'This invite is no longer usable.'}</p><a href="${safe(deepLink)}" style="display:inline-block;margin-top:18px;background:#ff5a5f;color:white;text-decoration:none;padding:11px 16px;border-radius:6px;font-weight:700">Open RiftPilot</a></div></body></html>`)
  })

  app.put('/v1/communities/:communityId/channels/:channelId/icon', { preHandler: guard }, async (request) => {
    const params = channelParam.parse(request.params)
    const context = requireAuth(request)
    const body = z.object({ data: z.string().min(100).max(4_000_000), contentType: z.enum(['image/png', 'image/jpeg', 'image/webp']) }).parse(request.body)
    const rate = await redis.consume(`channel-icon:${context.userId}`, 12, 60)
    if (!rate.allowed) throw tooManyRequests('Too many channel icon uploads.', rate.retryAfter)
    const raw = body.data.includes(',') ? body.data.slice(body.data.indexOf(',') + 1) : body.data
    const buffer = Buffer.from(raw, 'base64')
    if (!buffer.length || buffer.length > 2_000_000) throw badRequest('Channel icons must be under 2 MB.')
    const detected = sniffRaster(buffer)
    if (!detected || detected !== body.contentType) throw badRequest('Use a PNG, JPEG, or WebP channel icon.')
    const normalized = await normalizeRaster(buffer, { size: 256 })
    const directory = path.join(config.uploadsDir, 'channel-icons')
    await fs.mkdir(directory, { recursive: true })
    const filename = `${params.channelId}-${randomUUID()}.webp`
    await fs.writeFile(path.join(directory, filename), normalized.buffer, { mode: 0o644 })
    const iconUrl = `${config.publicUrl.replace(/\/$/, '')}/uploads/channel-icons/${filename}`
    return communities.setChannelIcon(context.userId, params.communityId, params.channelId, iconUrl)
  })

  app.get('/v1/communities/:communityId/channels/:channelId/members', { preHandler: guard }, async (request) => {
    const params = channelParam.parse(request.params)
    return communities.listChannelMembers(requireAuth(request).userId, params.communityId, params.channelId)
  })

  app.post('/v1/communities/:communityId/channels/:channelId/members', { preHandler: guard }, async (request, reply) => {
    const params = channelParam.parse(request.params)
    const body = z.object({ userId: z.string().uuid() }).parse(request.body)
    await communities.addChannelMember(requireAuth(request).userId, params.communityId, params.channelId, body.userId)
    return reply.status(204).send()
  })

  app.delete('/v1/communities/:communityId/channels/:channelId/members/:userId', { preHandler: guard }, async (request, reply) => {
    const params = channelParam.extend({ userId: z.string().uuid() }).parse(request.params)
    await communities.removeChannelMember(requireAuth(request).userId, params.communityId, params.channelId, params.userId)
    return reply.status(204).send()
  })

  app.delete('/v1/communities/:communityId/channels/:channelId', { preHandler: guard }, async (request, reply) => {
    const params = channelParam.parse(request.params)
    await communities.deleteChannel(requireAuth(request).userId, params.communityId, params.channelId)
    return reply.status(204).send()
  })

  app.delete('/v1/communities/:communityId', { preHandler: guard }, async (request, reply) => {
    const params = communityParam.parse(request.params)
    await communities.delete(requireAuth(request).userId, params.communityId)
    return reply.status(204).send()
  })
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character))
}

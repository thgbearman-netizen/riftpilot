import type { FastifyInstance } from 'fastify'
import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { AppConfig } from '../../config.ts'
import type { MessageAttachment } from '@riftpilot/shared'
import { signAttachment, verifyAttachment } from '../../lib/attachments.ts'
import { normalizeRaster, sniffRaster } from '../../lib/images.ts'
import type { ConversationService } from './service.ts'
import { makeAuthGuard, requireAuth } from '../../plugins/auth.ts'
import type { AuthService } from '../auth/service.ts'
import type { RedisService } from '../../lib/redis.ts'
import { badRequest, tooManyRequests } from '../../lib/errors.ts'

const conversationParam = z.object({ conversationId: z.string().uuid() })
const channelParam = z.object({ channelId: z.string().uuid() })
const messageParam = z.object({ messageId: z.string().uuid() })
const querySchema = z.object({
  before: z.string().max(200).optional(),
  after: z.string().max(200).optional(),
  around: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
const listQuery = z.object({ kind: z.enum(['direct', 'channel']).optional() })
const attachmentSchema = z.object({
  id: z.string().max(80),
  url: z.string().url().max(2000),
  name: z.string().trim().min(1).max(120),
  contentType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  kind: z.enum(['image', 'gif', 'sticker']),
  width: z.number().int().min(1).max(10000).optional(),
  height: z.number().int().min(1).max(10000).optional(),
})
const sendSchema = z.object({
  body: z.string().max(4000).default(''),
  clientNonce: z.string().trim().min(8).max(80).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  attachments: z.array(attachmentSchema).max(4).optional(),
  replyToId: z.string().uuid().optional(),
  expiresInSeconds: z.number().int().min(60).max(604800).optional(),
  stickerId: z.string().trim().max(40).optional(),
}).refine((value) => value.body.trim().length > 0 || (value.attachments?.length ?? 0) > 0 || Boolean(value.stickerId), 'Send a message or an attachment.')
const uploadSchema = z.object({
  data: z.string().min(100).max(8_000_000),
  contentType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
})
const editSchema = z.object({ body: z.string().min(1).max(4000) })
const directSchema = z.object({ userId: z.string().uuid() })

export function registerConversationRoutes(
  app: FastifyInstance,
  auth: AuthService,
  conversations: ConversationService,
  redis: RedisService,
  config: AppConfig,
): void {
  const guard = makeAuthGuard(auth)

  app.get('/v1/conversations', { preHandler: guard }, async (request) => {
    const query = listQuery.parse(request.query)
    return conversations.listForUser(requireAuth(request).userId, query.kind)
  })

  app.get('/v1/conversations/unread-count', { preHandler: guard }, async (request) => {
    return { count: await conversations.unreadCount(requireAuth(request).userId) }
  })

  app.get('/v1/conversations/by-channel/:channelId', { preHandler: guard }, async (request) => {
    const params = channelParam.parse(request.params)
    return conversations.getConversationByChannel(requireAuth(request).userId, params.channelId)
  })

  app.get('/v1/conversations/:conversationId', { preHandler: guard }, async (request) => {
    const params = conversationParam.parse(request.params)
    return conversations.getConversation(requireAuth(request).userId, params.conversationId)
  })

  app.get('/v1/conversations/:conversationId/messages', { preHandler: guard }, async (request) => {
    const params = conversationParam.parse(request.params)
    const query = querySchema.parse(request.query)
    return conversations.getMessages(requireAuth(request).userId, params.conversationId, query)
  })

  app.get('/v1/attachments/messages/:filename', async (request, reply) => {
    const params = z.object({ filename: z.string().min(1).max(180) }).parse(request.params)
    const query = z.object({ exp: z.string(), sig: z.string() }).parse(request.query)
    const filename = path.basename(params.filename)
    if (!verifyAttachment(filename, query.exp, query.sig, config.jwtSecret)) {
      return reply.status(403).send({ error: 'attachment_signature_invalid', message: 'This attachment link is invalid or expired.' })
    }
    if (!/^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp|gif)$/.test(filename)) {
      return reply.status(404).send({ error: 'not_found', message: 'Attachment not found.' })
    }
    const extension = path.extname(filename).slice(1).toLowerCase()
    const contentType = extension === 'png' ? 'image/png' : extension === 'gif' ? 'image/gif' : extension === 'webp' ? 'image/webp' : 'image/jpeg'
    try {
      const buffer = await fs.readFile(path.join(config.uploadsDir, '..', 'private-uploads', 'messages', filename))
      return reply.header('cache-control', 'private, max-age=86400').header('x-content-type-options', 'nosniff').type(contentType).send(buffer)
    } catch {
      return reply.status(404).send({ error: 'not_found', message: 'Attachment not found.' })
    }
  })

  app.post('/v1/uploads/message', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    const body = uploadSchema.parse(request.body)
    const rate = await redis.consume(`uploads:${context.userId}`, 20, 60)
    if (!rate.allowed) throw tooManyRequests('Too many uploads. Try again shortly.', rate.retryAfter)
    const raw = body.data.includes(',') ? body.data.slice(body.data.indexOf(',') + 1) : body.data
    const buffer = Buffer.from(raw, 'base64')
    if (!buffer.length || buffer.length > 5_000_000) throw badRequest('Images must be between 1 byte and 5 MB.')
    const detected = sniffRaster(buffer)
    if (!detected || detected !== body.contentType) throw badRequest('Only PNG, JPEG, WebP, or GIF images are accepted.')
    const normalized = await normalizeRaster(buffer)
    const directory = path.join(config.uploadsDir, '..', 'private-uploads', 'messages')
    await fs.mkdir(directory, { recursive: true })
    const filename = `${context.userId}-${randomUUID()}.webp`
    await fs.writeFile(path.join(directory, filename), normalized.buffer, { mode: 0o644 })
    const signed = signAttachment(filename, config.publicUrl, config.jwtSecret)
    const publicUrl = `${config.publicUrl.replace(/\/$/, '')}${signed.urlPath}`
    const attachment: MessageAttachment = {
      id: randomUUID(),
      url: publicUrl,
      name: filename,
      contentType: 'image/webp',
      kind: detected === 'image/gif' ? 'gif' : 'image',
      width: normalized.width,
      height: normalized.height,
    }
    return reply.status(201).send(attachment)
  })

  app.post('/v1/conversations/:conversationId/messages', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    const params = conversationParam.parse(request.params)
    const body = sendSchema.parse(request.body)
    const attachmentBase = new URL('/v1/attachments/messages/', config.publicUrl)
    for (const attachment of body.attachments ?? []) {
      let parsed: URL
      try { parsed = new URL(attachment.url) } catch { throw badRequest('Attachment URL is invalid.') }
      if (parsed.origin !== attachmentBase.origin || !parsed.pathname.startsWith(attachmentBase.pathname)) {
        throw badRequest('Attachments must be uploaded through RiftPilot.')
      }
      let filename: string
      try { filename = path.basename(decodeURIComponent(parsed.pathname)) } catch { throw badRequest('Attachment URL is invalid.') }
      const exp = parsed.searchParams.get('exp') ?? ''
      const sig = parsed.searchParams.get('sig') ?? ''
      if (!/^[a-zA-Z0-9._-]+\.webp$/.test(filename) || !verifyAttachment(filename, exp, sig, config.jwtSecret)) {
        throw badRequest('Attachment link is invalid or expired.')
      }
      if (attachment.contentType !== 'image/webp') throw badRequest('Attachments must be normalized by RiftPilot.')
    }
    const rate = await redis.consume(`messages:${context.userId}`, 60, 60)
    if (!rate.allowed) throw tooManyRequests('You are sending messages too quickly.', rate.retryAfter)
    const message = await conversations.sendMessage(context.userId, params.conversationId, body)
    return reply.status(201).send(message)
  })

  app.get('/v1/conversations/:conversationId/search', { preHandler: guard }, async (request) => {
    const params = conversationParam.parse(request.params)
    const query = z.object({ q: z.string().trim().min(2).max(100) }).parse(request.query)
    return conversations.searchMessages(requireAuth(request).userId, params.conversationId, query.q)
  })

  app.post('/v1/conversations/:conversationId/typing', { preHandler: guard }, async (request, reply) => {
    const params = conversationParam.parse(request.params)
    await conversations.typing(requireAuth(request).userId, params.conversationId)
    return reply.status(204).send()
  })

  app.post('/v1/messages/:messageId/reactions', { preHandler: guard }, async (request) => {
    const params = messageParam.parse(request.params)
    const body = z.object({ emoji: z.string().trim().min(1).max(16) }).parse(request.body)
    return conversations.toggleReaction(requireAuth(request).userId, params.messageId, body.emoji)
  })

  app.post('/v1/messages/:messageId/pin', { preHandler: guard }, async (request) => {
    const params = messageParam.parse(request.params)
    return conversations.setPinned(requireAuth(request).userId, params.messageId, true)
  })

  app.post('/v1/messages/:messageId/unpin', { preHandler: guard }, async (request) => {
    const params = messageParam.parse(request.params)
    return conversations.setPinned(requireAuth(request).userId, params.messageId, false)
  })

  app.patch('/v1/messages/:messageId', { preHandler: guard }, async (request) => {
    const params = messageParam.parse(request.params)
    const body = editSchema.parse(request.body)
    return conversations.editMessage(requireAuth(request).userId, params.messageId, body.body)
  })

  app.delete('/v1/messages/:messageId', { preHandler: guard }, async (request, reply) => {
    const params = messageParam.parse(request.params)
    await conversations.deleteMessage(requireAuth(request).userId, params.messageId)
    return reply.status(204).send()
  })

  app.post('/v1/conversations/:conversationId/read', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    const params = conversationParam.parse(request.params)
    if (!params.conversationId) throw badRequest('Conversation id is required.')
    await conversations.markRead(context.userId, params.conversationId)
    return reply.status(204).send()
  })

  app.post('/v1/conversations/direct', { preHandler: guard }, async (request, reply) => {
    const body = directSchema.parse(request.body)
    const context = requireAuth(request)
    const conversationId = await conversations.createDirectConversation(context.userId, body.userId)
    const conversation = await conversations.getConversation(context.userId, conversationId)
    return reply.status(201).send(conversation)
  })
}

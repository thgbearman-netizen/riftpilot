import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { FriendsService } from './service.ts'
import { makeAuthGuard, requireAuth } from '../../plugins/auth.ts'
import type { AuthService } from '../auth/service.ts'

const requestSchema = z
  .object({
    userId: z.string().uuid().optional(),
    handle: z.string().trim().min(2).max(24).optional(),
  })
  .refine((value) => Boolean(value.userId) !== Boolean(value.handle), { message: 'Provide either userId or handle.' })

const idParam = z.object({ id: z.string().uuid() })
const userParam = z.object({ userId: z.string().uuid() })

export function registerFriendRoutes(app: FastifyInstance, auth: AuthService, friends: FriendsService): void {
  const guard = makeAuthGuard(auth)

  app.get('/v1/friends', { preHandler: guard }, async (request) => {
    return friends.list(requireAuth(request).userId)
  })

  app.get('/v1/users/search', { preHandler: guard }, async (request) => {
    const { q } = z.object({ q: z.string().trim().max(40).default('') }).parse(request.query)
    return friends.search(requireAuth(request).userId, q)
  })

  app.post('/v1/friends/requests', { preHandler: guard }, async (request, reply) => {
    const body = requestSchema.parse(request.body)
    const result = await friends.sendRequest(requireAuth(request).userId, body)
    return reply.status(result.accepted ? 200 : 201).send(result)
  })

  app.post('/v1/friends/requests/:id/accept', { preHandler: guard }, async (request) => {
    const { id } = idParam.parse(request.params)
    return friends.accept(requireAuth(request).userId, id)
  })

  app.post('/v1/friends/requests/:id/decline', { preHandler: guard }, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await friends.decline(requireAuth(request).userId, id)
    return reply.status(204).send()
  })

  app.delete('/v1/friends/requests/:id', { preHandler: guard }, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await friends.cancel(requireAuth(request).userId, id)
    return reply.status(204).send()
  })

  app.delete('/v1/friends/:userId', { preHandler: guard }, async (request, reply) => {
    const params = userParam.parse(request.params)
    await friends.remove(requireAuth(request).userId, params.userId)
    return reply.status(204).send()
  })

  app.post('/v1/blocks/:userId', { preHandler: guard }, async (request, reply) => {
    const params = userParam.parse(request.params)
    await friends.block(requireAuth(request).userId, params.userId)
    return reply.status(204).send()
  })

  app.delete('/v1/blocks/:userId', { preHandler: guard }, async (request, reply) => {
    const params = userParam.parse(request.params)
    await friends.unblock(requireAuth(request).userId, params.userId)
    return reply.status(204).send()
  })
}

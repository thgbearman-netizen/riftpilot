import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AuthService } from '../auth/service.ts'
import type { PresetService } from './service.ts'
import { makeAuthGuard, requireAuth } from '../../plugins/auth.ts'

const role = z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
const inputSchema = z.object({
  id: z.string().uuid().optional(),
  championId: z.string().trim().min(1).max(40),
  role,
  name: z.string().trim().min(2).max(60),
  primaryTree: z.string().trim().min(1).max(40),
  secondaryTree: z.string().trim().min(1).max(40),
  primarySelections: z.array(z.string().max(80)).max(8),
  secondarySelections: z.array(z.string().max(80)).max(8),
  shards: z.array(z.string().max(80)).max(3),
  summonerSpells: z.array(z.string().max(40)).max(2),
  isFavorite: z.boolean().optional(),
})
const idParam = z.object({ presetId: z.string().uuid() })

export function registerPresetRoutes(app: FastifyInstance, auth: AuthService, presets: PresetService): void {
  const guard = makeAuthGuard(auth)
  app.get('/v1/presets', { preHandler: guard }, async (request) => presets.list(requireAuth(request).userId))
  app.post('/v1/presets', { preHandler: guard }, async (request, reply) => {
    const body = inputSchema.parse(request.body)
    const result = await presets.save(requireAuth(request).userId, body)
    return reply.status(body.id ? 200 : 201).send(result)
  })
  app.delete('/v1/presets/:presetId', { preHandler: guard }, async (request, reply) => {
    const params = idParam.parse(request.params)
    await presets.remove(requireAuth(request).userId, params.presetId)
    return reply.status(204).send()
  })
}

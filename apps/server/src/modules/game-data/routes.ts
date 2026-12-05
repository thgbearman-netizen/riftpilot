import type { FastifyInstance } from 'fastify'
import type { GameDataService } from './service.ts'
import type { RedisService } from '../../lib/redis.ts'
import { clientIp } from '../../lib/http.ts'
import { tooManyRequests } from '../../lib/errors.ts'

export function registerGameDataRoutes(app: FastifyInstance, gameData: GameDataService, redis: RedisService): void {
  app.get('/v1/game-data', async (request) => {
    const rate = await redis.consume(`game-data:${clientIp(request)}`, 60, 60)
    if (!rate.allowed) throw tooManyRequests('Game data refresh limit reached.', rate.retryAfter)
    return gameData.bootstrap()
  })
}

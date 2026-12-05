import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AuthService } from '../auth/service.ts'
import type { AnalysisService } from './service.ts'
import { makeAuthGuard, requireAuth } from '../../plugins/auth.ts'

const reportQuery = z.object({
  accountId: z.string().uuid(),
  style: z.enum(['concise', 'detailed']).optional(),
})
const askSchema = z.object({
  accountId: z.string().uuid(),
  question: z.string().trim().min(1).max(500),
})

export function registerAnalysisRoutes(app: FastifyInstance, auth: AuthService, analysis: AnalysisService): void {
  const guard = makeAuthGuard(auth)
  app.get('/v1/analysis/report', { preHandler: guard }, async (request) => {
    const query = reportQuery.parse(request.query)
    return analysis.report(requireAuth(request).userId, query.accountId, query.style ?? 'detailed')
  })
  app.post('/v1/analysis/ask', { preHandler: guard }, async (request) => {
    const body = askSchema.parse(request.body)
    return analysis.ask(requireAuth(request).userId, body.accountId, body.question)
  })
}

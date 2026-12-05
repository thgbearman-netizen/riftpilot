import type { sessions, users } from './db/schema.ts'

declare module 'fastify' {
  interface FastifyRequest {
    auth: {
      userId: string
      sessionId: string
      user: typeof users.$inferSelect
      session: typeof sessions.$inferSelect
    } | null
  }
}

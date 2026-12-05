import type { FastifyReply, FastifyRequest } from 'fastify'
import { bearerToken } from '../lib/http.ts'
import type { AuthService } from '../modules/auth/service.ts'

export function makeAuthGuard(auth: AuthService) {
  return async function authGuard(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    const token = bearerToken(request)
    const context = await auth.authenticate(token)
    request.auth = {
      userId: context.userId,
      sessionId: context.sessionId,
      user: context.user,
      session: context.session,
    }
  }
}

export function requireAuth(request: FastifyRequest) {
  if (!request.auth) throw new Error('auth guard was not applied to this route')
  return request.auth
}

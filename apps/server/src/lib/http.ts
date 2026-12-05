import type { FastifyRequest } from 'fastify'
import { unauthorized } from './errors.ts'

export function bearerToken(request: FastifyRequest): string {
  const header = request.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    throw unauthorized('Missing bearer token.', 'missing_access_token')
  }
  const token = header.slice('Bearer '.length).trim()
  if (!token) throw unauthorized('Missing bearer token.', 'missing_access_token')
  return token
}

export function clientIp(request: FastifyRequest): string {
  return request.ip || request.socket.remoteAddress || 'unknown'
}

export function userAgent(request: FastifyRequest): string {
  return String(request.headers['user-agent'] ?? '').slice(0, 500)
}

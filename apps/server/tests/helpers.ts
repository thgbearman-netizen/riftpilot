import { createDatabase, type DatabaseHandle } from '../src/db/client.ts'
import { migrateDatabase } from '../src/db/migrate.ts'
import { RedisService } from '../src/lib/redis.ts'
import { buildServer } from '../src/app.ts'
import { loadConfig, type AppConfig } from '../src/config.ts'
import type { GoogleIdentityVerifier } from '../src/lib/google-auth.ts'
import type { FastifyInstance } from 'fastify'
import type { InjectOptions, Response as InjectResponse } from 'light-my-request'
import { unauthorized } from '../src/lib/errors.ts'

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://riftpilot:riftpilot_dev@127.0.0.1:55432/riftpilot_test'
export const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:56379/1'

const fakeGoogle: GoogleIdentityVerifier = {
  async verify(idToken: string) {
    if (idToken.startsWith('unverified:')) {
      throw unauthorized('Google must provide a verified email address.', 'google_email_unverified')
    }
    const [, sub, email, ...nameParts] = idToken.split(':')
    if (!sub || !email) throw unauthorized('Invalid test Google token.')
    return {
      sub,
      email,
      emailVerified: true,
      name: nameParts.join(':') || email.split('@')[0]!,
      picture: null,
    }
  },
}

export interface TestContext {
  app: FastifyInstance
  config: AppConfig
  database: DatabaseHandle
  redis: RedisService
  baseUrl: string
}

export async function createTestContext(): Promise<TestContext> {
  await migrateDatabase(TEST_DATABASE_URL)
  const config = loadConfig({
    nodeEnv: 'test',
    databaseUrl: TEST_DATABASE_URL,
    redisUrl: TEST_REDIS_URL,
    jwtSecret: 'test-secret-riftpilot-0123456789abcdef',
    googleClientId: 'test-client-id',
    googleAllowedAudience: 'test-client-id',
    riotApiKey: '',
    registrationInviteRequired: false,
    logLevel: 'silent',
  })
  const database = createDatabase(TEST_DATABASE_URL, { max: 5 })
  const redis = new RedisService(TEST_REDIS_URL)
  const { app } = await buildServer({
    config,
    database,
    redis,
    googleVerifier: fakeGoogle,
    ownResources: false,
    prewarm: false,
    logger: false,
  })
  await app.listen({ port: 0, host: '127.0.0.1' })
  const address = app.server.address()
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port.')
  return {
    app,
    config,
    database,
    redis,
    baseUrl: `http://127.0.0.1:${address.port}`,
  }
}

export async function closeTestContext(context: TestContext): Promise<void> {
  await context.app.close()
  await context.redis.close()
  await context.database.close()
}

export async function resetDatabase(context: TestContext): Promise<void> {
  await context.database.pool.query('TRUNCATE users CASCADE')
  await context.database.pool.query('TRUNCATE pending_registrations CASCADE')
  await context.database.pool.query('TRUNCATE registration_invites CASCADE')
  await context.database.pool.query('TRUNCATE cache_entries')
  await context.database.pool.query('TRUNCATE oauth_transactions')
  await context.redis.client.flushdb()
}

export async function login(context: TestContext, identity: { sub: string; email: string; name?: string }) {
  const response = await context.app.inject({
    method: 'POST',
    url: '/v1/auth/google',
    headers: { 'content-type': 'application/json' },
    payload: {
      idToken: `test:${identity.sub}:${identity.email}:${identity.name ?? identity.sub}`,
      deviceName: 'Test harness',
    },
  })
  if (response.statusCode !== 200) throw new Error(`Login failed: ${response.statusCode} ${response.body}`)
  return response.json() as import('@riftpilot/shared').AuthResult
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` }
}

export async function api(
  context: TestContext,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  token: string,
  payload?: unknown,
) {
  const options: InjectOptions = {
    method,
    url,
    headers: { ...authHeader(token), ...(payload ? { 'content-type': 'application/json' } : {}) },
    ...(payload !== undefined ? { payload: payload as InjectOptions['payload'] } : {}),
  }
  return context.app.inject(options) as Promise<InjectResponse>
}

export async function makeFriends(context: TestContext, a: { token: string; id: string }, b: { token: string; id: string }) {
  const request = await api(context, 'POST', '/v1/friends/requests', a.token, { userId: b.id })
  if (request.statusCode !== 201) throw new Error(`Request failed: ${request.body}`)
  const requestBody = request.json() as { request: { id: string } }
  const accept = await api(context, 'POST', `/v1/friends/requests/${requestBody.request.id}/accept`, b.token)
  if (accept.statusCode !== 200) throw new Error(`Accept failed: ${accept.body}`)
  return accept.json() as { friend: unknown; conversationId: string }
}

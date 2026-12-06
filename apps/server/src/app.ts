import fs from 'node:fs'
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import fastifyStatic from '@fastify/static'
import type { ServerConfig } from '@riftpilot/shared'
import type { AppConfig } from './config.ts'
import { createDatabase, type DatabaseHandle } from './db/client.ts'
import { RedisService } from './lib/redis.ts'
import { RealtimeService } from './lib/realtime.ts'
import { PermissionService } from './lib/permission-service.ts'
import { registerErrorHandler } from './lib/errors.ts'
import { AuthService } from './modules/auth/service.ts'
import { createGoogleVerifier, type GoogleIdentityVerifier } from './lib/google-auth.ts'
import { EmailService } from './lib/email.ts'
import { GoogleOAuthService } from './modules/auth/google-oauth.ts'
import { registerOAuthRoutes } from './modules/auth/oauth-routes.ts'
import { FriendsService } from './modules/friends/service.ts'
import { ConversationService } from './modules/conversations/service.ts'
import { CommunityService } from './modules/communities/service.ts'
import { GameDataService } from './modules/game-data/service.ts'
import { RiotService } from './modules/riot/service.ts'
import { AnalysisService } from './modules/analysis/service.ts'
import { PresetService } from './modules/presets/service.ts'
import { VoiceService } from './modules/voice/service.ts'
import { registerAuthRoutes } from './modules/auth/routes.ts'
import { registerUserRoutes } from './modules/users/routes.ts'
import { registerFriendRoutes } from './modules/friends/routes.ts'
import { registerConversationRoutes } from './modules/conversations/routes.ts'
import { registerCommunityRoutes } from './modules/communities/routes.ts'
import { registerEventRoutes } from './modules/events/routes.ts'
import { registerGateway } from './gateway/ws-server.ts'
import { registerGameDataRoutes } from './modules/game-data/routes.ts'
import { registerRiotRoutes } from './modules/riot/routes.ts'
import { registerAnalysisRoutes } from './modules/analysis/routes.ts'
import { registerPresetRoutes } from './modules/presets/routes.ts'
import { registerVoiceRoutes } from './modules/voice/routes.ts'

export interface ServerContext {
  config: AppConfig
  database: DatabaseHandle
  redis: RedisService
  auth: AuthService
  realtime: RealtimeService
  conversations: ConversationService
  friends: FriendsService
  communities: CommunityService
  gameData: GameDataService
  riot: RiotService
  voice: VoiceService
}

export interface BuildServerOptions {
  config: AppConfig
  database?: DatabaseHandle
  redis?: RedisService
  googleVerifier?: GoogleIdentityVerifier
  logger?: FastifyServerOptions['logger']
  ownResources?: boolean
  prewarm?: boolean
}

export async function buildServer(options: BuildServerOptions): Promise<{ app: FastifyInstance; context: ServerContext }> {
  const database = options.database ?? createDatabase(options.config.databaseUrl)
  const redis = options.redis ?? new RedisService(options.config.redisUrl)
  const ownsResources = options.ownResources ?? !options.database
  const logger = options.logger ?? {
    level: options.config.logLevel,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers["x-webhook-token"]',
        'req.headers.cookie',
        'req.body.idToken',
        'req.body.refreshToken',
        'req.body.password',
        'res.headers["set-cookie"]',
      ],
      censor: '[REDACTED]',
    },
    transport:
      options.config.nodeEnv === 'development'
        ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss.l', ignore: 'pid,hostname' } }
        : undefined,
  }

  fs.mkdirSync(options.config.uploadsDir, { recursive: true })
  const app = Fastify({
    logger,
    trustProxy: options.config.trustProxy,
    bodyLimit: 1_048_576,
    requestTimeout: 30_000,
    connectionTimeout: 10_000,
  })
  registerErrorHandler(app)
  app.decorateRequest('auth', null)
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: false })
  await app.register(fastifyStatic, {
    root: options.config.uploadsDir,
    prefix: '/uploads/',
    decorateReply: false,
    cacheControl: true,
    maxAge: '7d',
    immutable: true,
  })
  await app.register(cors, {
    origin: options.config.nodeEnv === 'production' ? false : [options.config.appOrigin, 'http://127.0.0.1:5173', 'http://localhost:5173'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['authorization', 'content-type', 'last-event-id'],
    exposedHeaders: ['content-type'],
    credentials: false,
    maxAge: 600,
  })

  const google = options.googleVerifier ?? createGoogleVerifier(options.config.googleClientId)
  const email = new EmailService(options.config, database)
  const auth = new AuthService(options.config, database, redis, google, email)
  const googleOAuth = new GoogleOAuthService(options.config, database, google, auth)
  const realtime = new RealtimeService(options.config, database, redis)
  const permissions = new PermissionService(database)
  const conversations = new ConversationService(database, realtime, permissions)
  const friends = new FriendsService(database, realtime, conversations)
  const communities = new CommunityService(database, realtime, conversations, email, options.config, redis, permissions)
  const gameData = new GameDataService(database)
  const riot = new RiotService(options.config, database, gameData)
  const analysis = new AnalysisService(riot)
  const presets = new PresetService(database)
  const voice = new VoiceService(database, redis, realtime)
  const context: ServerContext = { config: options.config, database, redis, auth, realtime, conversations, friends, communities, gameData, riot, voice }

  app.get('/health', async () => {
    const started = Date.now()
    let dbOk = false
    try {
      await database.pool.query('SELECT 1')
      dbOk = true
    } catch {
      dbOk = false
    }
    const redisHealth = await redis.health()
    return {
      status: dbOk && redisHealth.ok ? 'ok' : 'degraded',
      service: 'riftpilot-api',
      version: '0.4.8',
      uptimeSeconds: Math.floor(process.uptime()),
      latencyMs: Date.now() - started,
      checks: {
        database: dbOk ? 'up' : 'down',
        redis: redisHealth.ok ? 'up' : 'down',
      },
      integrations: {
        google: options.config.googleEnabled ? 'configured' : 'not_configured',
        riot: options.config.riotEnabled ? 'configured' : 'not_configured',
      },
    }
  })

  app.get('/v1/server-config', async (): Promise<ServerConfig> => ({
    googleEnabled: options.config.googleEnabled,
    googleClientId: options.config.googleClientId || null,
    riotEnabled: options.config.riotEnabled,
    environment: options.config.nodeEnv,
    sseHeartbeatMs: options.config.sseHeartbeatMs,
  }))

  registerAuthRoutes(app, auth, redis, options.config)
  registerOAuthRoutes(app, googleOAuth, redis, options.config)
  registerUserRoutes(app, auth, friends, conversations, riot, realtime, email, database, options.config)
  registerFriendRoutes(app, auth, friends)
  registerConversationRoutes(app, auth, conversations, redis, options.config)
  registerCommunityRoutes(app, auth, communities, redis, options.config)
  registerEventRoutes(app, auth, realtime, options.config)
  registerGateway(app, auth, realtime, redis, options.config)
  registerGameDataRoutes(app, gameData, redis)
  registerRiotRoutes(app, auth, riot, redis)
  registerAnalysisRoutes(app, auth, analysis)
  registerPresetRoutes(app, auth, presets)
  registerVoiceRoutes(app, auth, voice, redis)

  realtime.startCleanupJob()
  if (options.prewarm !== false) {
    void gameData.bootstrap().catch((error) => app.log.warn({ err: error }, 'game data prewarm failed'))
  }

  app.addHook('onClose', async () => {
    realtime.dispose()
    if (ownsResources) {
      await redis.close()
      await database.close()
    }
  })

  return { app, context }
}

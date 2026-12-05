import path from 'node:path'
import { config as loadDotenv } from 'dotenv'
import { z } from 'zod'

loadDotenv({ path: path.resolve(process.cwd(), '.env'), quiet: true })
loadDotenv({ path: path.resolve(process.cwd(), '../../.env'), quiet: true, override: false })

const booleanish = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((value) => value === 'true' || value === '1')

const flag = z.union([z.boolean(), z.enum(['true', 'false', '1', '0'])]).optional().transform((value) => typeof value === 'boolean' ? value : value === 'true' || value === '1')

const configSchema = z.object({
  nodeEnv: z.enum(['development', 'test', 'production']).default('development'),
  port: z.coerce.number().int().min(1).max(65535).default(8787),
  host: z.string().default('127.0.0.1'),
  databaseUrl: z.string().min(1),
  redisUrl: z.string().min(1),
  jwtSecret: z.string().min(32),
  activationCodePepper: z.string().min(16).optional(),
  accessTokenTtlSeconds: z.coerce.number().int().min(60).max(3600).default(900),
  refreshTokenTtlDays: z.coerce.number().int().min(1).max(90).default(30),
  appOrigin: z.string().default('http://127.0.0.1:5173'),
  publicUrl: z.string().url().optional(),
  uploadsDir: z.string().optional(),
  resendApiKey: z.string().default(''),
  emailFrom: z.string().default('RiftPilot <onboarding@resend.dev>'),
  publicAppUrl: z.string().default('http://127.0.0.1:8787'),
  googleClientId: z.string().default(''),
  googleClientSecret: z.string().default(''),
  googleAllowedAudience: z.string().default(''),
  googleRedirectUri: z.string().default(''),
  riotApiKey: z.string().default(''),
  riotRegionalRoute: z.string().default('americas'),
  riotPlatformRegion: z.string().default('na1'),
  logLevel: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  trustProxy: booleanish,
  sseHeartbeatMs: z.coerce.number().int().min(5000).max(60000).default(20_000),
  sseEventRetentionDays: z.coerce.number().int().min(1).max(30).default(7),
  registrationActivationRequired: flag.default(true),
})

export type AppConfig = Omit<z.infer<typeof configSchema>, 'publicUrl' | 'uploadsDir'> & {
  publicUrl: string
  uploadsDir: string
  activationCodePepper: string
  resendApiKey: string
  emailFrom: string
  publicAppUrl: string
  googleEnabled: boolean
  riotEnabled: boolean
  registrationActivationRequired: boolean
}

export function loadConfig(overrides: Partial<Record<string, unknown>> = {}): AppConfig {
  const raw = {
    nodeEnv: process.env.NODE_ENV,
    port: process.env.PORT,
    host: process.env.HOST,
    databaseUrl: process.env.DATABASE_URL,
    redisUrl: process.env.REDIS_URL,
    jwtSecret: process.env.JWT_SECRET,
    activationCodePepper: process.env.ACTIVATION_CODE_PEPPER,
    accessTokenTtlSeconds: process.env.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: process.env.REFRESH_TOKEN_TTL_DAYS,
    appOrigin: process.env.APP_ORIGIN,
    publicUrl: process.env.PUBLIC_URL,
    uploadsDir: process.env.UPLOADS_DIR,
    resendApiKey: process.env.RESEND_API_KEY,
    emailFrom: process.env.EMAIL_FROM,
    publicAppUrl: process.env.PUBLIC_APP_URL,
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
    googleAllowedAudience: process.env.GOOGLE_ALLOWED_AUDIENCE,
    googleRedirectUri: process.env.GOOGLE_REDIRECT_URI,
    riotApiKey: process.env.RIOT_API_KEY,
    riotRegionalRoute: process.env.RIOT_REGIONAL_ROUTE,
    riotPlatformRegion: process.env.RIOT_PLATFORM_REGION,
    logLevel: process.env.LOG_LEVEL,
    trustProxy: process.env.TRUST_PROXY,
    sseHeartbeatMs: process.env.SSE_HEARTBEAT_MS,
    sseEventRetentionDays: process.env.SSE_EVENT_RETENTION_DAYS,
    registrationActivationRequired: process.env.REGISTRATION_ACTIVATION_REQUIRED ?? process.env.REGISTRATION_INVITE_REQUIRED,
    ...overrides,
  }
  const parsed = configSchema.parse(raw)
  const googleEnabled = Boolean(parsed.googleClientId && parsed.googleClientSecret && parsed.googleRedirectUri)
  const googleRedirectUri = parsed.googleRedirectUri || `http://127.0.0.1:${parsed.port}/v1/auth/google/callback`
  const publicUrl = parsed.publicUrl || `http://127.0.0.1:${parsed.port}`
  const uploadsDir = path.resolve(parsed.uploadsDir || path.join(process.cwd(), 'uploads'))
  return {
    ...parsed,
    googleRedirectUri,
    publicUrl,
    uploadsDir,
    activationCodePepper: parsed.activationCodePepper || parsed.jwtSecret,
    googleEnabled,
    riotEnabled: Boolean(parsed.riotApiKey),
    registrationActivationRequired: Boolean(parsed.registrationActivationRequired),
  }
}

export function redactedConfig(config: AppConfig) {
  return {
    environment: config.nodeEnv,
    port: config.port,
    googleEnabled: config.googleEnabled,
    riotEnabled: config.riotEnabled,
    databaseConfigured: Boolean(config.databaseUrl),
    redisConfigured: Boolean(config.redisUrl),
    sse: {
      heartbeatMs: config.sseHeartbeatMs,
      retentionDays: config.sseEventRetentionDays,
    },
  }
}

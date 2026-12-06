import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import type { AuthResult, RefreshResult, SessionInfo } from '@riftpilot/shared'
import type { AppConfig } from '../../config.ts'
import type { EmailService } from '../../lib/email.ts'
import type { Database, DatabaseHandle } from '../../db/client.ts'
import { desktopAuthCodes, sessions, users } from '../../db/schema.ts'
import { createOpaqueToken, handleCandidate, handleSeed, hashIp, sha256, uuid } from '../../lib/crypto.ts'
import { conflict, forbidden, tooManyRequests, unauthorized } from '../../lib/errors.ts'
import type { GoogleIdentity, GoogleIdentityVerifier } from '../../lib/google-auth.ts'
import type { RedisService } from '../../lib/redis.ts'
import { signAccessToken, verifyAccessToken } from '../../lib/tokens.ts'
import { mapUserProfile } from '../users/dto.ts'
import type { UserRow } from '../users/types.ts'

type SessionRow = typeof sessions.$inferSelect

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}


function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: unknown }).code === '23505'
}

export interface SessionMeta {
  ip: string
  userAgent: string
  deviceName?: string
}

export interface AuthenticatedContext {
  userId: string
  sessionId: string
  user: UserRow
  session: SessionRow
}

export class AuthService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseHandle,
    private readonly redis: RedisService,
    private readonly google: GoogleIdentityVerifier,
    private readonly email: EmailService,
  ) {}

  get db(): Database {
    return this.database.db
  }

  private async findUniqueHandle(seed: string): Promise<string> {
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const candidate = handleCandidate(seed, attempt)
      const existing = await this.db.select({ id: users.id }).from(users).where(eq(users.handle, candidate)).limit(1)
      if (!existing.length) return candidate
    }
    return `${seed.slice(0, 12)}_${uuid().replaceAll('-', '').slice(0, 8)}`
  }

  private async createSessionForUser(
    user: UserRow,
    meta: SessionMeta,
    familyId = uuid(),
    now = new Date(),
  ): Promise<{ session: SessionRow; refreshToken: string; accessToken: string; expiresIn: number }> {
    const refreshToken = createOpaqueToken(48)
    const expiresAt = new Date(now.getTime() + this.config.refreshTokenTtlDays * 86_400_000)
    const [session] = await this.db
      .insert(sessions)
      .values({
        userId: user.id,
        familyId,
        refreshTokenHash: sha256(refreshToken),
        deviceName: meta.deviceName?.slice(0, 80) || 'RiftPilot Desktop',
        userAgent: meta.userAgent.slice(0, 500),
        ipHash: hashIp(meta.ip, this.config.jwtSecret),
        expiresAt,
      })
      .returning()
    if (!session) throw new Error('Session insert returned no row.')
    const accessToken = await signAccessToken({
      userId: user.id,
      sessionId: session.id,
      secret: this.config.jwtSecret,
      ttlSeconds: this.config.accessTokenTtlSeconds,
    })
    return { session, refreshToken, accessToken, expiresIn: this.config.accessTokenTtlSeconds }
  }

  private sessionInfo(session: SessionRow, currentSessionId?: string): SessionInfo {
    return {
      id: session.id,
      deviceName: session.deviceName,
      userAgent: session.userAgent,
      createdAt: session.createdAt.toISOString(),
      lastUsedAt: session.lastUsedAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      current: session.id === currentSessionId,
    }
  }

  async resolveGoogleIdentity(identity: GoogleIdentity): Promise<{ user: UserRow }> {
    const email = normalizeEmail(identity.email)
    const now = new Date()
    let existing = (await this.db
      .select()
      .from(users)
      .where(and(eq(users.googleSub, identity.sub), isNull(users.deletedAt)))
      .limit(1))[0]

    if (existing) {
      if (existing.accountStatus === 'disabled') throw forbidden('This RiftPilot account is disabled.', 'account_disabled')
      if (existing.accountStatus === 'pending') throw forbidden('This RiftPilot account is not active yet.', 'account_pending')
      if (normalizeEmail(existing.email ?? '') !== email) {
        const emailOwner = (await this.db.select({ id: users.id }).from(users).where(and(sql`lower(btrim(${users.email})) = ${email}`, isNull(users.deletedAt))).limit(1))[0]
        if (emailOwner && emailOwner.id !== existing.id) throw conflict('That email is already linked to a different account.', 'email_already_linked')
        const [updated] = await this.db.update(users).set({ email, updatedAt: now }).where(eq(users.id, existing.id)).returning()
        if (!updated) throw conflict('Profile could not be updated during sign-in.')
        existing = updated
      }
      const [updated] = await this.db.update(users).set({ lastSeenAt: now, lastLoginAt: now, avatarUrl: existing.avatarUrl ?? identity.picture, emailVerified: identity.emailVerified, updatedAt: now }).where(eq(users.id, existing.id)).returning()
      if (!updated) throw conflict('Profile could not be updated during sign-in.')
      return { user: updated }
    }
    if (!identity.emailVerified) throw forbidden('Your Google email must be verified before registering.', 'email_not_verified')
    const emailOwner = (await this.db.select().from(users).where(and(sql`lower(btrim(${users.email})) = ${email}`, isNull(users.deletedAt))).limit(1))[0]
    if (emailOwner) {
      if (emailOwner.accountStatus === 'disabled') throw forbidden('This RiftPilot account is disabled.', 'account_disabled')
      if (emailOwner.accountStatus === 'pending') throw forbidden('This RiftPilot account is not active yet.', 'account_pending')
      const [updated] = await this.db.update(users).set({ googleSub: identity.sub, email, emailVerified: identity.emailVerified, lastSeenAt: now, lastLoginAt: now, updatedAt: now }).where(eq(users.id, emailOwner.id)).returning()
      if (!updated) throw conflict('Could not link this Google account.')
      return { user: updated }
    }
    return { user: await this.createUserFromIdentity(identity) }
  }

  private async createUserFromIdentity(identity: GoogleIdentity): Promise<UserRow> {
    const email = normalizeEmail(identity.email)
    const now = new Date()
    let lastError: unknown
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const result = await this.db.transaction(async (tx) => {
          const bySub = (await tx.select().from(users).where(and(eq(users.googleSub, identity.sub), isNull(users.deletedAt))).limit(1))[0]
          if (bySub) return { user: bySub, created: false }
          const byEmail = (await tx.select().from(users).where(and(sql`lower(btrim(${users.email})) = ${email}`, isNull(users.deletedAt))).limit(1))[0]
          if (byEmail) {
            if (byEmail.accountStatus === 'disabled') throw forbidden('This RiftPilot account is disabled.', 'account_disabled')
            if (byEmail.accountStatus === 'pending') throw forbidden('This RiftPilot account is not active yet.', 'account_pending')
            const [linked] = await tx.update(users).set({ googleSub: identity.sub, email, emailVerified: identity.emailVerified, lastSeenAt: now, lastLoginAt: now, updatedAt: now }).where(eq(users.id, byEmail.id)).returning()
            if (!linked) throw conflict('Could not link this Google account.')
            return { user: linked, created: false }
          }
          const handle = await this.findUniqueHandle(handleSeed(email, identity.name))
          const [inserted] = await tx.insert(users).values({
            googleSub: identity.sub,
            email,
            emailVerified: identity.emailVerified,
            displayName: identity.name,
            handle,
            avatarUrl: identity.picture,
            accountStatus: 'active',
            lastSeenAt: now,
            lastLoginAt: now,
          }).returning()
          if (!inserted) throw conflict('RiftPilot could not create your account.', 'registration_failed')
          return { user: inserted, created: true }
        })
        if (result.created) void this.email.sendWelcome(email, identity.name)
        return result.user
      } catch (error) {
        lastError = error
        if (!isUniqueViolation(error) || attempt === 2) break
      }
    }
    const bySub = (await this.db.select().from(users).where(and(eq(users.googleSub, identity.sub), isNull(users.deletedAt))).limit(1))[0]
    if (bySub) return bySub
    throw lastError instanceof Error ? lastError : conflict('RiftPilot could not create your account.', 'registration_failed')
  }

  private async authResultFromSession(user: UserRow, session: SessionRow, refreshToken: string): Promise<AuthResult> {
    const accessToken = await signAccessToken({
      userId: user.id,
      sessionId: session.id,
      secret: this.config.jwtSecret,
      ttlSeconds: this.config.accessTokenTtlSeconds,
    })
    const activeRiot = (
      await this.database.pool.query<{ game_name: string; tag_line: string }>(
        'SELECT game_name, tag_line FROM riot_accounts WHERE user_id = $1 AND is_active = true LIMIT 1',
        [user.id],
      )
    ).rows[0]
    return {
      accessToken,
      refreshToken,
      expiresIn: this.config.accessTokenTtlSeconds,
      session: this.sessionInfo(session, session.id),
      user: mapUserProfile(user, {
        online: true,
        includePrivate: true,
        activeRiotId: activeRiot ? `${activeRiot.game_name}#${activeRiot.tag_line}` : null,
      }),
    }
  }

  private async authResultForUser(user: UserRow, meta: SessionMeta): Promise<AuthResult> {
    const created = await this.createSessionForUser(user, meta)
    await this.enforceSessionLimit(user.id)
    return this.authResultFromSession(user, created.session, created.refreshToken)
  }

  async loginWithGoogle(idToken: string, meta: SessionMeta): Promise<AuthResult> {
    if (!idToken || idToken.length > 20_000) throw unauthorized('A valid Google identity token is required.')
    const rate = await this.redis.consume(`auth:google:${hashIp(meta.ip, this.config.jwtSecret)}`, 20, 600)
    if (!rate.allowed) throw tooManyRequests('Too many sign-in attempts.', rate.retryAfter)
    const identity = await this.google.verify(idToken)
    const result = await this.resolveGoogleIdentity(identity)
    return this.authResultForUser(result.user, meta)
  }

  async createDesktopHandoff(userId: string, ip: string): Promise<{ code: string; expiresAt: string }> {
    const code = createOpaqueToken(32)
    const expiresAt = new Date(Date.now() + 90_000)
    await this.db.insert(desktopAuthCodes).values({
      userId,
      codeHash: sha256(code),
      ipHash: hashIp(ip, this.config.jwtSecret),
      expiresAt,
    })
    await this.db.delete(desktopAuthCodes).where(sql`${desktopAuthCodes.expiresAt} < now() - interval '1 hour'`)
    return { code, expiresAt: expiresAt.toISOString() }
  }

  async exchangeDesktopHandoff(code: string, meta: SessionMeta): Promise<AuthResult> {
    if (!code || code.length > 200) throw unauthorized('This desktop sign-in code is invalid.', 'invalid_handoff_code')
    const now = new Date()
    const user = await this.db.transaction(async (tx) => {
      const row = (
        await tx
          .select({ handoff: desktopAuthCodes, user: users })
          .from(desktopAuthCodes)
          .innerJoin(users, eq(users.id, desktopAuthCodes.userId))
          .where(eq(desktopAuthCodes.codeHash, sha256(code)))
          .for('update')
          .limit(1)
      )[0]
      if (!row || row.handoff.consumedAt || row.handoff.expiresAt.getTime() <= now.getTime() || row.user.deletedAt || row.user.accountStatus !== 'active') {
        return null
      }
      await tx.update(desktopAuthCodes).set({ consumedAt: now }).where(eq(desktopAuthCodes.id, row.handoff.id))
      return row.user
    })
    if (!user) throw unauthorized('This desktop sign-in code has expired or was already used.', 'invalid_handoff_code')
    return this.authResultForUser(user, meta)
  }


  async refresh(refreshToken: string, meta: SessionMeta): Promise<RefreshResult> {
    if (!refreshToken || refreshToken.length > 300) throw unauthorized('A valid refresh token is required.', 'invalid_refresh_token')
    const rate = await this.redis.consume(`auth:refresh:${hashIp(meta.ip, this.config.jwtSecret)}`, 120, 600)
    if (!rate.allowed) throw tooManyRequests('Too many refresh attempts.', rate.retryAfter)
    const tokenHash = sha256(refreshToken)
    const now = new Date()

    const result = await this.db.transaction(async (tx) => {
      const row = (
        await tx
          .select({ session: sessions, user: users })
          .from(sessions)
          .innerJoin(users, eq(users.id, sessions.userId))
          .where(eq(sessions.refreshTokenHash, tokenHash))
          .for('update')
          .limit(1)
      )[0]
      if (!row) return { kind: 'invalid' } as const
      if (row.session.revokedAt || row.session.replacedBy) {
        await tx
          .update(sessions)
          .set({ revokedAt: now, revokedReason: 'refresh_token_reuse' })
          .where(and(eq(sessions.familyId, row.session.familyId), isNull(sessions.revokedAt)))
        return { kind: 'reuse' } as const
      }
      if (row.session.expiresAt.getTime() <= now.getTime()) {
        await tx.update(sessions).set({ revokedAt: now, revokedReason: 'expired' }).where(eq(sessions.id, row.session.id))
        return { kind: 'expired' } as const
      }
      if (row.user.deletedAt) return { kind: 'deleted' } as const
      if (row.user.accountStatus !== 'active') {
        await tx.update(sessions).set({ revokedAt: now, revokedReason: 'account_inactive' }).where(eq(sessions.id, row.session.id))
        return { kind: 'inactive' } as const
      }

      const newRefreshToken = createOpaqueToken(48)
      const newSessionId = uuid()
      const expiresAt = new Date(now.getTime() + this.config.refreshTokenTtlDays * 86_400_000)
      await tx
        .update(sessions)
        .set({ revokedAt: now, revokedReason: 'rotated', replacedBy: newSessionId, lastUsedAt: now })
        .where(eq(sessions.id, row.session.id))
      const [newSession] = await tx
        .insert(sessions)
        .values({
          id: newSessionId,
          userId: row.user.id,
          familyId: row.session.familyId,
          refreshTokenHash: sha256(newRefreshToken),
          deviceName: meta.deviceName?.slice(0, 80) || row.session.deviceName,
          userAgent: meta.userAgent.slice(0, 500),
          ipHash: hashIp(meta.ip, this.config.jwtSecret),
          expiresAt,
        })
        .returning()
      if (!newSession) throw new Error('Session rotation returned no row.')
      return { kind: 'ok', newSession, newRefreshToken, user: row.user } as const
    })

    if (result.kind === 'invalid') throw unauthorized('Refresh token is invalid.', 'invalid_refresh_token')
    if (result.kind === 'reuse') throw unauthorized('Refresh token reuse detected. Session family revoked.', 'session_reuse_detected')
    if (result.kind === 'expired') throw unauthorized('Refresh token has expired.', 'refresh_expired')
    if (result.kind === 'deleted') throw unauthorized('This account has been deleted.', 'account_deleted')
    if (result.kind === 'inactive') throw forbidden('This RiftPilot account is not active.', 'account_disabled')

    const accessToken = await signAccessToken({
      userId: result.user.id,
      sessionId: result.newSession.id,
      secret: this.config.jwtSecret,
      ttlSeconds: this.config.accessTokenTtlSeconds,
    })
    const activeRiot = (
      await this.database.pool.query<{ game_name: string; tag_line: string }>(
        'SELECT game_name, tag_line FROM riot_accounts WHERE user_id = $1 AND is_active = true LIMIT 1',
        [result.user.id],
      )
    ).rows[0]
    return {
      accessToken,
      refreshToken: result.newRefreshToken,
      expiresIn: this.config.accessTokenTtlSeconds,
      session: this.sessionInfo(result.newSession, result.newSession.id),
      user: mapUserProfile(result.user, {
        online: true,
        includePrivate: true,
        activeRiotId: activeRiot ? `${activeRiot.game_name}#${activeRiot.tag_line}` : null,
      }),
    }
  }

  async authenticate(accessToken: string): Promise<AuthenticatedContext> {
    if (!accessToken || accessToken.length > 4096) throw unauthorized('Missing access token.', 'missing_access_token')
    const claims = await verifyAccessToken(accessToken, this.config.jwtSecret)
    const row = (
      await this.db
        .select({ session: sessions, user: users })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.id, claims.sid), eq(sessions.userId, claims.sub), isNull(sessions.revokedAt)))
        .limit(1)
    )[0]
    if (!row || row.session.expiresAt.getTime() <= Date.now() || row.user.deletedAt) {
      throw unauthorized('Session is no longer valid.', 'session_revoked')
    }
    if (row.user.accountStatus !== 'active') {
      await this.revokeSession(row.user.id, row.session.id, 'account_inactive')
      throw forbidden('This RiftPilot account is not active.', 'account_disabled')
    }
    if (row.session.lastUsedAt.getTime() < Date.now() - 60_000) {
      await this.db.update(sessions).set({ lastUsedAt: new Date() }).where(eq(sessions.id, row.session.id))
    }
    return { userId: row.user.id, sessionId: row.session.id, user: row.user, session: row.session }
  }


  async sessionActive(userId: string, sessionId: string): Promise<boolean> {
    const row = (
      await this.db
        .select({ id: sessions.id })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(
          and(
            eq(sessions.id, sessionId),
            eq(sessions.userId, userId),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, new Date()),
            isNull(users.deletedAt),
            eq(users.accountStatus, 'active'),
          ),
        )
        .limit(1)
    )[0]
    return Boolean(row)
  }

  async listSessions(userId: string, currentSessionId: string): Promise<SessionInfo[]> {
    const rows = await this.db
      .select()
      .from(sessions)
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
      .orderBy(sessions.lastUsedAt)
    return rows.map((row) => this.sessionInfo(row, currentSessionId)).reverse()
  }

  async revokeSession(userId: string, sessionId: string, reason = 'user_revoked'): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)))
  }

  async revokeAll(userId: string, exceptSessionId?: string, reason = 'logout_all'): Promise<void> {
    const conditions = [eq(sessions.userId, userId), isNull(sessions.revokedAt)]
    if (exceptSessionId) conditions.push(sql`${sessions.id} <> ${exceptSessionId}`)
    await this.db.update(sessions).set({ revokedAt: new Date(), revokedReason: reason }).where(and(...conditions))
  }

  async logout(userId: string, sessionId: string, allDevices = false): Promise<void> {
    if (allDevices) await this.revokeAll(userId, undefined, 'logout_all')
    else await this.revokeSession(userId, sessionId, 'logout')
  }

  private async enforceSessionLimit(userId: string): Promise<void> {
    const rows = await this.db
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
      .orderBy(sql`${sessions.createdAt} DESC`)
    if (rows.length <= 10) return
    const stale = rows.slice(10)
    for (const row of stale) {
      await this.revokeSession(userId, row.id, 'session_limit')
    }
  }
}

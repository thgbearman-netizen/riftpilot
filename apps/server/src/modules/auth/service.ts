import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import type { AuthResult, RefreshResult, SessionInfo } from '@riftpilot/shared'
import type { AppConfig } from '../../config.ts'
import type { EmailService } from '../../lib/email.ts'
import type { Database, DatabaseHandle } from '../../db/client.ts'
import { desktopAuthCodes, pendingRegistrationHandoffs, pendingRegistrations, registrationInvites, sessions, users } from '../../db/schema.ts'
import { createOpaqueToken, handleCandidate, handleSeed, hashIp, sha256, uuid } from '../../lib/crypto.ts'
import { randomInt, timingSafeEqual } from 'node:crypto'
import { conflict, forbidden, tooManyRequests, unauthorized } from '../../lib/errors.ts'
import type { GoogleIdentity, GoogleIdentityVerifier } from '../../lib/google-auth.ts'
import type { RedisService } from '../../lib/redis.ts'
import { signAccessToken, verifyAccessToken } from '../../lib/tokens.ts'
import { mapUserProfile } from '../users/dto.ts'
import type { UserRow } from '../users/types.ts'

type SessionRow = typeof sessions.$inferSelect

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

  async resolveGoogleOrPending(identity: GoogleIdentity): Promise<{ user: UserRow } | { pending: { id: string; email: string; expiresAt: string } }> {
    const now = new Date()
    let existing = (await this.db
      .select()
      .from(users)
      .where(and(eq(users.googleSub, identity.sub), isNull(users.deletedAt)))
      .limit(1))[0]

    if (existing && existing.email !== identity.email) {
      const emailOwner = (await this.db.select({ id: users.id }).from(users).where(eq(users.email, identity.email)).limit(1))[0]
      if (emailOwner && emailOwner.id !== existing.id) throw conflict('That email is already linked to a different account.', 'email_already_linked')
      const [updated] = await this.db.update(users).set({ email: identity.email, updatedAt: now }).where(eq(users.id, existing.id)).returning()
      existing = updated
    }
    if (existing) {
      const [updated] = await this.db.update(users).set({ lastSeenAt: now, avatarUrl: existing.avatarUrl ?? identity.picture, emailVerified: identity.emailVerified, updatedAt: now }).where(eq(users.id, existing.id)).returning()
      if (!updated) throw conflict('Profile could not be updated during sign-in.')
      return { user: updated }
    }
    if (!identity.emailVerified) throw forbidden('Your Google email must be verified before registering.', 'email_not_verified')
    const emailOwner = (await this.db.select({ id: users.id }).from(users).where(eq(users.email, identity.email)).limit(1))[0]
    if (emailOwner) throw conflict('That email is already linked to a different account.', 'email_already_linked')
    if (!this.config.registrationInviteRequired) {
      const user = await this.createUserFromIdentity(identity)
      return { user }
    }
    await this.database.pool.query('DELETE FROM pending_registrations WHERE google_sub = $1 OR lower(email) = lower($2)', [identity.sub, identity.email])
    const code = String(randomInt(100000, 999999))
    const expiresAt = new Date(Date.now() + 10 * 60_000)
    const inserted = await this.db.insert(pendingRegistrations).values({
      googleSub: identity.sub,
      email: identity.email,
      displayName: identity.name,
      avatarUrl: identity.picture,
      emailVerified: identity.emailVerified,
      codeHash: sha256(code),
      expiresAt,
    }).returning()
    const pending = inserted[0]
    if (!pending) throw conflict('RiftPilot could not start registration.', 'registration_failed')
    const sent = await this.email.sendActivationCode(identity.email, { code, expiresAt: expiresAt.toISOString() })
    if (!sent) {
      await this.db.delete(pendingRegistrations).where(eq(pendingRegistrations.id, pending.id))
      throw conflict('We could not send the activation email. Try again.', 'activation_email_failed')
    }
    return { pending: { id: pending.id, email: pending.email, expiresAt: expiresAt.toISOString() } }
  }

  private async createUserFromIdentity(identity: GoogleIdentity): Promise<UserRow> {
    const now = new Date()
    const handle = await this.findUniqueHandle(handleSeed(identity.email, identity.name))
    const [user] = await this.db.insert(users).values({
      googleSub: identity.sub,
      email: identity.email,
      emailVerified: identity.emailVerified,
      displayName: identity.name,
      handle,
      avatarUrl: identity.picture,
      lastSeenAt: now,
    }).returning()
    if (!user) throw conflict('RiftPilot could not create your account.', 'registration_failed')
    void this.email.sendWelcome(identity.email, identity.name)
    return user
  }

  async createPendingHandoff(pendingId: string, ip: string): Promise<{ code: string; expiresAt: string }> {
    const code = createOpaqueToken(32)
    const expiresAt = new Date(Date.now() + 90_000)
    await this.db.insert(pendingRegistrationHandoffs).values({ pendingId, codeHash: sha256(code), ipHash: hashIp(ip, this.config.jwtSecret), expiresAt })
    return { code, expiresAt: expiresAt.toISOString() }
  }

  async exchangePendingHandoff(code: string): Promise<{ id: string; email: string; expiresAt: string }> {
    const row = (await this.db.select({ handoff: pendingRegistrationHandoffs, pending: pendingRegistrations }).from(pendingRegistrationHandoffs).innerJoin(pendingRegistrations, eq(pendingRegistrations.id, pendingRegistrationHandoffs.pendingId)).where(and(eq(pendingRegistrationHandoffs.codeHash, sha256(code)), isNull(pendingRegistrationHandoffs.consumedAt))).limit(1))[0]
    if (!row || row.handoff.expiresAt.getTime() <= Date.now()) throw unauthorized('This registration handoff expired. Start Google sign-in again.', 'pending_handoff_expired')
    await this.db.update(pendingRegistrationHandoffs).set({ consumedAt: new Date() }).where(eq(pendingRegistrationHandoffs.id, row.handoff.id))
    return { id: row.pending.id, email: row.pending.email, expiresAt: row.pending.expiresAt.toISOString() }
  }

  async verifyPendingRegistration(pendingId: string, code: string, meta: SessionMeta): Promise<AuthResult> {
    const result = await this.database.pool.query<{ id: string; google_sub: string; email: string; display_name: string; avatar_url: string | null; email_verified: boolean; code_hash: string; expires_at: Date; attempts: number }>(
      'SELECT id, google_sub, email, display_name, avatar_url, email_verified, code_hash, expires_at, attempts FROM pending_registrations WHERE id = $1 FOR UPDATE',
      [pendingId],
    )
    const pending = result.rows[0]
    if (!pending) throw unauthorized('Registration session not found.', 'registration_not_found')
    if (pending.expires_at.getTime() <= Date.now()) throw unauthorized('The activation code expired. Resend a new code.', 'activation_expired')
    if (pending.attempts >= 5) throw forbidden('Too many incorrect codes. Resend a new code.', 'activation_attempts')
    const valid = pending.code_hash.length === sha256(code).length && timingSafeEqual(Buffer.from(pending.code_hash), Buffer.from(sha256(code)))
    if (!valid) {
      await this.database.pool.query('UPDATE pending_registrations SET attempts = attempts + 1 WHERE id = $1', [pendingId])
      const left = 4 - pending.attempts
      throw unauthorized(`Invalid code. ${Math.max(0, left)} attempt${left === 1 ? '' : 's'} left.`, 'activation_invalid')
    }
    const identity: GoogleIdentity = { sub: pending.google_sub, email: pending.email, name: pending.display_name, picture: pending.avatar_url, emailVerified: pending.email_verified }
    const user = await this.createUserFromIdentity(identity)
    await this.database.pool.query('DELETE FROM pending_registrations WHERE id = $1', [pendingId])
    return this.authResultForUser(user, meta)
  }

  async resendActivation(pendingId: string): Promise<{ expiresAt: string; emailSent: boolean }> {
    const result = await this.database.pool.query<{ email: string; sends: number; last_sent_at: Date }>('SELECT email, sends, last_sent_at FROM pending_registrations WHERE id = $1', [pendingId])
    const pending = result.rows[0]
    if (!pending) throw unauthorized('Registration session not found.', 'registration_not_found')
    if (Date.now() - pending.last_sent_at.getTime() < 60_000) throw tooManyRequests('Wait before resending the code.', 60)
    if (pending.sends >= 5) throw tooManyRequests('Resend limit reached. Start Google sign-in again.', 3600)
    const code = String(randomInt(100000, 999999))
    const expiresAt = new Date(Date.now() + 10 * 60_000)
    await this.database.pool.query('UPDATE pending_registrations SET code_hash = $1, expires_at = $2, sends = sends + 1, last_sent_at = now(), attempts = 0 WHERE id = $3', [sha256(code), expiresAt, pendingId])
    const emailSent = await this.email.sendActivationCode(pending.email, { code, expiresAt: expiresAt.toISOString() })
    if (!emailSent) throw conflict('We could not resend the activation email. Try again.', 'activation_email_failed')
    return { expiresAt: expiresAt.toISOString(), emailSent }
  }

  async createRegistrationInvite(createdBy: string, email: string): Promise<{ email: string; expiresAt: string; emailSent: boolean; code?: string }> {
    const normalized = email.trim().toLowerCase()
    const existing = await this.db.select({ id: users.id }).from(users).where(eq(users.email, normalized)).limit(1)
    if (existing.length) throw conflict('That email already has a RiftPilot account.', 'email_already_registered')
    const code = createOpaqueToken(12)
    const expiresAt = new Date(Date.now() + 24 * 3_600_000)
    await this.db.insert(registrationInvites).values({ email: normalized, codeHash: sha256(code), createdBy, expiresAt })
    const inviter = await this.db.select({ displayName: users.displayName }).from(users).where(eq(users.id, createdBy)).limit(1)
    const emailSent = await this.email.sendRegistrationInvite(normalized, { code, expiresAt: expiresAt.toISOString(), inviterName: inviter[0]?.displayName ?? 'A RiftPilot member' })
    return { email: normalized, expiresAt: expiresAt.toISOString(), emailSent, ...(!emailSent ? { code } : {}) }
  }

  private async consumeRegistrationInvite(email: string, codeHash: string): Promise<void> {
    const consumed = await this.database.pool.query(
      "UPDATE registration_invites SET used_at = now() WHERE email = $1 AND code_hash = $2 AND used_at IS NULL AND expires_at > now() RETURNING id",
      [email.trim().toLowerCase(), codeHash],
    )
    if (!consumed.rowCount) throw forbidden('This invitation code is invalid, expired, or already used.', 'registration_invite_invalid')
  }

  private async authResultForUser(user: UserRow, meta: SessionMeta): Promise<AuthResult> {
    const created = await this.createSessionForUser(user, meta)
    await this.enforceSessionLimit(user.id)
    const activeRiot = (
      await this.database.pool.query<{ game_name: string; tag_line: string }>(
        'SELECT game_name, tag_line FROM riot_accounts WHERE user_id = $1 AND is_active = true LIMIT 1',
        [user.id],
      )
    ).rows[0]
    return {
      accessToken: created.accessToken,
      refreshToken: created.refreshToken,
      expiresIn: created.expiresIn,
      session: this.sessionInfo(created.session, created.session.id),
      user: mapUserProfile(user, {
        online: true,
        includePrivate: true,
        activeRiotId: activeRiot ? `${activeRiot.game_name}#${activeRiot.tag_line}` : null,
      }),
    }
  }

  async loginWithGoogle(idToken: string, meta: SessionMeta): Promise<AuthResult | { pending: { id: string; email: string; expiresAt: string } }> {
    if (!idToken || idToken.length > 20_000) throw unauthorized('A valid Google identity token is required.')
    await this.redis.consume(`auth:google:${hashIp(meta.ip, this.config.jwtSecret)}`, 20, 600)
    const identity = await this.google.verify(idToken)
    const outcome = await this.resolveGoogleOrPending(identity)
    if ('pending' in outcome) return outcome
    return this.authResultForUser(outcome.user, meta)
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

  async exchangeDesktopOrPending(code: string, meta: SessionMeta): Promise<AuthResult | { pending: { id: string; email: string; expiresAt: string } }> {
    const pending = await this.db.select({ id: pendingRegistrationHandoffs.id }).from(pendingRegistrationHandoffs).where(eq(pendingRegistrationHandoffs.codeHash, sha256(code))).limit(1)
    if (pending.length) return { pending: await this.exchangePendingHandoff(code) }
    return this.exchangeDesktopHandoff(code, meta)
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
      if (!row || row.handoff.consumedAt || row.handoff.expiresAt.getTime() <= now.getTime() || row.user.deletedAt) {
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
    await this.redis.consume(`auth:refresh:${hashIp(meta.ip, this.config.jwtSecret)}`, 120, 600)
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

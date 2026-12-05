import { and, asc, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import type { FriendPresenceEvent, SseEventEnvelope } from '@riftpilot/shared'
import type { DatabaseHandle } from '../db/client.ts'
import { presenceConnections, streamEvents, users } from '../db/schema.ts'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { AppConfig } from '../config.ts'
import type { RedisService } from './redis.ts'
import { randomUUID } from 'node:crypto'

interface PresenceStart {
  connectionId: string
  expiresAt: Date
}

export class RealtimeService {
  private cleanupTimer: NodeJS.Timeout | null = null

  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseHandle,
    private readonly redis: RedisService,
  ) {}

  private get db() {
    return this.database.db
  }

  async publishToUsers(
    userIds: string[],
    type: string,
    payload: Record<string, unknown>,
  ): Promise<SseEventEnvelope[]> {
    const unique = Array.from(new Set(userIds))
    if (!unique.length) return []
    const created: SseEventEnvelope[] = []
    await this.db.transaction(async (tx) => {
      for (const userId of unique) {
        const [row] = await tx
          .insert(streamEvents)
          .values({ audienceUserId: userId, type, payload })
          .returning({ id: streamEvents.id, createdAt: streamEvents.createdAt })
        if (!row) continue
        const envelope: SseEventEnvelope = {
          id: Number(row.id),
          type,
          payload,
          createdAt: row.createdAt.toISOString(),
        }
        created.push(envelope)
      }
    })
    await Promise.all(
      unique.map(async (userId, index) => {
        const envelope = created[index]
        if (!envelope) return
        await this.redis.appendUserEvent(userId, envelope).catch(() => undefined)
        await this.redis.publishUser(userId, envelope)
      }),
    )
    return created
  }

  async publishToUser(userId: string, type: string, payload: Record<string, unknown>): Promise<void> {
    await this.publishToUsers([userId], type, payload)
  }

  async publishEphemeralToUser(userId: string, type: string, payload: Record<string, unknown>): Promise<void> {
    await this.redis.publishUser(userId, {
      type,
      payload,
      createdAt: new Date().toISOString(),
      ephemeral: true,
    })
  }

  async publishEphemeralToUsers(userIds: string[], type: string, payload: Record<string, unknown>): Promise<void> {
    await Promise.all(Array.from(new Set(userIds)).map((userId) => this.publishEphemeralToUser(userId, type, payload)))
  }

  async replay(userId: string, lastEventId: number, limit = 500): Promise<SseEventEnvelope[]> {
    const rows = await this.db
      .select({ id: streamEvents.id, type: streamEvents.type, payload: streamEvents.payload, createdAt: streamEvents.createdAt })
      .from(streamEvents)
      .where(and(eq(streamEvents.audienceUserId, userId), gt(streamEvents.id, lastEventId)))
      .orderBy(asc(streamEvents.id))
      .limit(limit)
    return rows.map((row) => ({
      id: Number(row.id),
      type: row.type,
      payload: row.payload,
      createdAt: row.createdAt.toISOString(),
    }))
  }

  subscribeUser(userId: string, handler: (event: SseEventEnvelope) => void): () => void {
    return this.redis.subscribeUser(userId, (raw) => {
      const event = raw as SseEventEnvelope
      if (typeof event?.type === 'string' && (typeof event.id === 'number' || (event as { ephemeral?: boolean }).ephemeral)) handler(event)
    })
  }

  async friendIds(userId: string): Promise<string[]> {
    const result = await this.database.pool.query<{ friend_id: string }>(
      `SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END AS friend_id
       FROM friendships
       WHERE status = 'accepted' AND (requester_id = $1 OR addressee_id = $1)`,
      [userId],
    )
    return result.rows.map((row) => row.friend_id)
  }

  private async presenceVisibility(userId: string): Promise<{ visibleToFriends: boolean; showPresence: boolean }> {
    const result = await this.database.pool.query<{ show_presence: boolean | null; allow_requests: boolean | null }>(
      `SELECT (privacy->>'showPresence')::boolean AS show_presence,
              (privacy->>'allowFriendRequests')::boolean AS allow_requests
       FROM users WHERE id = $1`,
      [userId],
    )
    const privacy = result.rows[0]
    return {
      visibleToFriends: privacy?.show_presence !== false,
      showPresence: privacy?.show_presence !== false,
    }
  }

  async publishPresence(userId: string, online: boolean): Promise<void> {
    const row = (
      await this.db.select().from(users).where(and(eq(users.id, userId), isNull(users.deletedAt))).limit(1)
    )[0]
    if (!row) return
    const visibility = await this.presenceVisibility(userId)
    const status = online && row.status !== 'offline' && visibility.showPresence ? row.status : 'offline'
    const payload: FriendPresenceEvent & Record<string, unknown> = {
      userId,
      status,
      customStatus: row.customStatus,
      lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
      online,
    }
    const audience = [userId]
    if (visibility.visibleToFriends) audience.push(...(await this.friendIds(userId)))
    await this.publishToUsers(audience, 'presence.updated', payload)
  }

  async startPresence(userId: string, userAgent: string): Promise<PresenceStart> {
    const connectionId = randomUUID()
    const expiresAt = new Date(Date.now() + this.config.sseHeartbeatMs * 3)
    await this.db.insert(presenceConnections).values({
      id: connectionId,
      userId,
      expiresAt,
      userAgent: userAgent.slice(0, 500),
    })
    await this.db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, userId))
    await this.publishPresence(userId, true)
    return { connectionId, expiresAt }
  }

  async heartbeatPresence(connectionId: string): Promise<boolean> {
    const now = new Date()
    const expiresAt = new Date(now.getTime() + this.config.sseHeartbeatMs * 3)
    const result = await this.db
      .update(presenceConnections)
      .set({ lastHeartbeatAt: now, expiresAt })
      .where(eq(presenceConnections.id, connectionId))
      .returning({ id: presenceConnections.id })
    return result.length > 0
  }

  async stopPresence(userId: string, connectionId: string): Promise<void> {
    await this.db
      .delete(presenceConnections)
      .where(and(eq(presenceConnections.id, connectionId), eq(presenceConnections.userId, userId)))
    const remaining = await this.db
      .select({ id: presenceConnections.id })
      .from(presenceConnections)
      .where(and(eq(presenceConnections.userId, userId), gt(presenceConnections.expiresAt, new Date())))
      .limit(1)
    if (!remaining.length) {
      await this.db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, userId))
      await this.publishPresence(userId, false)
    }
  }

  async onlineUserIds(userIds: string[]): Promise<Set<string>> {
    if (!userIds.length) return new Set()
    const rows = await this.db
      .selectDistinct({ userId: presenceConnections.userId })
      .from(presenceConnections)
      .where(and(inArray(presenceConnections.userId, userIds), gt(presenceConnections.expiresAt, new Date())))
    return new Set(rows.map((row) => row.userId))
  }

  async cleanupExpiredPresence(): Promise<void> {
    await this.db.delete(presenceConnections).where(sql`${presenceConnections.expiresAt} <= now()`)
  }

  startCleanupJob(): void {
    if (this.cleanupTimer) return
    void this.cleanupExpiredPresence().catch(() => undefined)
    void this.cleanupExpiredMessages().catch(() => undefined)
    void this.cleanupOldMessages().catch(() => undefined)
    void this.cleanupPendingRegistrations().catch(() => undefined)
    void this.cleanupDeletedMessages().catch(() => undefined)
    void this.cleanupStreamEvents().catch(() => undefined)
    this.cleanupTimer = setInterval(() => {
      void this.cleanupExpiredPresence().catch(() => undefined)
      void this.cleanupExpiredMessages().catch(() => undefined)
      void this.cleanupOldMessages().catch(() => undefined)
      void this.cleanupPendingRegistrations().catch(() => undefined)
      void this.cleanupDeletedMessages().catch(() => undefined)
      void this.cleanupStreamEvents().catch(() => undefined)
    }, 60 * 60 * 1000)
    this.cleanupTimer.unref?.()
  }

  async cleanupPendingRegistrations(): Promise<void> {
    await this.database.pool.query("DELETE FROM pending_registration_handoffs WHERE expires_at < now() - interval '1 hour'")
    await this.database.pool.query("DELETE FROM pending_registrations WHERE expires_at < now() - interval '1 day'")
  }

  async cleanupAttachmentFiles(attachments: unknown): Promise<void> {
    const names = Array.isArray(attachments) ? attachments.map((item) => typeof item === 'object' && item && 'name' in item ? String((item as { name?: unknown }).name ?? '') : '').filter((name) => /^[a-zA-Z0-9._-]+\.webp$/.test(name)) : []
    for (const name of new Set(names)) {
      const referenced = await this.database.pool.query('SELECT 1 FROM messages m, jsonb_array_elements(m.attachments) a WHERE a->>\'name\' = $1 LIMIT 1', [name])
      if (referenced.rowCount) continue
      try { await fs.unlink(path.join(this.config.uploadsDir, '..', 'private-uploads', 'messages', path.basename(name))) } catch { /* file may already be gone */ }
    }
  }

  async cleanupExpiredMessages(): Promise<void> {
    const removed = await this.database.pool.query<{ attachments: unknown }>('DELETE FROM messages WHERE expires_at IS NOT NULL AND expires_at <= now() RETURNING attachments')
    for (const row of removed.rows) await this.cleanupAttachmentFiles(row.attachments)
  }

  async cleanupOldMessages(): Promise<void> {
    const removed = await this.database.pool.query<{ attachments: unknown }>("DELETE FROM messages WHERE created_at < now() - interval '30 days' RETURNING attachments")
    for (const row of removed.rows) await this.cleanupAttachmentFiles(row.attachments)
  }

  async cleanupDeletedMessages(): Promise<void> {
    await this.database.pool.query("DELETE FROM messages WHERE deleted_at IS NOT NULL AND deleted_at < now() - interval '30 days'")
  }

  async cleanupStreamEvents(): Promise<void> {
    const cutoff = new Date(Date.now() - this.config.sseEventRetentionDays * 86_400_000)
    await this.db.delete(streamEvents).where(sql`${streamEvents.createdAt} < ${cutoff}`)
  }

  dispose(): void {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer)
    this.cleanupTimer = null
  }
}

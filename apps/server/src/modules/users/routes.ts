import type { FastifyInstance } from 'fastify'
import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { BackendBootstrap, UserProfile } from '@riftpilot/shared'
import type { AuthService } from '../auth/service.ts'
import type { FriendsService } from '../friends/service.ts'
import type { ConversationService } from '../conversations/service.ts'
import type { RiotService } from '../riot/service.ts'
import type { RealtimeService } from '../../lib/realtime.ts'
import { makeAuthGuard, requireAuth } from '../../plugins/auth.ts'
import { users } from '../../db/schema.ts'
import { normalizeRaster, sniffRaster } from '../../lib/images.ts'
import { mapUserProfile, DEFAULT_PREFERENCES, DEFAULT_PRIVACY } from './dto.ts'
import { badRequest } from '../../lib/errors.ts'
import type { DatabaseHandle } from '../../db/client.ts'
import type { AppConfig } from '../../config.ts'
import type { EmailService } from '../../lib/email.ts'

const roleSchema = z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
const statusSchema = z.enum(['online', 'idle', 'dnd', 'offline'])

const updateSchema = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  bio: z.string().max(280).optional(),
  status: statusSchema.optional(),
  customStatus: z.string().max(80).optional(),
  preferredRoles: z.array(roleSchema).max(5).optional(),
  favoriteChampions: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  privacy: z
    .object({
      publicProfile: z.boolean().optional(),
      showPresence: z.boolean().optional(),
      showRiotRank: z.boolean().optional(),
      allowFriendRequests: z.boolean().optional(),
    })
    .optional(),
  preferences: z
    .object({
      density: z.enum(['comfortable', 'compact']).optional(),
      reduceMotion: z.boolean().optional(),
      showRiotActivity: z.boolean().optional(),
      shareMatchHistory: z.boolean().optional(),
      desktopNotifications: z.boolean().optional(),
      notificationSound: z.boolean().optional(),
      mentionsOnly: z.boolean().optional(),
      theme: z.enum(['rift-arcade', 'rift-dark']).optional(),
    })
    .optional(),
})

const avatarSchema = z.object({
  data: z.string().min(100).max(6_000_000),
  contentType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
})

const presenceSchema = z.object({
  status: statusSchema,
  customStatus: z.string().max(80).optional(),
})

async function online(userId: string, database: DatabaseHandle): Promise<boolean> {
  const result = await database.pool.query(
    'SELECT 1 FROM presence_connections WHERE user_id = $1 AND expires_at > now() LIMIT 1',
    [userId],
  )
  return Boolean(result.rowCount)
}

async function activeRiotId(userId: string, riot: RiotService): Promise<string | null> {
  const { accounts } = await riot.listAccounts(userId)
  const active = accounts.find((account) => account.isActive)
  return active ? `${active.gameName}#${active.tagLine}` : null
}

export function registerUserRoutes(
  app: FastifyInstance,
  auth: AuthService,
  friends: FriendsService,
  conversations: ConversationService,
  riot: RiotService,
  realtime: RealtimeService,
  email: EmailService,
  database: DatabaseHandle,
  config: AppConfig,
): void {
  const guard = makeAuthGuard(auth)

  app.get('/v1/bootstrap', { preHandler: guard }, async (request): Promise<BackendBootstrap> => {
    const context = requireAuth(request)
    const sessions = await auth.listSessions(context.userId, context.sessionId)
    const accountList = await riot.listAccounts(context.userId)
    const friendList = await friends.list(context.userId)
    const riotId = await activeRiotId(context.userId, riot)
    return {
      user: mapUserProfile(context.user, {
        online: true,
        activeRiotId: riotId,
        includePrivate: true,
      }),
      sessions,
      riotAccounts: accountList.accounts,
      activeRiotAccountId: accountList.activeAccountId,
      unreadMessages: await conversations.unreadCount(context.userId),
      onlineFriends: friendList.friends.filter((friend) => friend.status !== 'offline').length,
    }
  })

  app.get('/v1/me', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    return mapUserProfile(context.user, {
      online: true,
      activeRiotId: await activeRiotId(context.userId, riot),
      includePrivate: true,
    })
  })

  app.patch('/v1/me', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const body = updateSchema.parse(request.body)
    const current = mapUserProfile(context.user, { includePrivate: true })
    const [updated] = await database.db
      .update(users)
      .set({
        ...(body.displayName !== undefined ? { displayName: body.displayName } : {}),
        ...(body.bio !== undefined ? { bio: body.bio } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.customStatus !== undefined ? { customStatus: body.customStatus } : {}),
        ...(body.preferredRoles !== undefined ? { preferredRoles: body.preferredRoles } : {}),
        ...(body.favoriteChampions !== undefined ? { favoriteChampions: body.favoriteChampions } : {}),
        ...(body.privacy !== undefined ? { privacy: { ...DEFAULT_PRIVACY, ...current.privacy, ...body.privacy } } : {}),
        ...(body.preferences !== undefined
          ? { preferences: { ...DEFAULT_PREFERENCES, ...current.preferences, ...body.preferences } }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, context.userId))
      .returning()
    if (!updated) throw badRequest('Profile update failed.')
    if (body.status !== undefined || body.customStatus !== undefined) {
      await realtime.publishPresence(context.userId, await online(context.userId, database))
    }
    return mapUserProfile(updated, {
      online: true,
      activeRiotId: await activeRiotId(context.userId, riot),
      includePrivate: true,
    })
  })

  app.patch('/v1/me/presence', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const body = presenceSchema.parse(request.body)
    await database.db
      .update(users)
      .set({ status: body.status, ...(body.customStatus !== undefined ? { customStatus: body.customStatus } : {}), lastSeenAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, context.userId))
    await realtime.publishPresence(context.userId, true)
    return { status: body.status }
  })

  app.put('/v1/me/avatar', { preHandler: guard }, async (request) => {
    const context = requireAuth(request)
    const body = avatarSchema.parse(request.body)
    const raw = body.data.includes(',') ? body.data.slice(body.data.indexOf(',') + 1) : body.data
    let buffer: Buffer
    try {
      buffer = Buffer.from(raw, 'base64')
    } catch {
      throw badRequest('The uploaded image is not valid base64.')
    }
    if (!buffer.length || buffer.length > 2_000_000) throw badRequest('Avatar images must be between 1 byte and 2 MB.')
    const detected = sniffRaster(buffer)
    if (!detected || detected !== body.contentType) throw badRequest('Only PNG, JPEG, or WebP images are accepted.')
    const normalized = await normalizeRaster(buffer, { size: 512 })
    const directory = path.join(config.uploadsDir, 'avatars')
    await fs.mkdir(directory, { recursive: true })
    const filename = `${context.userId}-${randomUUID()}.webp`
    await fs.writeFile(path.join(directory, filename), normalized.buffer, { mode: 0o644 })
    const publicUrl = `${config.publicUrl.replace(/\/$/, '')}/uploads/avatars/${filename}`
    const oldUrl = context.user.avatarUrl
    const [updated] = await database.db
      .update(users)
      .set({ avatarUrl: publicUrl, updatedAt: new Date() })
      .where(eq(users.id, context.userId))
      .returning()
    if (!updated) throw badRequest('Avatar upload failed.')
    if (oldUrl && oldUrl.includes('/uploads/avatars/')) {
      try {
        const oldName = path.basename(new URL(oldUrl).pathname)
        await fs.unlink(path.join(directory, oldName))
      } catch {
        // Old file may already be gone.
      }
    }
    return mapUserProfile(updated, {
      online: true,
      activeRiotId: await activeRiotId(context.userId, riot),
      includePrivate: true,
    })
  })

  app.delete('/v1/me', { preHandler: guard }, async (request, reply) => {
    const context = requireAuth(request)
    const receiptEmail = context.user.emailVerified ? context.user.email : null
    const receiptName = context.user.displayName
    const client = await database.pool.connect()
    try {
      await client.query('BEGIN')
      const friendRows = await client.query<{ friend_id: string }>(
        `SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END AS friend_id
         FROM friendships WHERE (requester_id = $1 OR addressee_id = $1) AND status = 'accepted'`,
        [context.userId],
      )
      await client.query('UPDATE communities SET owner_id = NULL WHERE owner_id = $1', [context.userId])
      await client.query('DELETE FROM user_blocks WHERE blocker_id = $1 OR blocked_id = $1', [context.userId])
      await client.query('DELETE FROM friendships WHERE requester_id = $1 OR addressee_id = $1', [context.userId])
      await client.query('DELETE FROM community_members WHERE user_id = $1', [context.userId])
      await client.query('DELETE FROM conversation_members WHERE user_id = $1', [context.userId])
      await client.query('DELETE FROM presence_connections WHERE user_id = $1', [context.userId])
      await client.query('DELETE FROM riot_accounts WHERE user_id = $1', [context.userId])
      await client.query('DELETE FROM sessions WHERE user_id = $1', [context.userId])
      await client.query(
        `UPDATE users SET email = NULL, google_sub = $2, display_name = 'Deleted User',
          handle = $3, avatar_url = NULL, bio = '', status = 'offline', custom_status = '',
          favorite_champions = '[]'::jsonb, preferred_roles = '[]'::jsonb, account_status = 'disabled', deleted_at = now(), updated_at = now()
         WHERE id = $1`,
        [context.userId, `deleted:${context.userId}`, `deleted_${context.userId.slice(0, 8)}`],
      )
      await client.query('COMMIT')
      for (const friend of friendRows.rows) {
        await realtime.publishToUser(friend.friend_id, 'friend.removed', { userId: context.userId })
      }
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
    if (receiptEmail) void email.sendAccountDeleted(receiptEmail, receiptName)
    return reply.status(204).send()
  })

  app.get('/v1/users/:userId', { preHandler: guard }, async (request) => {
    const params = z.object({ userId: z.string().uuid() }).parse(request.params)
    const result = await database.pool.query<{
      id: string
      display_name: string
      handle: string
      avatar_url: string | null
      banner_url: string | null
      bio: string
      status: string
      custom_status: string
      preferred_roles: string[]
      favorite_champions: string[]
      privacy: Record<string, boolean>
      preferences: Record<string, unknown>
      created_at: Date
      online: boolean
    }>(
      `SELECT u.id, u.display_name, u.handle, u.avatar_url, u.banner_url, u.bio, u.status, u.custom_status,
        u.preferred_roles, u.favorite_champions, u.privacy, u.preferences, u.created_at,
        EXISTS (SELECT 1 FROM presence_connections pc WHERE pc.user_id = u.id AND pc.expires_at > now()) AS online
       FROM users u WHERE u.id = $1 AND u.deleted_at IS NULL`,
      [params.userId],
    )
    const row = result.rows[0]
    if (!row) throw badRequest('User not found.')
    if (row.privacy?.publicProfile === false) {
      return { id: row.id, private: true }
    }
    return {
      id: row.id,
      displayName: row.display_name,
      handle: row.handle,
      avatarUrl: row.avatar_url,
      bio: row.bio,
      status: row.online && row.privacy?.showPresence !== false ? row.status : 'offline',
      customStatus: row.preferences?.showRiotActivity === false ? '' : row.custom_status,
      preferredRoles: row.preferred_roles,
      favoriteChampions: row.favorite_champions,
      createdAt: row.created_at.toISOString(),
    }
  })
}

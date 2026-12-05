import { and, eq, ilike, isNull, or, sql } from 'drizzle-orm'
import type { Friend, FriendListResponse, FriendRequest, UserSearchResult } from '@riftpilot/shared'
import type { DatabaseHandle } from '../../db/client.ts'
import { friendships, users } from '../../db/schema.ts'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.ts'
import type { RealtimeService } from '../../lib/realtime.ts'
import { mapFriend } from '../users/dto.ts'
import type { ConversationService } from '../conversations/service.ts'

interface FriendRow {
  id: string
  display_name: string
  handle: string
  avatar_url: string | null
  status: string
  custom_status: string
  show_activity: boolean | null
  favorite_champions: string[] | null
  online: boolean
  rank_tier: string | null
  rank_division: string | null
}

export class FriendsService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly realtime: RealtimeService,
    private readonly conversations: ConversationService,
  ) {}

  private get db() {
    return this.database.db
  }

  async search(userId: string, query: string): Promise<UserSearchResult[]> {
    const q = query.trim()
    if (q.length < 2) return []
    const pattern = `%${q.replaceAll('%', '\\%').replaceAll('_', '\\_')}%`
    const result = await this.database.pool.query<UserSearchResult & { online: boolean }>(
      `SELECT u.id, u.display_name AS "displayName", u.handle, u.avatar_url AS "avatarUrl",
        CASE
          WHEN u.id = $1 THEN 'self'
          WHEN EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $1)) THEN 'blocked'
          WHEN EXISTS (
            SELECT 1 FROM friendships f WHERE f.status = 'accepted'
            AND ((f.requester_id = $1 AND f.addressee_id = u.id) OR (f.requester_id = u.id AND f.addressee_id = $1))
          ) THEN 'friend'
          WHEN EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'pending' AND f.requester_id = $1 AND f.addressee_id = u.id) THEN 'outgoing'
          WHEN EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'pending' AND f.requester_id = u.id AND f.addressee_id = $1) THEN 'incoming'
          ELSE 'none'
        END AS relationship,
        CASE
          WHEN (u.privacy->>'showPresence') = 'false' THEN false
          ELSE EXISTS (SELECT 1 FROM presence_connections pc WHERE pc.user_id = u.id AND pc.expires_at > now())
        END AS online
       FROM users u
       WHERE u.deleted_at IS NULL
         AND (u.handle ILIKE $2 ESCAPE '\\' OR u.display_name ILIKE $2 ESCAPE '\\')
         AND (u.privacy->>'publicProfile') IS DISTINCT FROM 'false'
       ORDER BY (u.id = $1) DESC, u.display_name ASC
       LIMIT 12`,
      [userId, pattern],
    )
    return result.rows.map((row) => ({
      id: row.id,
      displayName: row.displayName,
      handle: row.handle,
      avatarUrl: row.avatarUrl,
      status: row.online ? 'online' : 'offline',
      relationship: row.relationship,
    }))
  }

  async list(userId: string): Promise<FriendListResponse> {
    const friendsResult = await this.database.pool.query<FriendRow>(
      `SELECT u.id, u.display_name, u.handle, u.avatar_url, u.status, u.custom_status,
        COALESCE((u.preferences->>'showRiotActivity')::boolean, true) AS show_activity, u.favorite_champions,
        CASE
          WHEN (u.privacy->>'showPresence') = 'false' THEN false
          ELSE EXISTS (SELECT 1 FROM presence_connections pc WHERE pc.user_id = u.id AND pc.expires_at > now())
        END AS online,
        ra.rank_tier, ra.rank_division
       FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
       LEFT JOIN riot_accounts ra ON ra.user_id = u.id AND ra.is_active = true
       WHERE f.status = 'accepted' AND (f.requester_id = $1 OR f.addressee_id = $1) AND u.deleted_at IS NULL
       ORDER BY online DESC, u.display_name ASC`,
      [userId],
    )
    const friends: Friend[] = friendsResult.rows.map((row) => {
      const palette = mapFriend(
        {
          id: row.id,
          displayName: row.display_name,
          handle: row.handle,
          avatarUrl: row.avatar_url,
          status: row.status as never,
          customStatus: row.show_activity === false ? '' : row.custom_status,
          favoriteChampions: row.favorite_champions ?? [],
          preferences: {},
          privacy: {},
          email: null,
          emailVerified: false,
          googleSub: '',
          bannerUrl: null,
          bio: '',
          preferredRoles: [],
          lastSeenAt: null,
          lastLoginAt: null,
          accountStatus: 'active',
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        },
        {
          online: row.online,
          rank: row.rank_tier ? `${row.rank_tier}${row.rank_division ? ` ${row.rank_division}` : ''}` : 'Unranked',
          champion: Array.isArray(row.favorite_champions) ? row.favorite_champions[0] ?? null : null,
          showActivity: row.show_activity !== false,
        },
      )
      return palette
    })

    const requests = await this.database.pool.query<{
      id: string
      from_user_id: string
      display_name: string
      handle: string
      avatar_url: string | null
      created_at: Date
      mutual_friends: number
    }>(
      `SELECT f.id, u.id AS from_user_id, u.display_name, u.handle, u.avatar_url, f.created_at,
        (
          SELECT count(*)::int
          FROM friendships mine
          JOIN friendships theirs ON (
            (theirs.requester_id = u.id OR theirs.addressee_id = u.id) AND theirs.status = 'accepted'
            AND mine.status = 'accepted' AND (mine.requester_id = $1 OR mine.addressee_id = $1)
            AND CASE WHEN mine.requester_id = $1 THEN mine.addressee_id ELSE mine.requester_id END =
                CASE WHEN theirs.requester_id = u.id THEN theirs.addressee_id ELSE theirs.requester_id END
          )
          WHERE mine.status = 'accepted' AND (mine.requester_id = $1 OR mine.addressee_id = $1)
        ) AS mutual_friends
       FROM friendships f
       JOIN users u ON u.id = f.requester_id
       WHERE f.addressee_id = $1 AND f.status = 'pending' AND u.deleted_at IS NULL
       ORDER BY f.created_at DESC
       LIMIT 50`,
      [userId],
    )
    const incoming: FriendRequest[] = requests.rows.map((row) => ({
      id: row.id,
      displayName: row.display_name,
      gameName: row.display_name,
      tagLine: row.handle,
      avatar: mapFriendPalette(row.from_user_id),
      avatarUrl: row.avatar_url,
      mutualFriends: row.mutual_friends,
      createdAt: row.created_at.toISOString(),
    }))

    const outgoingRows = await this.database.pool.query<{
      id: string
      addressee_id: string
      display_name: string
      handle: string
      avatar_url: string | null
      created_at: Date
    }>(
      `SELECT f.id, u.id AS addressee_id, u.display_name, u.handle, u.avatar_url, f.created_at
       FROM friendships f JOIN users u ON u.id = f.addressee_id
       WHERE f.requester_id = $1 AND f.status = 'pending' AND u.deleted_at IS NULL
       ORDER BY f.created_at DESC LIMIT 50`,
      [userId],
    )
    const outgoing: FriendRequest[] = outgoingRows.rows.map((row) => ({
      id: row.id,
      displayName: row.display_name,
      gameName: row.display_name,
      tagLine: row.handle,
      avatar: mapFriendPalette(row.addressee_id),
      avatarUrl: row.avatar_url,
      mutualFriends: 0,
      createdAt: row.created_at.toISOString(),
    }))

    return { friends, incoming, outgoing }
  }

  async sendRequest(userId: string, input: { userId?: string; handle?: string }): Promise<{ request?: FriendRequest; friend?: Friend; conversationId?: string; accepted: boolean }> {
    const targetResult = await this.database.pool.query<{
      id: string
      display_name: string
      handle: string
      avatar_url: string | null
      privacy: Record<string, unknown>
      deleted_at: Date | null
    }>(
      input.userId
        ? 'SELECT id, display_name, handle, avatar_url, privacy, deleted_at FROM users WHERE id = $1 LIMIT 1'
        : 'SELECT id, display_name, handle, avatar_url, privacy, deleted_at FROM users WHERE handle = lower($1) LIMIT 1',
      [input.userId ?? input.handle?.replace(/^@/, '') ?? ''],
    )
    const target = targetResult.rows[0]
    if (!target || target.deleted_at) throw notFound('User not found.')
    if (target.id === userId) throw badRequest('You cannot add yourself.')
    if (target.privacy?.allowFriendRequests === false) throw forbidden('This user is not accepting friend requests.', 'requests_disabled')
    const blocked = await this.database.pool.query(
      `SELECT 1 FROM user_blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)`,
      [userId, target.id],
    )
    if (blocked.rowCount) throw forbidden('A block prevents this request.', 'user_blocked')

    const existing = await this.database.pool.query<{ id: string; requester_id: string; addressee_id: string; status: string; created_at: Date }>(
      `SELECT id, requester_id, addressee_id, status, created_at FROM friendships
       WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1) LIMIT 1`,
      [userId, target.id],
    )
    if (existing.rows[0]) {
      const relationship = existing.rows[0]
      if (relationship.status === 'accepted') throw conflict('You are already friends.', 'already_friends')
      if (relationship.requester_id === userId) throw conflict('A friend request is already pending.', 'request_pending')
      await this.db
        .update(friendships)
        .set({ status: 'accepted', updatedAt: new Date() })
        .where(eq(friendships.id, relationship.id))
      const conversationId = await this.conversations.createDirectConversation(userId, target.id)
      const friend = await this.getFriend(userId, target.id)
      await this.realtime.publishToUsers([userId, target.id], 'friend.request.accepted', { conversationId })
      return { friend, conversationId, accepted: true }
    }

    const inserted = await this.db
      .insert(friendships)
      .values({ requesterId: userId, addresseeId: target.id, status: 'pending' })
      .returning()
    const friendship = inserted[0]!
    const request: FriendRequest = {
      id: friendship.id,
      displayName: target.display_name,
      gameName: target.display_name,
      tagLine: target.handle,
      avatar: mapFriendPalette(target.id),
      avatarUrl: target.avatar_url,
      mutualFriends: 0,
      createdAt: friendship.createdAt.toISOString(),
    }
    const me = await this.database.pool.query<{ display_name: string; handle: string; avatar_url: string | null }>(
      'SELECT display_name, handle, avatar_url FROM users WHERE id = $1',
      [userId],
    )
    const meRow = me.rows[0]!
    await this.realtime.publishToUser(target.id, 'friend.request.created', {
      request: {
        id: friendship.id,
        displayName: meRow.display_name,
        gameName: meRow.display_name,
        tagLine: meRow.handle,
        avatar: mapFriendPalette(userId),
        avatarUrl: meRow.avatar_url,
        mutualFriends: 0,
        createdAt: friendship.createdAt.toISOString(),
      },
    })
    return { request, accepted: false }
  }

  async accept(userId: string, requestId: string): Promise<{ friend: Friend; conversationId: string }> {
    const result = await this.database.pool.query<{ id: string; requester_id: string; addressee_id: string; status: string }>(
      'SELECT id, requester_id, addressee_id, status FROM friendships WHERE id = $1',
      [requestId],
    )
    const row = result.rows[0]
    if (!row) throw notFound('Friend request not found.')
    if (row.addressee_id !== userId) throw forbidden('Only the recipient can accept this request.')
    if (row.status !== 'pending') throw conflict('This request is no longer pending.', 'request_not_pending')
    const blocked = await this.database.pool.query(
      `SELECT 1 FROM user_blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)`,
      [userId, row.requester_id],
    )
    if (blocked.rowCount) throw forbidden('A block prevents this request.', 'user_blocked')
    await this.db.update(friendships).set({ status: 'accepted', updatedAt: new Date() }).where(eq(friendships.id, requestId))
    const conversationId = await this.conversations.createDirectConversation(userId, row.requester_id)
    const friend = await this.getFriend(userId, row.requester_id)
    await this.realtime.publishToUsers([userId, row.requester_id], 'friend.request.accepted', { conversationId })
    return { friend, conversationId }
  }

  async decline(userId: string, requestId: string): Promise<void> {
    const result = await this.database.pool.query<{ requester_id: string; addressee_id: string; status: string }>(
      'SELECT requester_id, addressee_id, status FROM friendships WHERE id = $1',
      [requestId],
    )
    const row = result.rows[0]
    if (!row) throw notFound('Friend request not found.')
    if (row.addressee_id !== userId) throw forbidden('Only the recipient can decline this request.')
    await this.db.delete(friendships).where(and(eq(friendships.id, requestId), eq(friendships.status, 'pending')))
    await this.realtime.publishToUser(row.requester_id, 'friend.request.declined', { requestId })
  }

  async cancel(userId: string, requestId: string): Promise<void> {
    const result = await this.database.pool.query<{ requester_id: string; addressee_id: string; status: string }>(
      'SELECT requester_id, addressee_id, status FROM friendships WHERE id = $1',
      [requestId],
    )
    const row = result.rows[0]
    if (!row) throw notFound('Friend request not found.')
    if (row.requester_id !== userId) throw forbidden('Only the sender can cancel this request.')
    await this.db.delete(friendships).where(and(eq(friendships.id, requestId), eq(friendships.status, 'pending')))
    await this.realtime.publishToUser(row.addressee_id, 'friend.request.cancelled', { requestId })
  }

  async remove(userId: string, friendId: string): Promise<void> {
    const result = await this.database.pool.query<{ id: string }>(
      `SELECT id FROM friendships WHERE status = 'accepted'
       AND ((requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)) LIMIT 1`,
      [userId, friendId],
    )
    if (!result.rows[0]) throw notFound('Friend not found.')
    await this.db.delete(friendships).where(eq(friendships.id, result.rows[0].id))
    await this.realtime.publishToUsers([userId, friendId], 'friend.removed', { userId, friendId })
  }

  async block(userId: string, targetId: string): Promise<void> {
    if (userId === targetId) throw badRequest('You cannot block yourself.')
    await this.database.pool.query(
      `INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [userId, targetId],
    )
    await this.database.pool.query(
      `DELETE FROM friendships WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)`,
      [userId, targetId],
    )
    await this.realtime.publishToUser(targetId, 'friend.blocked', { byUserId: userId })
    await this.realtime.publishToUser(userId, 'friend.blocked', { targetId })
  }

  async unblock(userId: string, targetId: string): Promise<void> {
    await this.database.pool.query('DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2', [userId, targetId])
  }

  private async getFriend(userId: string, friendId: string): Promise<Friend> {
    const result = await this.database.pool.query<FriendRow>(
      `SELECT u.id, u.display_name, u.handle, u.avatar_url, u.status, u.custom_status,
        COALESCE((u.preferences->>'showRiotActivity')::boolean, true) AS show_activity, u.favorite_champions,
        CASE WHEN (u.privacy->>'showPresence') = 'false' THEN false ELSE EXISTS (SELECT 1 FROM presence_connections pc WHERE pc.user_id = u.id AND pc.expires_at > now()) END AS online,
        ra.rank_tier, ra.rank_division
       FROM users u LEFT JOIN riot_accounts ra ON ra.user_id = u.id AND ra.is_active = true
       WHERE u.id = $1 AND u.deleted_at IS NULL`,
      [friendId],
    )
    const row = result.rows[0]
    if (!row) throw notFound('Friend not found.')
    return mapFriend(
      {
        id: row.id, displayName: row.display_name, handle: row.handle, avatarUrl: row.avatar_url,
        status: row.status as never, customStatus: row.show_activity === false ? '' : row.custom_status, favoriteChampions: row.favorite_champions ?? [],
        preferences: {}, privacy: {}, email: null, emailVerified: false, googleSub: '', bannerUrl: null, bio: '',
        preferredRoles: [], lastSeenAt: null, lastLoginAt: null, accountStatus: 'active', createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
      },
      { online: row.online, rank: row.rank_tier ? `${row.rank_tier}${row.rank_division ? ` ${row.rank_division}` : ''}` : 'Unranked', champion: Array.isArray(row.favorite_champions) ? row.favorite_champions[0] ?? null : null, showActivity: row.show_activity !== false },
    )
  }
}

function mapFriendPalette(id: string): string {
  let hash = 0
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) >>> 0
  return ['violet', 'teal', 'rose', 'gold', 'blue', 'orange', 'green', 'pink'][hash % 8]!
}

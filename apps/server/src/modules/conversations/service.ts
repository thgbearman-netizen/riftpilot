import { randomUUID } from 'node:crypto'
import { nextSnowflake } from '../../lib/snowflake.ts'
import type {
  ChatConversation,
  ConversationListItem,
  Message,
  MessageAttachment,
  MessagePage,
  MessageReaction,
} from '@riftpilot/shared'
import type { DatabaseHandle } from '../../db/client.ts'
import { eq, sql } from 'drizzle-orm'
import { conversationMembers, conversations } from '../../db/schema.ts'
import { paletteForId } from '../../lib/crypto.ts'
import { badRequest, forbidden, notFound } from '../../lib/errors.ts'
import type { PermissionService } from '../../lib/permission-service.ts'
import type { RealtimeService } from '../../lib/realtime.ts'
import { effectiveStatus } from '../users/dto.ts'

interface ConversationListRow {
  id: string
  kind: 'direct' | 'channel'
  community_id: string | null
  channel_id: string | null
  title: string
  subtitle: string
  avatar: string
  avatar_url: string | null
  icon_url: string | null
  status: string
  last_message: string
  last_message_at: Date
  unread: number
  participant_id: string
  member_count: number | null
  last_read_at: Date | null
}

interface MessageWithSender {
  id: string
  snowflake: bigint | null
  conversation_id: string
  sender_id: string | null
  body: string
  kind: string
  created_at: Date
  edited_at: Date | null
  deleted_at: Date | null
  display_name: string | null
  sender_name: string | null
  avatar_url: string | null
  attachments: MessageAttachment[] | null
  reply_to_id: string | null
  pinned_at: Date | null
  expires_at: Date | null
  sticker_id: string | null
  reply_sender_name: string | null
  reply_body: string | null
  reply_deleted: Date | null
}

interface ReactionRow {
  message_id: string
  emoji: string
  count: number
  reacted: boolean
}

export interface SendMessageInput {
  body: string
  clientNonce?: string | undefined
  attachments?: MessageAttachment[] | undefined
  replyToId?: string | undefined
  expiresInSeconds?: number | undefined
  stickerId?: string | undefined
}

export class ConversationService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly realtime: RealtimeService,
    private readonly permissions: PermissionService,
  ) {}

  private get db() {
    return this.database.db
  }

  async assertMember(conversationId: string, userId: string): Promise<{ kind: string; communityId: string | null; channelId: string | null }> {
    const result = await this.database.pool.query<{
      kind: string
      community_id: string | null
      channel_id: string | null
    }>(
      `SELECT c.kind, c.community_id, c.channel_id
       FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = $2
       WHERE c.id = $1`,
      [conversationId, userId],
    )
    const row = result.rows[0]
    if (!row) throw notFound('Conversation not found.')
    if (row.kind === 'channel' && row.community_id) {
      const member = await this.database.pool.query<{ role: string | null }>(
        'SELECT role FROM community_members WHERE community_id = $1 AND user_id = $2',
        [row.community_id, userId],
      )
      if (!member.rowCount) throw forbidden('You are not a member of this community.')
      if (row.channel_id && !(await this.permissions.canViewChannel(userId, row.channel_id))) {
        throw forbidden('This channel is private.', 'private_channel')
      }
    }
    return { kind: row.kind, communityId: row.community_id, channelId: row.channel_id }
  }

  async listForUser(userId: string, kind?: 'direct' | 'channel'): Promise<ConversationListItem[]> {
    const result = await this.database.pool.query<ConversationListRow>(
      `WITH lm AS (
        SELECT DISTINCT ON (conversation_id) conversation_id, body, created_at
        FROM messages
        WHERE deleted_at IS NULL AND (expires_at IS NULL OR expires_at > now())
        ORDER BY conversation_id, created_at DESC
      )
      SELECT
        c.id,
        c.kind,
        c.community_id,
        c.channel_id,
        CASE WHEN c.kind = 'direct' THEN COALESCE(other.display_name, 'Deleted User') ELSE '#' || COALESCE(ch.name, 'channel') END AS title,
        CASE WHEN c.kind = 'direct' THEN COALESCE('@' || other.handle, 'Local conversation') ELSE COALESCE(comm.name, 'Community') END AS subtitle,
        CASE WHEN c.kind = 'direct' THEN 'violet' ELSE 'hash' END AS avatar,
        CASE WHEN c.kind = 'direct' THEN other.avatar_url ELSE ch.icon_url END AS avatar_url,
        ch.icon_url,
        CASE WHEN c.kind = 'direct' THEN
          CASE
            WHEN COALESCE(other.active, false) IS false THEN 'offline'
            WHEN other.status = 'offline' THEN 'offline'
            ELSE other.status
          END
          ELSE 'online'
        END AS status,
        COALESCE(NULLIF(lm.body, ''), CASE WHEN lm.conversation_id IS NULL THEN '' ELSE 'Attachment' END) AS last_message,
        COALESCE(lm.created_at, c.created_at) AS last_message_at,
        (
          SELECT count(*)::int FROM messages m
          WHERE m.conversation_id = c.id
            AND m.deleted_at IS NULL
            AND (m.expires_at IS NULL OR m.expires_at > now())
            AND m.sender_id <> $1
            AND m.created_at > COALESCE(cm.last_read_at, to_timestamp(0))
        ) AS unread,
        COALESCE(other.id::text, c.community_id::text, c.id::text) AS participant_id,
        CASE WHEN c.kind = 'channel' THEN (
          CASE WHEN COALESCE(ch.private, false) THEN (SELECT count(*)::int FROM channel_members chm WHERE chm.channel_id = c.channel_id)
          ELSE (SELECT count(*)::int FROM community_members com WHERE com.community_id = c.community_id) END
        ) ELSE NULL END AS member_count,
        cm.last_read_at
      FROM conversation_members cm
      JOIN conversations c ON c.id = cm.conversation_id
      LEFT JOIN channels ch ON ch.id = c.channel_id
      LEFT JOIN communities comm ON comm.id = c.community_id
      LEFT JOIN LATERAL (
        SELECT u.id, u.display_name, u.handle, u.avatar_url, u.status,
          EXISTS (
            SELECT 1 FROM presence_connections pc
            WHERE pc.user_id = u.id AND pc.expires_at > now()
          ) AS active
        FROM conversation_members cm2
        JOIN users u ON u.id = cm2.user_id
        WHERE cm2.conversation_id = c.id AND cm2.user_id <> $1 AND u.deleted_at IS NULL
        LIMIT 1
      ) other ON c.kind = 'direct'
      LEFT JOIN lm ON lm.conversation_id = c.id
      WHERE cm.user_id = $1 ${kind ? 'AND c.kind = $2' : ''}
        AND (c.kind <> 'channel' OR COALESCE(ch.private, false) = false OR EXISTS (
          SELECT 1 FROM community_members me WHERE me.community_id = c.community_id AND me.user_id = $1 AND me.role IN ('owner','admin')
        ) OR EXISTS (SELECT 1 FROM channel_members chm WHERE chm.channel_id = c.channel_id AND chm.user_id = $1))
      ORDER BY last_message_at DESC`,
      kind ? [userId, kind] : [userId],
    )
    return result.rows.map((row) => {
      const online = row.status !== 'offline'
      const palette = row.avatar === 'hash' ? 'hash' : paletteForId(row.participant_id)
      return {
        id: row.id,
        kind: row.kind,
        communityId: row.community_id,
        channelId: row.channel_id,
        participantId: row.participant_id,
        participantName: row.title,
        subtitle: row.subtitle,
        avatar: palette,
        avatarUrl: row.avatar_url,
        iconUrl: row.icon_url ?? null,
        status: effectiveStatus(row.status, online),
        lastMessage: row.last_message.slice(0, 180),
        lastMessageAt: row.last_message_at.toISOString(),
        unread: row.unread,
        memberCount: row.member_count,
        lastReadAt: row.last_read_at?.toISOString() ?? null,
      }
    })
  }

  async getConversationByChannel(userId: string, channelId: string): Promise<ChatConversation> {
    const result = await this.database.pool.query<{ id: string }>(
      'SELECT id FROM conversations WHERE channel_id = $1 AND kind = $2 LIMIT 1',
      [channelId, 'channel'],
    )
    if (!result.rows[0]) throw notFound('Channel conversation not found.')
    return this.getConversation(userId, result.rows[0].id)
  }

  async getConversation(userId: string, conversationId: string): Promise<ChatConversation> {
    await this.assertMember(conversationId, userId)
    const items = await this.listForUser(userId)
    const item = items.find((entry) => entry.id === conversationId)
    if (!item) throw notFound('Conversation not found.')
    return {
      id: item.id,
      kind: item.kind,
      title: item.participantName,
      subtitle: item.subtitle ?? '',
      avatar: item.avatar,
      avatarUrl: item.avatarUrl,
      iconUrl: item.iconUrl ?? null,
      status: item.status,
      communityId: item.communityId,
      channelId: item.channelId,
      memberCount: item.memberCount,
      lastReadAt: item.lastReadAt,
    }
  }

  async unreadCount(userId: string): Promise<number> {
    const result = await this.database.pool.query<{ count: number }>(
      `SELECT COALESCE(sum((
        SELECT count(*) FROM messages m
        WHERE m.conversation_id = cm.conversation_id
          AND m.deleted_at IS NULL
          AND m.sender_id <> $1
          AND m.created_at > COALESCE(cm.last_read_at, to_timestamp(0))
      )), 0)::int AS count
      FROM conversation_members cm WHERE cm.user_id = $1`,
      [userId],
    )
    return result.rows[0]?.count ?? 0
  }

  async createDirectConversation(userA: string, userB: string): Promise<string> {
    if (userA === userB) throw badRequest('You cannot start a direct conversation with yourself.')
    const friendship = await this.database.pool.query(
      `SELECT 1 FROM friendships
       WHERE status = 'accepted'
         AND ((requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1))`,
      [userA, userB],
    )
    if (!friendship.rowCount) throw forbidden('Direct messages are available between friends only.', 'not_friends')
    const blocked = await this.database.pool.query(
      `SELECT 1 FROM user_blocks
       WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)`,
      [userA, userB],
    )
    if (blocked.rowCount) throw forbidden('A block prevents this conversation.', 'user_blocked')
    const dmKey = [userA, userB].sort().join(':')
    const existing = await this.database.pool.query<{ id: string }>(
      'SELECT id FROM conversations WHERE dm_key = $1 LIMIT 1',
      [dmKey],
    )
    if (existing.rows[0]) return existing.rows[0].id

    const id = randomUUID()
    await this.db.transaction(async (tx) => {
      await tx.insert(conversations).values({ id, kind: 'direct', dmKey })
      await tx.insert(conversationMembers).values([
        { conversationId: id, userId: userA },
        { conversationId: id, userId: userB },
      ])
    })
    await this.realtime.publishToUsers([userA, userB], 'conversation.created', { conversationId: id })
    return id
  }

  async ensureChannelConversation(channelId: string, communityId: string): Promise<string> {
    const existing = await this.database.pool.query<{ id: string }>(
      'SELECT id FROM conversations WHERE channel_id = $1 LIMIT 1',
      [channelId],
    )
    if (existing.rows[0]) return existing.rows[0].id
    const id = randomUUID()
    await this.db.transaction(async (tx) => {
      await tx.insert(conversations).values({ id, kind: 'channel', channelId, communityId })
      await tx.execute(sql`
        INSERT INTO conversation_members (conversation_id, user_id)
        SELECT ${id}::uuid, user_id FROM community_members WHERE community_id = ${communityId}::uuid
        ON CONFLICT DO NOTHING
      `)
    })
    return id
  }

  async addCommunityMembersToChannels(communityId: string, userId: string): Promise<void> {
    await this.database.pool.query(
      `INSERT INTO conversation_members (conversation_id, user_id)
       SELECT id, $2 FROM conversations WHERE community_id = $1 AND kind = 'channel'
       ON CONFLICT DO NOTHING`,
      [communityId, userId],
    )
  }

  async removeCommunityMemberFromChannels(communityId: string, userId: string): Promise<void> {
    await this.database.pool.query(
      `DELETE FROM conversation_members cm
       USING conversations c
       WHERE cm.conversation_id = c.id AND c.community_id = $1 AND cm.user_id = $2 AND c.kind = 'channel'`,
      [communityId, userId],
    )
  }

  private async loadMessages(userId: string, conversationId: string, options: { before?: string; after?: string; around?: string; limit?: number; search?: string } = {}): Promise<MessagePage> {
    const limit = Math.min(100, Math.max(1, options.limit ?? 50))
    if ((options.before && options.after) || (options.before && options.around) || (options.after && options.around)) {
      throw badRequest('Use only one message cursor.')
    }
    const afterSnowflake = options.after && /^\d{1,19}$/.test(options.after) ? options.after : null
    const beforeSnowflake = options.before && /^\d{1,19}$/.test(options.before) ? options.before : null
    const ascending = Boolean(options.after)
    const cursor = afterSnowflake || beforeSnowflake ? null : options.after ?? options.before
    const anchor = cursor ? new Date(cursor) : new Date(Date.now() + 1000)
    if (!afterSnowflake && !beforeSnowflake && Number.isNaN(anchor.getTime())) throw badRequest('Invalid message cursor.')
    const search = options.search?.trim() ?? ''
    const select = `SELECT m.id, m.snowflake, m.conversation_id, m.sender_id, m.sender_name, m.body, m.kind, m.attachments, m.created_at, m.edited_at, m.deleted_at,
              m.reply_to_id, m.pinned_at, m.expires_at, m.sticker_id,
              u.display_name, u.avatar_url,
              ru.display_name AS reply_sender_name, rp.body AS reply_body, rp.deleted_at AS reply_deleted
       FROM messages m
       LEFT JOIN users u ON u.id = m.sender_id
       LEFT JOIN messages rp ON rp.id = m.reply_to_id
       LEFT JOIN users ru ON ru.id = rp.sender_id
       WHERE m.conversation_id = $1
         AND (m.expires_at IS NULL OR m.expires_at > now())`
    let result: { rows: MessageWithSender[] }
    if (options.around) {
      const target = await this.database.pool.query<{ snowflake: string | null }>('SELECT snowflake::text FROM messages WHERE id = $1 AND conversation_id = $2', [options.around, conversationId])
      const targetSnowflake = target.rows[0]?.snowflake
      if (!targetSnowflake) throw badRequest('The around cursor must reference a Snowflake message.')
      result = await this.database.pool.query<MessageWithSender>(
        `${select}
         AND m.snowflake IS NOT NULL
         ORDER BY abs(m.snowflake - $2::bigint) ASC
         LIMIT $3`,
        [conversationId, targetSnowflake, limit],
      )
    } else {
      const condition = afterSnowflake
        ? 'm.snowflake > $2::bigint'
        : beforeSnowflake
          ? 'm.snowflake < $2::bigint'
          : `m.created_at ${ascending ? "> $2::timestamptz + interval '1 millisecond'" : '< $2'}`
      const order = afterSnowflake || beforeSnowflake
        ? `m.snowflake ${ascending ? 'ASC' : 'DESC'}`
        : `m.created_at ${ascending ? 'ASC' : 'DESC'}`
      result = await this.database.pool.query<MessageWithSender>(
        `${select}
         AND ${condition}
         AND (${afterSnowflake || beforeSnowflake ? 'm.snowflake IS NOT NULL' : 'TRUE'})
         AND ($4 = '' OR m.body ILIKE '%' || $4 || '%')
         ORDER BY ${order}
         LIMIT $3`,
        [conversationId, afterSnowflake ?? beforeSnowflake ?? anchor, limit + 1, search],
      )
    }
    const hasMore = options.around ? false : result.rows.length > limit
    const selected = options.around
      ? result.rows.sort((a, b) => Number((a.snowflake ?? 0n) - (b.snowflake ?? 0n)))
      : ascending
        ? result.rows.slice(0, limit)
        : result.rows.slice(0, limit).reverse()
    const ids = selected.map((row) => row.id)
    const reactionsByMessage = new Map<string, MessageReaction[]>()
    const readByMessage = new Map<string, number>()
    if (ids.length) {
      const reactions = await this.database.pool.query<ReactionRow>(
        `SELECT message_id, emoji, count(*)::int AS count, bool_or(user_id = $2) AS reacted
         FROM message_reactions WHERE message_id = ANY($1::uuid[])
         GROUP BY message_id, emoji ORDER BY min(created_at) ASC`,
        [ids, userId],
      )
      for (const row of reactions.rows) {
        const list = reactionsByMessage.get(row.message_id) ?? []
        list.push({ emoji: row.emoji, count: row.count, reacted: row.reacted })
        reactionsByMessage.set(row.message_id, list)
      }
      const reads = await this.database.pool.query<{ id: string; read_by: number }>(
        `SELECT m.id, count(*)::int AS read_by
         FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
           AND (m.sender_id IS NULL OR cm.user_id <> m.sender_id)
           AND cm.last_read_at IS NOT NULL AND cm.last_read_at >= m.created_at
         WHERE m.id = ANY($1::uuid[])
         GROUP BY m.id`,
        [ids],
      )
      for (const row of reads.rows) readByMessage.set(row.id, row.read_by)
    }
    return {
      messages: selected.map((row) => this.mapMessage(row, reactionsByMessage.get(row.id) ?? [], readByMessage.get(row.id) ?? 0)),
      hasMore,
      nextBefore: !ascending && !options.around && hasMore && selected[0]
        ? (beforeSnowflake ? selected[0].snowflake?.toString() ?? null : selected[0].created_at.toISOString())
        : null,
      nextAfter: ascending && selected.at(-1)
        ? (afterSnowflake ? selected.at(-1)!.snowflake?.toString() ?? null : selected.at(-1)!.created_at.toISOString())
        : null,
    }
  }

  async getMessages(userId: string, conversationId: string, options: { before?: string; after?: string; around?: string; limit?: number } = {}): Promise<MessagePage> {
    await this.assertMember(conversationId, userId)
    const page = await this.loadMessages(userId, conversationId, options)
    await this.markRead(userId, conversationId)
    return page
  }

  async searchMessages(userId: string, conversationId: string, query: string): Promise<Message[]> {
    await this.assertMember(conversationId, userId)
    const q = query.trim()
    if (q.length < 2) throw badRequest('Search for at least two characters.')
    const page = await this.loadMessages(userId, conversationId, { search: q, limit: 40 })
    return page.messages.reverse()
  }

  private mapMessage(row: MessageWithSender, reactions: MessageReaction[] = [], readBy = 0): Message {
    const deleted = Boolean(row.deleted_at)
    return {
      id: row.id,
      snowflake: row.snowflake ? row.snowflake.toString() : null,
      conversationId: row.conversation_id,
      senderId: row.sender_id ?? 'deleted',
      senderName: row.sender_name ?? row.display_name ?? 'Deleted User',
      senderAvatar: paletteForId(row.sender_id ?? 'deleted'),
      senderAvatarUrl: row.avatar_url,
      body: deleted ? 'This message was deleted.' : row.body,
      attachments: deleted ? [] : (row.attachments ?? []),
      kind: deleted ? 'system' : (row.kind as Message['kind']),
      replyToId: row.reply_to_id ?? null,
      replyTo: row.reply_to_id ? {
        id: row.reply_to_id,
        senderName: row.reply_sender_name ?? 'Deleted User',
        body: row.reply_deleted ? 'This message was deleted.' : (row.reply_body ?? ''),
        deleted: Boolean(row.reply_deleted),
      } : null,
      pinnedAt: row.pinned_at?.toISOString() ?? null,
      expiresAt: row.expires_at?.toISOString() ?? null,
      stickerId: row.sticker_id ?? null,
      reactions: deleted ? [] : reactions,
      readBy,
      createdAt: row.created_at.toISOString(),
      editedAt: row.edited_at?.toISOString() ?? null,
    }
  }

  private async loadSingleMessage(userId: string, messageId: string): Promise<Message> {
    const message = await this.database.pool.query<{ conversation_id: string }>('SELECT conversation_id FROM messages WHERE id = $1', [messageId])
    const conversationId = message.rows[0]?.conversation_id
    if (!conversationId) throw notFound('Message not found.')
    const direct = await this.database.pool.query<MessageWithSender>(
      `SELECT m.id, m.snowflake, m.conversation_id, m.sender_id, m.sender_name, m.body, m.kind, m.attachments, m.created_at, m.edited_at, m.deleted_at,
              m.reply_to_id, m.pinned_at, m.expires_at, m.sticker_id, u.display_name, u.avatar_url,
              ru.display_name AS reply_sender_name, rp.body AS reply_body, rp.deleted_at AS reply_deleted
       FROM messages m LEFT JOIN users u ON u.id = m.sender_id
       LEFT JOIN messages rp ON rp.id = m.reply_to_id LEFT JOIN users ru ON ru.id = rp.sender_id
       WHERE m.id = $1`,
      [messageId],
    )
    const row = direct.rows[0]
    if (!row) throw notFound('Message not found.')
    const reactions = await this.database.pool.query<ReactionRow>(
      `SELECT message_id, emoji, count(*)::int AS count, bool_or(user_id = $2) AS reacted
       FROM message_reactions WHERE message_id = $1 GROUP BY message_id, emoji`,
      [messageId, userId],
    )
    return this.mapMessage(row, reactions.rows.map((item) => ({ emoji: item.emoji, count: item.count, reacted: item.reacted })))
  }

  async sendMessage(userId: string, conversationId: string, input: SendMessageInput): Promise<Message> {
    const meta = await this.assertMember(conversationId, userId)
    if (meta.kind === 'direct') {
      const other = await this.database.pool.query<{ other_id: string }>(
        `SELECT CASE WHEN user_id = $1 THEN (
          SELECT user_id::text FROM conversation_members WHERE conversation_id = $2 AND user_id <> $1 LIMIT 1
        ) ELSE user_id::text END AS other_id
        FROM conversation_members WHERE conversation_id = $2 AND user_id <> $1 LIMIT 1`,
        [userId, conversationId],
      )
      const otherId = other.rows[0]?.other_id
      if (otherId) {
        const allowed = await this.database.pool.query(
          `SELECT 1 FROM friendships
           WHERE status = 'accepted'
             AND ((requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1))`,
          [userId, otherId],
        )
        if (!allowed.rowCount) throw forbidden('This conversation is read-only because you are no longer friends.', 'conversation_read_only')
      }
    }
    const blocked = await this.database.pool.query(
      `SELECT 1 FROM user_blocks b
       WHERE (b.blocker_id = $1 AND b.blocked_id IN (SELECT user_id FROM conversation_members WHERE conversation_id = $2))
          OR (b.blocked_id = $1 AND b.blocker_id IN (SELECT user_id FROM conversation_members WHERE conversation_id = $2))`,
      [userId, conversationId],
    )
    if (blocked.rowCount) throw forbidden('A block prevents messages in this conversation.', 'user_blocked')

    const body = input.body.trim()
    if (!body && !(input.attachments?.length) && !input.stickerId) throw badRequest('Message cannot be empty.')
    if (body.length > 4000) throw badRequest('Message is too long.')
    if (input.replyToId) {
      const reply = await this.database.pool.query('SELECT 1 FROM messages WHERE id = $1 AND conversation_id = $2 AND deleted_at IS NULL', [input.replyToId, conversationId])
      if (!reply.rowCount) throw badRequest('The replied-to message is no longer available.')
    }
    if (input.stickerId && !/^[a-z0-9-]{1,40}$/.test(input.stickerId)) throw badRequest('Invalid sticker.')
    const expiresIn = input.expiresInSeconds ? Math.floor(input.expiresInSeconds) : null
    if (expiresIn !== null && (expiresIn < 60 || expiresIn > 7 * 24 * 60 * 60)) throw badRequest('Ephemeral messages must be between 1 minute and 7 days.')
    if (input.clientNonce) {
      const existing = await this.database.pool.query<MessageWithSender>(
        `SELECT m.*, u.display_name, u.avatar_url FROM messages m LEFT JOIN users u ON u.id = m.sender_id
         WHERE m.conversation_id = $1 AND m.sender_id = $2 AND m.client_nonce = $3`,
        [conversationId, userId, input.clientNonce],
      )
      if (existing.rows[0]) return this.mapMessage(existing.rows[0])
    }
    const inserted = await this.database.pool.query<{ id: string }>(
      `INSERT INTO messages (conversation_id, sender_id, body, client_nonce, attachments, reply_to_id, expires_at, sticker_id, snowflake)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [conversationId, userId, body, input.clientNonce ?? null, JSON.stringify(input.attachments ?? []), input.replyToId ?? null, expiresIn ? new Date(Date.now() + expiresIn * 1000) : null, input.stickerId ?? null, nextSnowflake()],
    )
    const messageId = inserted.rows[0]!.id
    await this.db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId))
    const message = await this.loadSingleMessage(userId, messageId)
    const members = await this.database.pool.query<{ user_id: string }>(
      'SELECT user_id FROM conversation_members WHERE conversation_id = $1',
      [conversationId],
    )
    await this.realtime.publishToUsers(
      members.rows.map((member) => member.user_id),
      'message.created',
      { conversationId, message } as Record<string, unknown>,
    )
    await this.markRead(userId, conversationId)
    return message
  }

  async editMessage(userId: string, messageId: string, body: string): Promise<Message> {
    const trimmed = body.trim()
    if (!trimmed || trimmed.length > 4000) throw badRequest('Message must be between 1 and 4,000 characters.')
    const existing = await this.database.pool.query<{ id: string; conversation_id: string; sender_id: string | null; created_at: Date; deleted_at: Date | null }>(
      'SELECT id, conversation_id, sender_id, created_at, deleted_at FROM messages WHERE id = $1',
      [messageId],
    )
    const message = existing.rows[0]
    if (!message) throw notFound('Message not found.')
    if (message.sender_id !== userId) throw forbidden('You can only edit your own messages.')
    if (message.deleted_at) throw badRequest('Deleted messages cannot be edited.')
    if (Date.now() - message.created_at.getTime() > 60 * 60 * 1000) throw forbidden('Messages can only be edited within one hour.', 'edit_window_expired')
    await this.database.pool.query('UPDATE messages SET body = $1, edited_at = now() WHERE id = $2', [trimmed, messageId])
    const updated = await this.loadSingleMessage(userId, messageId)
    await this.publishMessageMutation(message.conversation_id, 'message.updated', updated)
    return updated
  }

  async deleteMessage(userId: string, messageId: string): Promise<void> {
    const existing = await this.database.pool.query<{ conversation_id: string; sender_id: string | null; deleted_at: Date | null; attachments: unknown }>(
      'SELECT conversation_id, sender_id, deleted_at, attachments FROM messages WHERE id = $1',
      [messageId],
    )
    const message = existing.rows[0]
    if (!message) throw notFound('Message not found.')
    if (message.sender_id !== userId) throw forbidden('You can only delete your own messages.')
    if (message.deleted_at) return
    await this.database.pool.query("UPDATE messages SET deleted_at = now(), body = '', attachments = '[]'::jsonb, sticker_id = NULL WHERE id = $1", [messageId])
    void this.realtime.cleanupAttachmentFiles(message.attachments)
    const updated = await this.loadSingleMessage(userId, messageId)
    await this.publishMessageMutation(message.conversation_id, 'message.deleted', updated)
  }

  async toggleReaction(userId: string, messageId: string, emoji: string): Promise<Message> {
    const clean = emoji.trim()
    if (!clean || clean.length > 16 || /[\u0000-\u001f]/.test(clean)) throw badRequest('Choose a valid reaction.')
    const found = await this.database.pool.query<{ conversation_id: string; deleted_at: Date | null }>('SELECT conversation_id, deleted_at FROM messages WHERE id = $1', [messageId])
    const message = found.rows[0]
    if (!message) throw notFound('Message not found.')
    if (message.deleted_at) throw badRequest('Deleted messages cannot be reacted to.')
    await this.assertMember(message.conversation_id, userId)
    const existing = await this.database.pool.query('SELECT 1 FROM message_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3', [messageId, userId, clean])
    if (existing.rowCount) await this.database.pool.query('DELETE FROM message_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3', [messageId, userId, clean])
    else await this.database.pool.query('INSERT INTO message_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3)', [messageId, userId, clean])
    const updated = await this.loadSingleMessage(userId, messageId)
    await this.publishMessageMutation(message.conversation_id, 'message.reaction', updated)
    return updated
  }

  async setPinned(userId: string, messageId: string, pinned: boolean): Promise<Message> {
    const found = await this.database.pool.query<{ conversation_id: string; sender_id: string | null; deleted_at: Date | null }>('SELECT conversation_id, sender_id, deleted_at FROM messages WHERE id = $1', [messageId])
    const message = found.rows[0]
    if (!message || message.deleted_at) throw notFound('Message not found.')
    const meta = await this.assertMember(message.conversation_id, userId)
    if (meta.kind === 'channel' && meta.communityId && message.sender_id !== userId) {
      if (message.sender_id !== userId && (!meta.channelId || !(await this.permissions.canManageMessages(userId, meta.channelId)))) throw forbidden('You cannot pin messages from others.', 'pin_forbidden')
    }
    await this.database.pool.query('UPDATE messages SET pinned_at = $1, pinned_by = $2 WHERE id = $3', [pinned ? new Date() : null, pinned ? userId : null, messageId])
    const updated = await this.loadSingleMessage(userId, messageId)
    await this.publishMessageMutation(message.conversation_id, 'message.pinned', updated)
    return updated
  }

  async typing(userId: string, conversationId: string): Promise<void> {
    await this.assertMember(conversationId, userId)
    const user = await this.database.pool.query<{ display_name: string }>('SELECT display_name FROM users WHERE id = $1', [userId])
    const members = await this.database.pool.query<{ user_id: string }>('SELECT user_id FROM conversation_members WHERE conversation_id = $1 AND user_id <> $2', [conversationId, userId])
    await this.realtime.publishEphemeralToUsers(members.rows.map((row) => row.user_id), 'typing.start', {
      conversationId,
      userId,
      displayName: user.rows[0]?.display_name ?? 'Someone',
      expiresAt: new Date(Date.now() + 5_000).toISOString(),
    })
  }

  private async publishMessageMutation(conversationId: string, type: string, message: Message): Promise<void> {
    const members = await this.database.pool.query<{ user_id: string }>(
      'SELECT user_id FROM conversation_members WHERE conversation_id = $1',
      [conversationId],
    )
    await this.realtime.publishToUsers(
      members.rows.map((member) => member.user_id),
      type,
      { conversationId, message } as Record<string, unknown>,
    )
  }

  async sendWebhookMessage(conversationId: string, webhookName: string, body: string): Promise<Message> {
    const trimmed = body.trim()
    if (!trimmed || trimmed.length > 2000) throw badRequest('Webhook messages must be between 1 and 2,000 characters.')
    const inserted = await this.database.pool.query<{ id: string }>(
      `INSERT INTO messages (conversation_id, sender_id, sender_name, body, attachments)
       VALUES ($1, NULL, $2, $3, '[]'::jsonb) RETURNING id`,
      [conversationId, webhookName.slice(0, 80), trimmed],
    )
    const messageId = inserted.rows[0]!.id
    await this.db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId))
    const row = await this.database.pool.query<MessageWithSender>(
      `SELECT m.id, m.conversation_id, m.sender_id, m.sender_name, m.body, m.kind, m.attachments, m.created_at, m.edited_at, m.deleted_at,
              m.reply_to_id, m.pinned_at, m.expires_at, m.sticker_id, u.display_name, u.avatar_url,
              ru.display_name AS reply_sender_name, rp.body AS reply_body, rp.deleted_at AS reply_deleted
       FROM messages m LEFT JOIN users u ON u.id = m.sender_id
       LEFT JOIN messages rp ON rp.id = m.reply_to_id LEFT JOIN users ru ON ru.id = rp.sender_id
       WHERE m.id = $1`,
      [messageId],
    )
    if (!row.rows[0]) throw notFound('Webhook message could not be loaded.')
    const message = this.mapMessage(row.rows[0], [], 0)
    const members = await this.database.pool.query<{ user_id: string }>('SELECT user_id FROM conversation_members WHERE conversation_id = $1', [conversationId])
    await this.realtime.publishToUsers(members.rows.map((item) => item.user_id), 'message.created', { conversationId, message } as Record<string, unknown>)
    return message
  }

  async markRead(userId: string, conversationId: string): Promise<void> {
    const previous = await this.database.pool.query<{ last_read_at: Date | null }>(
      'SELECT last_read_at FROM conversation_members WHERE conversation_id = $1 AND user_id = $2',
      [conversationId, userId],
    )
    const updated = await this.database.pool.query<{ last_read_at: Date }>(
      'UPDATE conversation_members SET last_read_at = now() WHERE conversation_id = $1 AND user_id = $2 RETURNING last_read_at',
      [conversationId, userId],
    )
    const lastRead = previous.rows[0]?.last_read_at
    if (lastRead && Date.now() - lastRead.getTime() < 2000) return
    const members = await this.database.pool.query<{ user_id: string }>(
      'SELECT user_id FROM conversation_members WHERE conversation_id = $1 AND user_id <> $2',
      [conversationId, userId],
    )
    await this.realtime.publishEphemeralToUsers(members.rows.map((row) => row.user_id), 'conversation.read', {
      conversationId,
      userId,
      lastReadAt: updated.rows[0]?.last_read_at?.toISOString() ?? new Date().toISOString(),
    })
  }
}

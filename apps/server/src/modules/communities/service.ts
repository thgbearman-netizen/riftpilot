import { and, eq } from 'drizzle-orm'
import type { AuditEntry, Channel, ChannelInvite, ChannelInviteCreated, ChannelWebhook, CommunityBan, CommunityDetail } from '@riftpilot/shared'
import type { DatabaseHandle } from '../../db/client.ts'
import { channels, communities, communityMembers, conversations } from '../../db/schema.ts'
import { badRequest, forbidden, notFound, conflict } from '../../lib/errors.ts'
import { nextSnowflake } from '../../lib/snowflake.ts'
import type { PermissionService } from '../../lib/permission-service.ts'
import { createOpaqueToken, sha256, slugify, uuid } from '../../lib/crypto.ts'
import type { RealtimeService } from '../../lib/realtime.ts'
import type { ConversationService } from '../conversations/service.ts'
import type { EmailService } from '../../lib/email.ts'
import type { RedisService } from '../../lib/redis.ts'
import type { AppConfig } from '../../config.ts'

interface CommunityRow {
  id: string
  owner_id: string | null
  name: string
  slug: string
  tag: string
  description: string
  icon_url: string | null
  accent: string
  visibility: string
  created_at: Date
  member_count: number
  online_count: number
  joined: boolean
  role: string | null
}

interface ChannelRow {
  id: string
  community_id: string
  name: string
  topic: string
  kind: string
  position: number
  conversation_id: string | null
  icon_url: string | null
  private: boolean
  badge: string
  badge_color: string
  member_count: number
}

export class CommunityService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly realtime: RealtimeService,
    private readonly conversations: ConversationService,
    private readonly email: EmailService,
    private readonly config: AppConfig,
    private readonly redis: RedisService,
    private readonly permissions: PermissionService,
  ) {}

  private get db() {
    return this.database.db
  }

  async list(userId: string): Promise<CommunityDetail[]> {
    const result = await this.database.pool.query<CommunityRow>(
      `SELECT c.id, c.owner_id, c.name, c.slug, c.tag, c.description, c.icon_url, c.accent, c.visibility, c.created_at,
        (SELECT count(*)::int FROM community_members cm WHERE cm.community_id = c.id) AS member_count,
        (
          SELECT count(DISTINCT pc.user_id)::int FROM community_members cm
          JOIN presence_connections pc ON pc.user_id = cm.user_id AND pc.expires_at > now()
          WHERE cm.community_id = c.id
        ) AS online_count,
        (me.user_id IS NOT NULL) AS joined,
        me.role
       FROM communities c
       LEFT JOIN community_members me ON me.community_id = c.id AND me.user_id = $1
       WHERE c.visibility = 'public' OR me.user_id IS NOT NULL
       ORDER BY (me.user_id IS NOT NULL) DESC, c.name ASC
       LIMIT 100`,
      [userId],
    )
    const results: CommunityDetail[] = []
    for (const row of result.rows) {
      const channelRows = await this.database.pool.query<ChannelRow>(
        `SELECT ch.id, ch.community_id, ch.name, ch.topic, ch.kind, ch.position, conv.id AS conversation_id, ch.icon_url,
                ch.private, ch.badge, ch.badge_color,
                (SELECT count(*)::int FROM channel_members cm WHERE cm.channel_id = ch.id) AS member_count
         FROM channels ch
         LEFT JOIN conversations conv ON conv.channel_id = ch.id
         WHERE ch.community_id = $1
           AND (ch.private = false OR $2 IN ('owner', 'admin') OR EXISTS (
             SELECT 1 FROM channel_members cm WHERE cm.channel_id = ch.id AND cm.user_id = $3
           ))
         ORDER BY ch.position ASC, ch.name ASC`,
        [row.id, row.role, userId],
      )
      results.push(this.mapCommunity(row, channelRows.rows, userId))
    }
    return results
  }

  private mapCommunity(row: CommunityRow, channelRows: ChannelRow[], userId: string): CommunityDetail {
    const canManage = row.role === 'owner' || row.role === 'admin'
    const channelList: Channel[] = channelRows.map((channel) => ({
      id: channel.id,
      communityId: channel.community_id,
      name: channel.name,
      topic: channel.topic,
      kind: channel.kind as Channel['kind'],
      conversationId: channel.conversation_id,
      iconUrl: channel.icon_url,
      private: channel.private,
      badge: channel.badge,
      badgeColor: channel.badge_color,
      memberCount: channel.member_count ?? 0,
      canManage,
    }))
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      tag: row.tag,
      description: row.description,
      icon: row.name.slice(0, 2).toUpperCase(),
      iconUrl: row.icon_url,
      accent: row.accent,
      memberCount: row.member_count,
      onlineCount: row.online_count,
      joined: Boolean(row.joined),
      channels: channelList,
      visibility: row.visibility as 'public' | 'private',
      ownerId: row.owner_id,
      role: (row.role as 'owner' | 'admin' | 'member' | null) ?? null,
    }
  }

  private async getRole(userId: string, communityId: string): Promise<'owner' | 'admin' | 'member' | null> {
    const result = await this.database.pool.query<{ role: string }>(
      'SELECT role FROM community_members WHERE community_id = $1 AND user_id = $2',
      [communityId, userId],
    )
    return (result.rows[0]?.role as 'owner' | 'admin' | 'member' | undefined) ?? null
  }

  private async requireMember(userId: string, communityId: string, requireAdmin = false): Promise<'owner' | 'admin' | 'member'> {
    const role = await this.getRole(userId, communityId)
    if (!role) throw forbidden('You are not a member of this community.', 'not_community_member')
    const permission = requireAdmin ? 'MANAGE_CHANNELS' : 'VIEW_CHANNEL'
    if (!(await this.permissions.canCommunity(userId, communityId, permission))) throw forbidden('You do not have permission for this action.', 'community_permission_required')
    return role
  }

  async create(userId: string, input: { name: string; tag: string; description: string; visibility?: 'public' | 'private' }): Promise<CommunityDetail> {
    const name = input.name.trim()
    const tag = input.tag.trim().toUpperCase()
    const description = input.description.trim()
    if (name.length < 3 || name.length > 40) throw badRequest('Community name must be between 3 and 40 characters.')
    if (!/^[A-Z0-9]{2,5}$/.test(tag)) throw badRequest('Community tag must be 2–5 letters or numbers.')
    if (description.length > 160) throw badRequest('Description must be 160 characters or fewer.')
    const baseSlug = slugify(name) || `rift-${uuid().slice(0, 6)}`
    let slug = baseSlug
    for (let attempt = 1; attempt < 10; attempt += 1) {
      const exists = await this.database.pool.query('SELECT 1 FROM communities WHERE slug = $1', [slug])
      if (!exists.rowCount) break
      slug = `${baseSlug}-${attempt + 1}`
    }
    const communityId = uuid()
    await this.db.transaction(async (tx) => {
      await tx.insert(communities).values({
        id: communityId,
        ownerId: userId,
        name,
        slug,
        tag,
        description,
        visibility: input.visibility ?? 'public',
        accent: '#ff5a5f',
      })
      await tx.insert(communityMembers).values({ communityId, userId, role: 'owner' })
    })
    const defaultChannels = [
      { name: 'general', topic: 'The main room. Say hello.', position: 0 },
      { name: 'looking-for-group', topic: 'Find a duo or a clash roster.', position: 1 },
    ]
    for (const channel of defaultChannels) {
      await this.createChannel(userId, communityId, channel)
    }
    const created = await this.get(userId, communityId)
    await this.realtime.publishToUser(userId, 'community.created', { communityId })
    return created
  }

  async get(userId: string, communityId: string): Promise<CommunityDetail> {
    const result = await this.database.pool.query<CommunityRow>(
      `SELECT c.id, c.owner_id, c.name, c.slug, c.tag, c.description, c.icon_url, c.accent, c.visibility, c.created_at,
        (SELECT count(*)::int FROM community_members cm WHERE cm.community_id = c.id) AS member_count,
        (
          SELECT count(DISTINCT pc.user_id)::int FROM community_members cm
          JOIN presence_connections pc ON pc.user_id = cm.user_id AND pc.expires_at > now()
          WHERE cm.community_id = c.id
        ) AS online_count,
        (me.user_id IS NOT NULL) AS joined, me.role
       FROM communities c
       LEFT JOIN community_members me ON me.community_id = c.id AND me.user_id = $1
       WHERE c.id = $2`,
      [userId, communityId],
    )
    const row = result.rows[0]
    if (!row) throw notFound('Community not found.')
    if (row.visibility === 'private' && !row.joined) throw forbidden('This community is private.', 'private_community')
    const channelRows = await this.database.pool.query<ChannelRow>(
      `SELECT ch.id, ch.community_id, ch.name, ch.topic, ch.kind, ch.position, conv.id AS conversation_id, ch.icon_url,
              ch.private, ch.badge, ch.badge_color,
              (SELECT count(*)::int FROM channel_members cm WHERE cm.channel_id = ch.id) AS member_count
       FROM channels ch LEFT JOIN conversations conv ON conv.channel_id = ch.id
       WHERE ch.community_id = $1
         AND (ch.private = false OR $2 IN ('owner', 'admin') OR EXISTS (
           SELECT 1 FROM channel_members cm WHERE cm.channel_id = ch.id AND cm.user_id = $3
         ))
       ORDER BY ch.position ASC, ch.name ASC`,
      [communityId, row.role, userId],
    )
    return this.mapCommunity(row, channelRows.rows, userId)
  }

  async join(userId: string, communityId: string): Promise<CommunityDetail> {
    const community = await this.database.pool.query<{ visibility: string }>('SELECT visibility FROM communities WHERE id = $1', [communityId])
    if (!community.rows[0]) throw notFound('Community not found.')
    if (community.rows[0].visibility === 'private') throw forbidden('Private communities require an invite.', 'invite_required')
    const ban = await this.database.pool.query(
      'SELECT 1 FROM community_bans WHERE community_id = $1 AND user_id = $2 AND (expires_at IS NULL OR expires_at > now())',
      [communityId, userId],
    )
    if (ban.rowCount) throw forbidden('This account cannot join this community.', 'community_ban')
    await this.database.pool.query(
      'INSERT INTO community_members (community_id, user_id, role) VALUES ($1, $2, \'member\') ON CONFLICT DO NOTHING',
      [communityId, userId],
    )
    await this.conversations.addCommunityMembersToChannels(communityId, userId)
    const detail = await this.get(userId, communityId)
    await this.realtime.publishToUser(userId, 'community.joined', { communityId })
    return detail
  }

  async leave(userId: string, communityId: string): Promise<void> {
    const role = await this.requireMember(userId, communityId)
    if (role === 'owner') throw forbidden('Owners must delete or transfer the community before leaving.', 'owner_must_transfer')
    await this.database.pool.query('DELETE FROM community_members WHERE community_id = $1 AND user_id = $2', [communityId, userId])
    await this.conversations.removeCommunityMemberFromChannels(communityId, userId)
    await this.realtime.publishToUser(userId, 'community.left', { communityId })
  }

  async createChannel(
    userId: string,
    communityId: string,
    input: { name: string; topic?: string; kind?: 'text' | 'announcement' | 'voice'; position?: number; private?: boolean; badge?: string; badgeColor?: string },
  ): Promise<Channel> {
    await this.requireMember(userId, communityId, true)
    const normalized = input.name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
    if (normalized.length < 2) throw badRequest('Channel name must contain at least two characters.')
    const kind = input.kind ?? 'text'
    const channelId = uuid()
    try {
      await this.db.insert(channels).values({
        id: channelId,
        snowflake: nextSnowflake(),
        communityId,
        name: normalized,
        topic: input.topic?.trim().slice(0, 160) ?? '',
        kind,
        position: input.position ?? 0,
        private: input.private ?? false,
        badge: (input.badge ?? '').trim().slice(0, 24),
        badgeColor: (input.badgeColor ?? 'violet').slice(0, 20),
      })
    } catch (error) {
      const code = (error as { code?: string }).code
      if (code === '23505') throw conflict('A channel with that name already exists.', 'channel_exists')
      throw error
    }
    let conversationId: string | null = null
    if (kind !== 'voice') {
      conversationId = await this.conversations.ensureChannelConversation(channelId, communityId)
    }
    const memberResult = await this.database.pool.query<{ user_id: string }>(
      'SELECT user_id FROM community_members WHERE community_id = $1',
      [communityId],
    )
    await this.realtime.publishToUsers(memberResult.rows.map((row) => row.user_id), 'community.channel.created', { communityId, channelId })
    return {
      id: channelId,
      communityId,
      name: normalized,
      topic: input.topic ?? '',
      kind,
      conversationId,
      iconUrl: null,
      private: input.private ?? false,
      badge: (input.badge ?? '').trim().slice(0, 24),
      badgeColor: input.badgeColor ?? 'violet',
      memberCount: 0,
      canManage: true,
    }
  }

  async updateChannel(
    userId: string,
    communityId: string,
    channelId: string,
    input: { name?: string; topic?: string; private?: boolean; badge?: string; badgeColor?: string },
  ): Promise<Channel> {
    await this.requireMember(userId, communityId, true)
    const current = await this.database.pool.query<{ id: string; name: string; topic: string; kind: string; icon_url: string | null; private: boolean; badge: string; badge_color: string; member_count: number; conversation_id: string | null }>(
      'SELECT id, name, topic, kind, private, badge, badge_color, (SELECT count(*)::int FROM channel_members cm WHERE cm.channel_id = channels.id) AS member_count, (SELECT id FROM conversations WHERE channel_id = channels.id) AS conversation_id, icon_url FROM channels WHERE id = $1 AND community_id = $2 LIMIT 1',
      [channelId, communityId],
    )
    const channel = current.rows[0]
    if (!channel) throw notFound('Channel not found.')
    const name = input.name?.trim().replace(/\s+/g, '-').toLowerCase() ?? channel.name
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(name)) throw badRequest('Channel names must be 3-40 lowercase characters, numbers, or hyphens.')
    const topic = input.topic?.trim() ?? channel.topic
    const isPrivate = input.private ?? channel.private
    const badge = (input.badge ?? channel.badge).trim().slice(0, 24)
    const badgeColor = (input.badgeColor ?? channel.badge_color).slice(0, 20)
    try {
      await this.database.pool.query(
        'UPDATE channels SET name = $1, topic = $2, private = $3, badge = $4, badge_color = $5 WHERE id = $6 AND community_id = $7',
        [name, topic.slice(0, 160), isPrivate, badge, badgeColor, channelId, communityId],
      )
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw conflict('A channel with that name already exists.', 'channel_exists')
      throw error
    }
    const memberResult = await this.database.pool.query<{ user_id: string }>(
      'SELECT user_id FROM community_members WHERE community_id = $1',
      [communityId],
    )
    await this.realtime.publishToUsers(
      memberResult.rows.map((row) => row.user_id),
      'community.channel.updated',
      { communityId, channelId, name, topic, private: isPrivate, badge, badgeColor },
    )
    return { id: channelId, communityId, name, topic, kind: channel.kind as Channel['kind'], conversationId: channel.conversation_id, iconUrl: channel.icon_url, private: isPrivate, badge, badgeColor, memberCount: channel.member_count, canManage: true }
  }

  async createInvite(userId: string, communityId: string, channelId: string, input: { email?: string; maxUses?: number; expiresInHours?: number }): Promise<ChannelInviteCreated> {
    await this.requireMember(userId, communityId, true)
    const details = await this.database.pool.query<{ community_name: string; channel_name: string; channel_id: string }>(
      `SELECT co.name AS community_name, ch.name AS channel_name, ch.id AS channel_id
       FROM channels ch JOIN communities co ON co.id = ch.community_id
       WHERE ch.id = $1 AND ch.community_id = $2 LIMIT 1`,
      [channelId, communityId],
    )
    const detail = details.rows[0]
    if (!detail) throw notFound('Channel not found.')
    const email = input.email?.trim().toLowerCase() || null
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw badRequest('Enter a valid email address.')
    const maxUses = Math.min(100, Math.max(1, input.maxUses ?? 1))
    const expiresInHours = Math.min(168, Math.max(1, input.expiresInHours ?? 24))
    const expiresAt = new Date(Date.now() + expiresInHours * 3_600_000)
    const token = createOpaqueToken(32)
    const inviteId = uuid()
    await this.database.pool.query(
      'INSERT INTO channel_invites (id, community_id, channel_id, created_by, token_hash, email, max_uses, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [inviteId, communityId, channelId, userId, sha256(token), email, maxUses, expiresAt],
    )
    const inviter = await this.database.pool.query<{ display_name: string }>('SELECT display_name FROM users WHERE id = $1', [userId])
    const url = `${this.config.publicAppUrl.replace(/\/$/, '')}/invite/${token}`
    let emailSent = false
    if (email) {
      emailSent = await this.email.sendChannelInvite(email, {
        communityName: detail.community_name,
        channelName: detail.channel_name,
        inviterName: inviter.rows[0]?.display_name ?? 'A RiftPilot member',
        url,
        expiresAt: expiresAt.toISOString(),
        maxUses,
      })
    }
    return {
      invite: { id: inviteId, channelId, email, maxUses, uses: 0, expiresAt: expiresAt.toISOString(), createdAt: new Date().toISOString(), revokedAt: null },
      token,
      url,
      emailSent,
    }
  }

  async listInvites(userId: string, communityId: string, channelId: string): Promise<ChannelInvite[]> {
    await this.requireMember(userId, communityId, true)
    const result = await this.database.pool.query<{ id: string; channel_id: string; email: string | null; max_uses: number; uses: number; expires_at: Date; created_at: Date; revoked_at: Date | null }>(
      'SELECT id, channel_id, email, max_uses, uses, expires_at, created_at, revoked_at FROM channel_invites WHERE community_id = $1 AND channel_id = $2 ORDER BY created_at DESC LIMIT 100',
      [communityId, channelId],
    )
    return result.rows.map((row) => ({ id: row.id, channelId: row.channel_id, email: row.email, maxUses: row.max_uses, uses: row.uses, expiresAt: row.expires_at.toISOString(), createdAt: row.created_at.toISOString(), revokedAt: row.revoked_at?.toISOString() ?? null }))
  }

  async revokeInvite(userId: string, communityId: string, channelId: string, inviteId: string): Promise<void> {
    await this.requireMember(userId, communityId, true)
    await this.database.pool.query('UPDATE channel_invites SET revoked_at = now() WHERE id = $1 AND community_id = $2 AND channel_id = $3', [inviteId, communityId, channelId])
  }

  async previewInvite(token: string): Promise<{ communityName: string; channelName: string; expiresAt: string; valid: boolean } | null> {
    if (!token || token.length > 200) return null
    const result = await this.database.pool.query<{ community_name: string; channel_name: string; expires_at: Date; uses: number; max_uses: number; revoked_at: Date | null }>(
      `SELECT co.name AS community_name, ch.name AS channel_name, i.expires_at, i.uses, i.max_uses, i.revoked_at
       FROM channel_invites i JOIN communities co ON co.id = i.community_id JOIN channels ch ON ch.id = i.channel_id
       WHERE i.token_hash = $1 LIMIT 1`,
      [sha256(token)],
    )
    const row = result.rows[0]
    if (!row) return null
    return { communityName: row.community_name, channelName: row.channel_name, expiresAt: row.expires_at.toISOString(), valid: !row.revoked_at && row.uses < row.max_uses && row.expires_at > new Date() }
  }

  async acceptInvite(userId: string, token: string): Promise<{ communityId: string; channelId: string | null }> {
    if (!token || token.length > 200) throw badRequest('Invite is invalid.')
    const client = await this.database.pool.connect()
    try {
      await client.query('BEGIN')
      const existing = await client.query<{ community_id: string; channel_id: string | null }>(
        `SELECT i.community_id, i.channel_id FROM channel_invites i
         JOIN community_members m ON m.community_id = i.community_id AND m.user_id = $2
         WHERE i.token_hash = $1 LIMIT 1`,
        [sha256(token), userId],
      )
      if (existing.rows[0]) {
        const existingInvite = existing.rows[0]
        if (existingInvite.channel_id) {
          await client.query('INSERT INTO channel_members (channel_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [existingInvite.channel_id, userId])
          await client.query('INSERT INTO conversation_members (conversation_id, user_id) SELECT id, $2 FROM conversations WHERE channel_id = $1 ON CONFLICT DO NOTHING', [existingInvite.channel_id, userId])
        }
        await client.query('COMMIT')
        return { communityId: existingInvite.community_id, channelId: existingInvite.channel_id }
      }
      const result = await client.query<{ id: string; community_id: string; channel_id: string | null }>(
        `UPDATE channel_invites SET uses = uses + 1
         WHERE token_hash = $1 AND revoked_at IS NULL AND uses < max_uses AND expires_at > now()
         RETURNING id, community_id, channel_id`,
        [sha256(token)],
      )
      const invite = result.rows[0]
      if (!invite) throw forbidden('This invite is invalid or has already been used.', 'invite_invalid')
      const ban = await client.query(
        'SELECT 1 FROM community_bans WHERE community_id = $1 AND user_id = $2 AND (expires_at IS NULL OR expires_at > now())',
        [invite.community_id, userId],
      )
      if (ban.rowCount) throw forbidden('This invite cannot be accepted.', 'community_ban')
      await client.query('INSERT INTO community_members (community_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (community_id, user_id) DO NOTHING', [invite.community_id, userId, 'member'])
      if (invite.channel_id) {
        await client.query('INSERT INTO channel_members (channel_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [invite.channel_id, userId])
        await client.query('INSERT INTO conversation_members (conversation_id, user_id) SELECT id, $2 FROM conversations WHERE channel_id = $1 ON CONFLICT DO NOTHING', [invite.channel_id, userId])
      }
      await client.query('COMMIT')
      return { communityId: invite.community_id, channelId: invite.channel_id }
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  async listWebhooks(userId: string, communityId: string, channelId: string): Promise<ChannelWebhook[]> {
    await this.requireMember(userId, communityId, true)
    const result = await this.database.pool.query<{ id: string; channel_id: string; name: string; created_at: Date; last_used_at: Date | null }>(
      'SELECT id, channel_id, name, created_at, last_used_at FROM channel_webhooks WHERE community_id = $1 AND channel_id = $2 ORDER BY created_at DESC',
      [communityId, channelId],
    )
    return result.rows.map((row) => ({ id: row.id, channelId: row.channel_id, name: row.name, createdAt: row.created_at.toISOString(), lastUsedAt: row.last_used_at?.toISOString() ?? null }))
  }

  async createWebhook(userId: string, communityId: string, channelId: string, name: string): Promise<{ webhook: ChannelWebhook; token: string; path: string }> {
    await this.requireMember(userId, communityId, true)
    const channel = await this.database.pool.query('SELECT 1 FROM channels WHERE id = $1 AND community_id = $2', [channelId, communityId])
    if (!channel.rowCount) throw notFound('Channel not found.')
    const token = createOpaqueToken(32)
    const id = uuid()
    const cleanName = name.trim().slice(0, 80) || 'Webhook'
    const result = await this.database.pool.query<{ created_at: Date }>(
      'INSERT INTO channel_webhooks (id, community_id, channel_id, created_by, name, token_hash) VALUES ($1, $2, $3, $4, $5, $6) RETURNING created_at',
      [id, communityId, channelId, userId, cleanName, sha256(token)],
    )
    return {
      webhook: { id, channelId, name: cleanName, createdAt: result.rows[0]!.created_at.toISOString(), lastUsedAt: null },
      token,
      path: `/v1/webhooks/${id}`,
    }
  }

  async deleteWebhook(userId: string, communityId: string, channelId: string, webhookId: string): Promise<void> {
    await this.requireMember(userId, communityId, true)
    await this.database.pool.query('DELETE FROM channel_webhooks WHERE id = $1 AND community_id = $2 AND channel_id = $3', [webhookId, communityId, channelId])
  }

  async executeWebhook(webhookId: string, token: string, content: string): Promise<void> {
    const result = await this.database.pool.query<{ id: string; name: string; token_hash: string; conversation_id: string | null }>(
      `SELECT w.id, w.name, w.token_hash, c.id AS conversation_id
       FROM channel_webhooks w LEFT JOIN conversations c ON c.channel_id = w.channel_id
       WHERE w.id = $1 LIMIT 1`,
      [webhookId],
    )
    const webhook = result.rows[0]
    if (!webhook || !webhook.conversation_id) throw notFound('Webhook not found.')
    const provided = Buffer.from(sha256(token))
    const expected = Buffer.from(webhook.token_hash)
    if (provided.length !== expected.length || !provided.equals(expected)) throw forbidden('Invalid webhook token.')
    await this.database.pool.query('UPDATE channel_webhooks SET last_used_at = now() WHERE id = $1', [webhookId])
    await this.conversations.sendWebhookMessage(webhook.conversation_id, webhook.name, content)
  }

  async listChannelMembers(userId: string, communityId: string, channelId: string): Promise<Array<{ userId: string; displayName: string; handle: string; avatarUrl: string | null }>> {
    await this.requireMember(userId, communityId, true)
    const result = await this.database.pool.query<{ id: string; display_name: string; handle: string; avatar_url: string | null }>(
      `SELECT u.id, u.display_name, u.handle, u.avatar_url
       FROM channel_members cm JOIN users u ON u.id = cm.user_id
       WHERE cm.channel_id = $1 AND u.deleted_at IS NULL ORDER BY u.display_name ASC`,
      [channelId],
    )
    return result.rows.map((row) => ({ userId: row.id, displayName: row.display_name, handle: row.handle, avatarUrl: row.avatar_url }))
  }

  async addChannelMember(userId: string, communityId: string, channelId: string, targetUserId: string): Promise<void> {
    await this.requireMember(userId, communityId, true)
    const channel = await this.database.pool.query<{ private: boolean }>('SELECT private FROM channels WHERE id = $1 AND community_id = $2', [channelId, communityId])
    if (!channel.rows[0]) throw notFound('Channel not found.')
    const member = await this.database.pool.query('SELECT 1 FROM community_members WHERE community_id = $1 AND user_id = $2', [communityId, targetUserId])
    if (!member.rowCount) throw badRequest('Add the user to the community first.')
    await this.database.pool.query('INSERT INTO channel_members (channel_id, user_id, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [channelId, targetUserId, userId])
    await this.database.pool.query(
      'INSERT INTO conversation_members (conversation_id, user_id) SELECT id, $2 FROM conversations WHERE channel_id = $1 ON CONFLICT DO NOTHING',
      [channelId, targetUserId],
    )
    await this.realtime.publishToUser(targetUserId, 'community.channel.updated', { communityId, channelId, added: true })
  }

  async removeChannelMember(userId: string, communityId: string, channelId: string, targetUserId: string): Promise<void> {
    await this.requireMember(userId, communityId, true)
    await this.database.pool.query('DELETE FROM channel_members WHERE channel_id = $1 AND user_id = $2', [channelId, targetUserId])
    await this.database.pool.query(
      'DELETE FROM conversation_members WHERE user_id = $2 AND conversation_id IN (SELECT id FROM conversations WHERE channel_id = $1)',
      [channelId, targetUserId],
    )
    await this.realtime.publishToUser(targetUserId, 'community.channel.updated', { communityId, channelId, removed: true })
  }

  async deleteChannel(userId: string, communityId: string, channelId: string): Promise<void> {
    await this.requireMember(userId, communityId, true)
    const deleted = await this.db
      .delete(channels)
      .where(and(eq(channels.id, channelId), eq(channels.communityId, communityId)))
      .returning({ id: channels.id })
    if (!deleted.length) throw notFound('Channel not found.')
    const memberResult = await this.database.pool.query<{ user_id: string }>(
      'SELECT user_id FROM community_members WHERE community_id = $1',
      [communityId],
    )
    await this.realtime.publishToUsers(memberResult.rows.map((row) => row.user_id), 'community.channel.deleted', { communityId, channelId })
  }

  async delete(userId: string, communityId: string): Promise<void> {
    const role = await this.requireMember(userId, communityId)
    if (role !== 'owner') throw forbidden('Only the owner can delete this community.', 'owner_required')
    const members = await this.database.pool.query<{ user_id: string }>('SELECT user_id FROM community_members WHERE community_id = $1', [communityId])
    await this.db.delete(communities).where(eq(communities.id, communityId))
    await this.realtime.publishToUsers(members.rows.map((row) => row.user_id), 'community.deleted', { communityId })
  }

  private roleRank(role: string | null | undefined): number {
    return role === 'owner' ? 4 : role === 'admin' ? 3 : role === 'moderator' ? 2 : 1
  }

  private async recordAudit(communityId: string, actorId: string, action: string, targetUserId: string | null, metadata: Record<string, unknown> = {}): Promise<void> {
    await this.database.pool.query(
      'INSERT INTO audit_logs (community_id, actor_id, action, target_user_id, metadata) VALUES ($1, $2, $3, $4, $5)',
      [communityId, actorId, action, targetUserId, JSON.stringify(metadata)],
    )
  }

  async bans(userId: string, communityId: string): Promise<CommunityBan[]> {
    await this.requireMember(userId, communityId, true)
    const result = await this.database.pool.query<{ user_id: string; display_name: string; handle: string; avatar_url: string | null; reason: string; banned_by: string | null; created_at: Date; expires_at: Date | null }>(
      `SELECT b.user_id, u.display_name, u.handle, u.avatar_url, b.reason, b.banned_by, b.created_at, b.expires_at
       FROM community_bans b JOIN users u ON u.id = b.user_id
       WHERE b.community_id = $1 AND (b.expires_at IS NULL OR b.expires_at > now())
       ORDER BY b.created_at DESC`,
      [communityId],
    )
    return result.rows.map((row) => ({ userId: row.user_id, displayName: row.display_name, handle: row.handle, avatarUrl: row.avatar_url, reason: row.reason, bannedBy: row.banned_by, createdAt: row.created_at.toISOString(), expiresAt: row.expires_at?.toISOString() ?? null }))
  }

  async banMember(actorId: string, communityId: string, targetUserId: string, input: { reason: string; expiresInHours?: number }): Promise<void> {
    const actorRole = await this.requireMember(actorId, communityId)
    if (this.roleRank(actorRole) < 2) throw forbidden('Moderator permission is required to ban members.', 'ban_forbidden')
    if (actorId === targetUserId) throw forbidden('You cannot ban yourself.', 'ban_self')
    const target = await this.database.pool.query<{ role: string }>('SELECT role FROM community_members WHERE community_id = $1 AND user_id = $2', [communityId, targetUserId])
    if (!target.rows[0]) throw notFound('Member not found.')
    if (target.rows[0].role === 'owner') throw forbidden('The owner cannot be banned.', 'ban_owner')
    if (this.roleRank(actorRole) <= this.roleRank(target.rows[0].role) && actorRole !== 'owner') throw forbidden('You cannot ban a member at or above your role.', 'role_hierarchy')
    const expiresAt = input.expiresInHours ? new Date(Date.now() + Math.min(24 * 90, Math.max(1, input.expiresInHours)) * 3_600_000) : null
    const reason = input.reason.trim().slice(0, 500)
    await this.database.pool.query(
      `INSERT INTO community_bans (community_id, user_id, banned_by, reason, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (community_id, user_id) DO UPDATE SET reason = EXCLUDED.reason, banned_by = EXCLUDED.banned_by, expires_at = EXCLUDED.expires_at, created_at = now()`,
      [communityId, targetUserId, actorId, reason, expiresAt],
    )
    await this.database.pool.query('DELETE FROM community_members WHERE community_id = $1 AND user_id = $2', [communityId, targetUserId])
    await this.database.pool.query('DELETE FROM channel_members WHERE user_id = $1 AND channel_id IN (SELECT id FROM channels WHERE community_id = $2)', [targetUserId, communityId])
    await this.database.pool.query('DELETE FROM conversation_members WHERE user_id = $1 AND conversation_id IN (SELECT c.id FROM conversations c JOIN channels ch ON ch.id = c.channel_id WHERE ch.community_id = $2)', [targetUserId, communityId])
    const channels = await this.database.pool.query<{ id: string }>('SELECT id FROM channels WHERE community_id = $1 AND kind = $2', [communityId, 'voice'])
    for (const channel of channels.rows) await this.redis.client.zrem(`rp:voice:${channel.id}`, targetUserId)
    await this.recordAudit(communityId, actorId, 'member.ban', targetUserId, { reason })
    await this.realtime.publishToUser(targetUserId, 'community.banned', { communityId, reason })
    await this.realtime.publishToUser(targetUserId, 'community.member.removed', { communityId })
    const members = await this.database.pool.query<{ user_id: string }>('SELECT user_id FROM community_members WHERE community_id = $1', [communityId])
    await this.realtime.publishToUsers(members.rows.map((row) => row.user_id), 'community.member.removed', { communityId, userId: targetUserId })
  }

  async unbanMember(actorId: string, communityId: string, targetUserId: string): Promise<void> {
    const role = await this.requireMember(actorId, communityId)
    if (this.roleRank(role) < 2) throw forbidden('Moderator permission is required to unban members.', 'unban_forbidden')
    const result = await this.database.pool.query('DELETE FROM community_bans WHERE community_id = $1 AND user_id = $2', [communityId, targetUserId])
    if (!result.rowCount) throw notFound('Ban not found.')
    await this.recordAudit(communityId, actorId, 'member.unban', targetUserId)
  }

  async audit(userId: string, communityId: string): Promise<AuditEntry[]> {
    await this.requireMember(userId, communityId, true)
    const result = await this.database.pool.query<{ id: string; action: string; actor_name: string | null; target_name: string | null; metadata: Record<string, unknown>; created_at: Date }>(
      `SELECT a.id, a.action, actor.display_name AS actor_name, target.display_name AS target_name, a.metadata, a.created_at
       FROM audit_logs a LEFT JOIN users actor ON actor.id = a.actor_id LEFT JOIN users target ON target.id = a.target_user_id
       WHERE a.community_id = $1 ORDER BY a.created_at DESC LIMIT 100`,
      [communityId],
    )
    return result.rows.map((row) => ({ id: row.id, action: row.action, actorName: row.actor_name, targetName: row.target_name, metadata: row.metadata ?? {}, createdAt: row.created_at.toISOString() }))
  }

  async setChannelIcon(userId: string, communityId: string, channelId: string, iconUrl: string | null): Promise<Channel> {
    await this.requireMember(userId, communityId, true)
    const result = await this.database.pool.query('UPDATE channels SET icon_url = $1 WHERE id = $2 AND community_id = $3 RETURNING id', [iconUrl, channelId, communityId])
    if (!result.rowCount) throw notFound('Channel not found.')
    await this.recordAudit(communityId, userId, 'channel.icon.updated', null, { channelId, iconUrl })
    const channel = await this.database.pool.query<{ id: string; community_id: string; name: string; topic: string; kind: string; position: number; conversation_id: string | null; icon_url: string | null; private: boolean; badge: string; badge_color: string; member_count: number }>(
      `SELECT ch.id, ch.community_id, ch.name, ch.topic, ch.kind, ch.position, conv.id AS conversation_id, ch.icon_url, ch.private, ch.badge, ch.badge_color,
        (SELECT count(*)::int FROM channel_members cm WHERE cm.channel_id = ch.id) AS member_count
       FROM channels ch LEFT JOIN conversations conv ON conv.channel_id = ch.id WHERE ch.id = $1`,
      [channelId],
    )
    const row = channel.rows[0]!
    return { id: row.id, communityId: row.community_id, name: row.name, topic: row.topic, kind: row.kind as Channel['kind'], conversationId: row.conversation_id, iconUrl: row.icon_url, private: row.private, badge: row.badge, badgeColor: row.badge_color, memberCount: row.member_count, canManage: true }
  }

  async members(userId: string, communityId: string): Promise<Array<{ id: string; displayName: string; handle: string; role: string; status: string; avatarUrl: string | null }>> {
    await this.requireMember(userId, communityId)
    const result = await this.database.pool.query<{ id: string; display_name: string; handle: string; role: string; status: string; avatar_url: string | null; online: boolean }>(
      `SELECT u.id, u.display_name, u.handle, cm.role, u.status, u.avatar_url,
        EXISTS (SELECT 1 FROM presence_connections pc WHERE pc.user_id = u.id AND pc.expires_at > now()) AS online
       FROM community_members cm JOIN users u ON u.id = cm.user_id
       WHERE cm.community_id = $1 AND u.deleted_at IS NULL
       ORDER BY CASE cm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.display_name
       LIMIT 200`,
      [communityId],
    )
    return result.rows.map((row) => ({
      id: row.id,
      displayName: row.display_name,
      handle: row.handle,
      role: row.role,
      status: row.online ? row.status : 'offline',
      avatarUrl: row.avatar_url,
    }))
  }
}

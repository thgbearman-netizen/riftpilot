import type { DatabaseHandle } from '../db/client.ts'
import { basePermissions, can, Permissions, resolvePermissions, type PermissionName, type PermissionRole } from './permissions.ts'

export class PermissionService {
  constructor(private readonly database: DatabaseHandle) {}

  async forChannel(userId: string, channelId: string): Promise<bigint> {
    const context = await this.database.pool.query<{ community_id: string; role: string | null; member_permissions: string | null; private: boolean; invited: boolean }>(
      `SELECT ch.community_id, cm.role, cm.permissions::text AS member_permissions, ch.private,
        EXISTS (SELECT 1 FROM channel_members cmem WHERE cmem.channel_id = ch.id AND cmem.user_id = $2) AS invited
       FROM channels ch LEFT JOIN community_members cm ON cm.community_id = ch.community_id AND cm.user_id = $2
       WHERE ch.id = $1`,
      [channelId, userId],
    )
    const row = context.rows[0]
    if (!row || !row.role) return 0n
    if (row.role === 'owner' || row.role === 'admin') return resolvePermissions({ role: row.role as PermissionRole })
    const rolePermissions = await this.database.pool.query<{ permissions: string }>(
      `SELECT r.permissions::text AS permissions FROM roles r JOIN member_roles mr ON mr.role_id = r.id AND mr.community_id = r.community_id AND mr.user_id = $2 WHERE r.community_id = $1`,
      [row.community_id, userId],
    )
    const every = await this.database.pool.query<{ allow: string; deny: string }>(
      `SELECT allow::text, deny::text FROM channel_overwrites WHERE channel_id = $1 AND target_type = 'everyone' AND target_id = $2 LIMIT 1`,
      [channelId, row.community_id],
    )
    const roleOverwrites = await this.database.pool.query<{ allow: string; deny: string }>(
      `SELECT allow::text, deny::text FROM channel_overwrites co JOIN member_roles mr ON mr.role_id = co.target_id WHERE co.channel_id = $1 AND co.target_type = 'role' AND mr.user_id = $2`,
      [channelId, userId],
    )
    const memberOverwrite = await this.database.pool.query<{ allow: string; deny: string }>(
      `SELECT allow::text, deny::text FROM channel_overwrites WHERE channel_id = $1 AND target_type = 'member' AND target_id = $2 LIMIT 1`,
      [channelId, userId],
    )
    const roleGrant = rolePermissions.rows.reduce((total, item) => total | BigInt(item.permissions), BigInt(row.member_permissions ?? '0'))
    return resolvePermissions({
      role: row.role as PermissionRole,
      rolePermissions: roleGrant,
      everyoneOverwrite: every.rows[0] ? { allow: BigInt(every.rows[0].allow), deny: BigInt(every.rows[0].deny) } : undefined,
      roleOverwrites: roleOverwrites.rows.map((item) => ({ allow: BigInt(item.allow), deny: BigInt(item.deny) })),
      memberOverwrite: memberOverwrite.rows[0] ? { allow: BigInt(memberOverwrite.rows[0].allow), deny: BigInt(memberOverwrite.rows[0].deny) } : undefined,
    })
  }

  async forCommunity(userId: string, communityId: string): Promise<bigint> {
    const context = await this.database.pool.query<{ role: string | null; member_permissions: string | null }>(
      'SELECT role, permissions::text AS member_permissions FROM community_members WHERE community_id = $1 AND user_id = $2',
      [communityId, userId],
    )
    const row = context.rows[0]
    if (!row || !row.role) return 0n
    if (row.role === 'owner' || row.role === 'admin') return resolvePermissions({ role: row.role as PermissionRole })
    const roles = await this.database.pool.query<{ permissions: string }>(
      'SELECT r.permissions::text AS permissions FROM roles r JOIN member_roles mr ON mr.role_id = r.id WHERE r.community_id = $1 AND mr.user_id = $2',
      [communityId, userId],
    )
    return resolvePermissions({
      role: row.role as PermissionRole,
      rolePermissions: roles.rows.reduce((total, item) => total | BigInt(item.permissions), BigInt(row.member_permissions ?? '0')),
    })
  }

  async canCommunity(userId: string, communityId: string, permission: PermissionName): Promise<boolean> {
    return can(await this.forCommunity(userId, communityId), permission)
  }

  async canViewChannel(userId: string, channelId: string): Promise<boolean> {
    const channel = await this.database.pool.query<{ private: boolean; invited: boolean }>(
      `SELECT private, EXISTS (SELECT 1 FROM channel_members cm WHERE cm.channel_id = channels.id AND cm.user_id = $2) AS invited FROM channels WHERE id = $1`,
      [channelId, userId],
    )
    const row = channel.rows[0]
    if (!row) return false
    const permissions = await this.forChannel(userId, channelId)
    if (!can(permissions, 'VIEW_CHANNEL')) return false
    const explicitView = await this.database.pool.query(
      `SELECT 1 FROM channel_overwrites co WHERE co.channel_id = $1 AND (co.allow & 1) <> 0 AND ((co.target_type = 'everyone' AND co.target_id = (SELECT community_id FROM channels WHERE id = $1)) OR (co.target_type = 'member' AND co.target_id = $2) OR (co.target_type = 'role' AND co.target_id IN (SELECT role_id FROM member_roles WHERE community_id = (SELECT community_id FROM channels WHERE id = $1) AND user_id = $2))) LIMIT 1`,
      [channelId, userId],
    )
    return !row.private || row.invited || Boolean(explicitView.rowCount) || can(permissions, 'ADMINISTRATOR')
  }

  async canSendMessage(userId: string, channelId: string): Promise<boolean> {
    return can(await this.forChannel(userId, channelId), 'SEND_MESSAGES') && await this.canViewChannel(userId, channelId)
  }

  async canManageMessages(userId: string, channelId: string): Promise<boolean> {
    return can(await this.forChannel(userId, channelId), 'MANAGE_MESSAGES')
  }
}

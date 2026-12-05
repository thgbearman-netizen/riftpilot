import type { VoiceJoinResult, VoiceParticipant, VoiceSignalInput } from '@riftpilot/shared'
import type { DatabaseHandle } from '../../db/client.ts'
import type { RedisService } from '../../lib/redis.ts'
import type { RealtimeService } from '../../lib/realtime.ts'
import { badRequest, forbidden, notFound } from '../../lib/errors.ts'

const ACTIVE_MS = 45_000
const KEY_PREFIX = 'rp:voice:'

export class VoiceService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly redis: RedisService,
    private readonly realtime: RealtimeService,
  ) {}

  private key(channelId: string): string {
    return `${KEY_PREFIX}${channelId}`
  }

  private async prune(channelId: string): Promise<void> {
    await this.redis.client.zremrangebyscore(this.key(channelId), '-inf', Date.now() - ACTIVE_MS)
  }

  private async assertChannelMember(userId: string, communityId: string, channelId: string): Promise<void> {
    const result = await this.database.pool.query<{ kind: string; member: boolean }>(
      `SELECT c.kind,
        EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = c.community_id AND cm.user_id = $3) AS member
       FROM channels c WHERE c.id = $1 AND c.community_id = $2 LIMIT 1`,
      [channelId, communityId, userId],
    )
    const channel = result.rows[0]
    if (!channel) throw notFound('Voice channel not found.')
    if (channel.kind !== 'voice') throw badRequest('That channel is not a voice channel.', 'not_voice_channel')
    if (!channel.member) throw forbidden('You are not a member of this community.')
  }

  async participants(userId: string, communityId: string, channelId: string): Promise<VoiceParticipant[]> {
    await this.assertChannelMember(userId, communityId, channelId)
    await this.prune(channelId)
    const ids = await this.redis.client.zrange(this.key(channelId), 0, -1)
    if (!ids.length) return []
    const result = await this.database.pool.query<{ id: string; display_name: string; avatar_url: string | null }>(
      'SELECT id, display_name, avatar_url FROM users WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL',
      [ids],
    )
    return result.rows.map((row) => ({ userId: row.id, displayName: row.display_name, avatarUrl: row.avatar_url }))
  }

  private async memberIds(communityId: string): Promise<string[]> {
    const result = await this.database.pool.query<{ user_id: string }>(
      'SELECT user_id FROM community_members WHERE community_id = $1',
      [communityId],
    )
    return result.rows.map((row) => row.user_id)
  }

  private async broadcast(communityId: string, channelId: string): Promise<void> {
    const owner = await this.database.pool.query<{ id: string }>('SELECT id FROM communities WHERE id = $1 LIMIT 1', [communityId])
    const probe = owner.rows[0]
    const members = await this.memberIds(communityId)
    let participants: VoiceParticipant[] = []
    if (probe) {
      await this.prune(channelId)
      participants = await this.participants(probe.id, communityId, channelId).catch(() => [])
      const ids = await this.redis.client.zrange(this.key(channelId), 0, -1)
      const rows = ids.length
        ? await this.database.pool.query<{ id: string; display_name: string; avatar_url: string | null }>(
            'SELECT id, display_name, avatar_url FROM users WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL',
            [ids],
          )
        : { rows: [] }
      participants = rows.rows.map((row) => ({ userId: row.id, displayName: row.display_name, avatarUrl: row.avatar_url }))
    }
    await this.realtime.publishEphemeralToUsers(members, 'voice.presence', { communityId, channelId, participants })
  }

  async join(userId: string, communityId: string, channelId: string): Promise<VoiceJoinResult> {
    await this.assertChannelMember(userId, communityId, channelId)
    await this.redis.client.zadd(this.key(channelId), Date.now(), userId)
    await this.redis.client.expire(this.key(channelId), 90)
    const all = await this.participants(userId, communityId, channelId)
    await this.broadcast(communityId, channelId)
    return { channelId, participants: all }
  }

  async leave(userId: string, communityId: string, channelId: string): Promise<void> {
    await this.assertChannelMember(userId, communityId, channelId)
    await this.redis.client.zrem(this.key(channelId), userId)
    await this.broadcast(communityId, channelId)
  }

  async heartbeat(userId: string, communityId: string, channelId: string): Promise<void> {
    await this.assertChannelMember(userId, communityId, channelId)
    const score = await this.redis.client.zscore(this.key(channelId), userId)
    if (score === null) return
    await this.redis.client.zadd(this.key(channelId), Date.now(), userId)
    await this.redis.client.expire(this.key(channelId), 90)
  }

  async signal(userId: string, input: VoiceSignalInput): Promise<void> {
    await this.assertChannelMember(userId, input.communityId, input.channelId)
    if (input.toUserId === userId) throw badRequest('Cannot signal yourself.')
    await this.assertChannelMember(input.toUserId, input.communityId, input.channelId)
    const cutoff = Date.now() - ACTIVE_MS
    const [senderScore, targetScore] = await Promise.all([
      this.redis.client.zscore(this.key(input.channelId), userId),
      this.redis.client.zscore(this.key(input.channelId), input.toUserId),
    ])
    if (senderScore === null || Number(senderScore) < cutoff) throw forbidden('Join the voice channel first.')
    if (targetScore === null || Number(targetScore) < cutoff) throw notFound('That participant is no longer in the voice channel.')
    await this.realtime.publishEphemeralToUser(input.toUserId, 'voice.signal', {
      communityId: input.communityId,
      channelId: input.channelId,
      fromUserId: userId,
      signalType: input.signalType,
      data: input.data,
    })
  }
}

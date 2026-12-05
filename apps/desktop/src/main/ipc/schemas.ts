import { z } from 'zod'

const id = z.string().uuid()
const optionalId = z.string().uuid().optional()
const role = z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])

export const logoutSchema = z.object({ allDevices: z.boolean().optional() })

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  bio: z.string().max(280).optional(),
  status: z.enum(['online', 'idle', 'dnd', 'offline']).optional(),
  customStatus: z.string().max(80).optional(),
  preferredRoles: z.array(role).max(5).optional(),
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

export const avatarSchema = z.object({
  data: z.string().min(100).max(6_000_000),
  contentType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
})

export const sessionIdSchema = z.object({ sessionId: id })
export const idSchema = z.object({ id })

export const riotLinkSchema = z.object({
  gameName: z.string().trim().min(1).max(32),
  tagLine: z.string().trim().min(2).max(8),
  region: z.enum(['NA', 'EUW', 'EUNE', 'KR', 'BR', 'JP', 'OCE', 'TR', 'RU', 'LAN', 'LAS']),
})
export const accountIdSchema = z.object({ accountId: id })
export const matchIdSchema = z.object({ matchId: z.string().min(3).max(80) })
export const matchesSchema = z.object({
  accountId: id,
  limit: z.number().int().min(1).max(50).optional(),
  offset: z.number().int().min(0).max(5000).optional(),
})

export const eventsLimitSchema = z.object({ limit: z.number().int().min(1).max(300).optional() })
export const searchUsersSchema = z.object({ query: z.string().trim().max(40) })
export const addFriendSchema = z
  .object({ userId: optionalId, handle: z.string().trim().min(2).max(24).optional() })
  .refine((value) => Boolean(value.userId) !== Boolean(value.handle), { message: 'Provide either a user id or a handle.' })
export const requestIdSchema = z.object({ requestId: id })
export const friendIdSchema = z.object({ friendId: id })
export const directConversationSchema = z.object({ userId: id })
export const conversationIdSchema = z.object({ conversationId: id })
export const channelIdSchema = z.object({ channelId: id })
export const messagesSchema = z.object({
  conversationId: id,
  before: z.string().datetime().optional(),
  limit: z.number().int().min(1).max(100).optional(),
})
const attachmentSchema = z.object({
  id: z.string().max(80),
  url: z.string().url().max(2000),
  name: z.string().trim().min(1).max(120),
  contentType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  kind: z.enum(['image', 'gif', 'sticker']),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
})
export const sendMessageSchema = z.object({
  conversationId: id,
  body: z.string().max(4000).default(''),
  clientNonce: z.string().trim().min(8).max(80).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  attachments: z.array(attachmentSchema).max(4).optional(),
  replyToId: id.optional(),
  expiresInSeconds: z.number().int().min(60).max(604800).optional(),
  stickerId: z.string().trim().max(40).optional(),
}).refine((value) => value.body.trim().length > 0 || (value.attachments?.length ?? 0) > 0 || Boolean(value.stickerId), 'Send a message or an attachment.')
export const uploadAttachmentSchema = z.object({
  data: z.string().min(100).max(8_000_000),
  contentType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
})
export const editMessageSchema = z.object({ messageId: id, body: z.string().min(1).max(4000) })
export const deleteMessageSchema = z.object({ messageId: id })
export const markReadSchema = z.object({ conversationId: id })
export const communityIdSchema = z.object({ communityId: id })
export const createCommunitySchema = z.object({
  name: z.string().trim().min(3).max(40),
  tag: z.string().trim().min(2).max(5),
  description: z.string().trim().max(160),
  visibility: z.enum(['public', 'private']).optional(),
})
export const createChannelSchema = z.object({
  communityId: id,
  name: z.string().trim().min(2).max(40),
  topic: z.string().trim().max(160).optional(),
  kind: z.enum(['text', 'announcement', 'voice']).optional(),
  private: z.boolean().optional(),
  badge: z.string().trim().max(24).optional(),
  badgeColor: z.enum(['violet', 'teal', 'rose', 'gold', 'blue']).optional(),
})
export const updateChannelSchema = z.object({ communityId: id, channelId: id, name: z.string().trim().min(3).max(40).optional(), topic: z.string().trim().max(160).optional(), private: z.boolean().optional(), badge: z.string().trim().max(24).optional(), badgeColor: z.enum(['violet', 'teal', 'rose', 'gold', 'blue']).optional() })
export const channelIconSchema = z.object({ communityId: id, channelId: id, data: z.string().min(100).max(4_000_000), contentType: z.enum(['image/png', 'image/jpeg', 'image/webp']) })
export const searchMessagesSchema = z.object({ conversationId: id, query: z.string().trim().min(2).max(100) })
export const reactionSchema = z.object({ messageId: id, emoji: z.string().trim().min(1).max(16) })
export const pinMessageSchema = z.object({ messageId: id, pinned: z.boolean() })
export const typingSchema = z.object({ conversationId: id })
export const channelMemberSchema = z.object({ communityId: id, channelId: id })
export const channelMemberTargetSchema = z.object({ communityId: id, channelId: id, userId: id })
export const webhookSchema = z.object({ communityId: id, channelId: id })
export const banSchema = z.object({ communityId: id, userId: id, reason: z.string().trim().max(500).default(''), expiresInHours: z.number().int().min(1).max(2160).optional() })
export const unbanSchema = z.object({ communityId: id, userId: id })
export const createWebhookSchema = z.object({ communityId: id, channelId: id, name: z.string().trim().min(1).max(80) })
export const deleteWebhookSchema = z.object({ communityId: id, channelId: id, webhookId: id })
export const createInviteSchema = z.object({ communityId: id, channelId: id, email: z.string().trim().email().max(200).optional(), maxUses: z.number().int().min(1).max(100).optional(), expiresInHours: z.number().int().min(1).max(168).optional() })
export const revokeInviteSchema = z.object({ communityId: id, channelId: id, inviteId: id })
export const acceptInviteSchema = z.object({ token: z.string().min(16).max(200) })
export const deleteChannelSchema = z.object({ communityId: id, channelId: id })
export const analysisReportSchema = z.object({
  accountId: id,
  style: z.enum(['concise', 'detailed']).optional(),
})
export const analysisAskSchema = z.object({
  accountId: id,
  question: z.string().trim().min(1).max(500),
})
export const presetInputSchema = z.object({
  id: optionalId,
  championId: z.string().trim().min(1).max(40),
  role,
  name: z.string().trim().min(2).max(60),
  primaryTree: z.string().trim().min(1).max(40),
  secondaryTree: z.string().trim().min(1).max(40),
  primarySelections: z.array(z.string().max(80)).max(8),
  secondarySelections: z.array(z.string().max(80)).max(8),
  shards: z.array(z.string().max(80)).max(3),
  summonerSpells: z.array(z.string().max(40)).max(2),
  isFavorite: z.boolean().optional(),
})
export const presetIdSchema = z.object({ presetId: id })
export const openExternalSchema = z.object({ url: z.string().url().max(2000) })
export const voiceChannelSchema = z.object({ communityId: id, channelId: id })
export const voiceSignalSchema = z.object({
  communityId: id,
  channelId: id,
  toUserId: id,
  signalType: z.enum(['offer', 'answer', 'candidate']),
  data: z.unknown(),
})
export const notificationSchema = z.object({ title: z.string().trim().min(1).max(120), body: z.string().trim().max(500), target: z.string().trim().max(500), silent: z.boolean().optional() })
export const clipboardSchema = z.object({ text: z.string().max(200_000) })

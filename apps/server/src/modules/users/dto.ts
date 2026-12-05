import type {
  Friend,
  FriendRequest,
  PresenceStatus,
  Role,
  UserProfile,
  UserPreferences,
} from '@riftpilot/shared'
import type { users } from '../../db/schema.ts'
import { paletteForId } from '../../lib/crypto.ts'

type UserRow = typeof users.$inferSelect

export const DEFAULT_PRIVACY = {
  publicProfile: true,
  showPresence: true,
  showRiotRank: true,
  allowFriendRequests: true,
} as const

export const DEFAULT_PREFERENCES: UserPreferences = {
  density: 'comfortable',
  reduceMotion: false,
  showRiotActivity: true,
  shareMatchHistory: false,
  desktopNotifications: false,
  notificationSound: true,
  mentionsOnly: false,
  theme: 'rift-arcade',
}

const PALETTE_BANNERS = ['violet', 'teal', 'rose', 'gold', 'blue', 'orange', 'green', 'pink']

export function effectiveStatus(status: string, online: boolean): PresenceStatus {
  if (!online) return 'offline'
  if (status === 'idle' || status === 'dnd' || status === 'offline') return status === 'offline' ? 'offline' : status
  return 'online'
}

export function mapUserProfile(
  user: UserRow,
  options: { online?: boolean; activeRiotId?: string | null; includePrivate?: boolean } = {},
): UserProfile {
  const palette = paletteForId(user.id)
  const preferences = { ...DEFAULT_PREFERENCES, ...(user.preferences as Partial<UserPreferences>) }
  const privacy = { ...DEFAULT_PRIVACY, ...(user.privacy as Partial<typeof DEFAULT_PRIVACY>) }
  return {
    id: user.id,
    username: user.handle,
    displayName: user.displayName,
    email: options.includePrivate ? user.email : null,
    avatar: palette,
    avatarUrl: user.avatarUrl,
    banner: PALETTE_BANNERS.filter((value) => value === palette)[0] ?? 'violet',
    bio: user.bio,
    status: effectiveStatus(user.status, options.online ?? false),
    customStatus: user.customStatus,
    riotId: options.activeRiotId ?? null,
    favoriteChampions: Array.isArray(user.favoriteChampions) ? (user.favoriteChampions as string[]) : [],
    preferredRoles: Array.isArray(user.preferredRoles) ? (user.preferredRoles as Role[]) : [],
    privacy,
    preferences,
    createdAt: user.createdAt.toISOString(),
  }
}

export function mapFriend(
  user: UserRow,
  options: { online: boolean; rank?: string | null; champion?: string | null; muted?: boolean; showActivity?: boolean } = { online: false },
): Friend {
  const palette = paletteForId(user.id)
  return {
    id: user.id,
    displayName: user.displayName,
    gameName: user.displayName,
    tagLine: user.handle,
    avatar: palette,
    avatarUrl: user.avatarUrl,
    status: effectiveStatus(user.status, options.online),
    activity: options.showActivity === false ? '' : user.customStatus || 'Using RiftPilot',
    rank: options.rank || 'Unranked',
    champion: options.champion ?? null,
    currentUserIsFriend: true,
  }
}

export function mapFriendRequest(id: string, user: UserRow, createdAt: Date, mutualFriends = 0): FriendRequest {
  return {
    id,
    displayName: user.displayName,
    gameName: user.displayName,
    tagLine: user.handle,
    avatar: paletteForId(user.id),
    avatarUrl: user.avatarUrl,
    mutualFriends,
    createdAt: createdAt.toISOString(),
  }
}

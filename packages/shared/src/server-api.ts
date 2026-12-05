import type {
  ChatConversation,
  Community,
  DirectMessage,
  Friend,
  FriendRequest,
  Match,
  Message,
  RiotAccount,
  UserProfile,
} from './types'

export interface ServerConfig {
  googleEnabled: boolean
  googleClientId: string | null
  riotEnabled: boolean
  environment: 'development' | 'test' | 'production'
  sseHeartbeatMs: number
}

export interface SessionInfo {
  id: string
  deviceName: string
  userAgent: string
  createdAt: string
  lastUsedAt: string
  expiresAt: string
  current: boolean
}

export interface PendingRegistration {
  id: string
  email: string
  expiresAt: string
}

export type GoogleAuthResult = AuthResult | { pending: PendingRegistration }

export interface AuthResult {
  accessToken: string
  refreshToken: string
  expiresIn: number
  session: SessionInfo
  user: UserProfile
}

export interface RefreshResult {
  accessToken: string
  refreshToken: string
  expiresIn: number
  session: SessionInfo
  user: UserProfile
}

export interface BackendBootstrap {
  user: UserProfile
  sessions: SessionInfo[]
  riotAccounts: RiotAccount[]
  activeRiotAccountId: string | null
  unreadMessages: number
  onlineFriends: number
}

export interface UserSearchResult {
  id: string
  displayName: string
  handle: string
  avatarUrl: string | null
  status: string
  relationship: 'self' | 'friend' | 'incoming' | 'outgoing' | 'blocked' | 'none'
}

export interface FriendListResponse {
  friends: Friend[]
  incoming: FriendRequest[]
  outgoing: FriendRequest[]
}

export interface ConversationListItem extends DirectMessage {
  kind: 'direct' | 'channel'
  subtitle: string
  communityId: string | null
  channelId: string | null
  iconUrl?: string | null
  memberCount: number | null
  lastReadAt: string | null
}

export interface MessagePage {
  messages: Message[]
  hasMore: boolean
  nextBefore: string | null
  nextAfter?: string | null
}

export interface CommunityDetail extends Community {
  slug: string
  visibility: 'public' | 'private'
  ownerId: string | null
  role: 'owner' | 'admin' | 'moderator' | 'member' | null
}

export interface ChannelConversation {
  conversation: ChatConversation
}

export interface RiotLinkInput {
  gameName: string
  tagLine: string
  region: string
}

export interface RiotSyncResult {
  added: number
  account: RiotAccount
}

export interface SseEventEnvelope<T = unknown> {
  id: number
  type: string
  payload: T
  createdAt: string
}

export interface ApiErrorBody {
  error: string
  code: string
  details?: unknown
}

export interface RiotAccountList {
  accounts: RiotAccount[]
  activeAccountId: string | null
  riotEnabled: boolean
}

export interface MatchListResponse {
  matches: Match[]
  hasMore: boolean
}

export interface FriendPresenceEvent {
  userId: string
  status: string
  customStatus: string
  lastSeenAt: string | null
}

export interface MessageEvent {
  conversationId: string
  message: Message
}

export interface PresenceUpdateInput {
  status: 'online' | 'idle' | 'dnd' | 'offline'
  customStatus?: string
}

export interface CommunityCreateInput {
  name: string
  tag: string
  description: string
  visibility?: 'public' | 'private'
}

export interface ChannelCreateInput {
  name: string
  topic?: string
  kind?: 'text' | 'announcement' | 'voice'
}

export interface ApiRequestMeta {
  requestId?: string
}

export interface StaticChampionArt {
  id: string
  key: number
  name: string
  title: string
  tags: string[]
  roles: string[]
  difficulty: string
  blurb: string
  accent: string
  secondary: string
  damageType: string
  archetype: string
  squareUrl: string
  splashUrl: string
}

export interface StaticRuneNode {
  id: number
  name: string
  description: string
  iconUrl: string
}

export interface StaticRuneSlot {
  slot: number
  runes: StaticRuneNode[]
}

export interface StaticRuneStyle {
  id: number
  name: string
  color: string
  iconUrl: string
  keystones: StaticRuneNode[]
  slots: StaticRuneSlot[]
}

export interface StaticItem {
  id: number
  name: string
  description: string
  iconUrl: string
  gold: number
  tags: string[]
}

export interface StaticSummonerSpell {
  id: number
  name: string
  description: string
  iconUrl: string
}

export interface GameDataBootstrap {
  version: string
  fetchedAt: string
  champions: StaticChampionArt[]
  runeStyles: StaticRuneStyle[]
  items: StaticItem[]
  summonerSpells: StaticSummonerSpell[]
}


export interface RealtimeStatus {
  connected: boolean
  lastEventId: number
  lastEventAt: string | null
  reconnects: number
  error: string | null
}


export interface ChampionInsightItem {
  id: number
  name: string
  iconUrl: string
}

export interface ChampionInsightRunePage {
  primaryTree: string
  secondaryTree: string
  keystone: string
  primarySelections: string[]
  secondarySelections: string[]
  games: number
  winRate: number
}

export interface ChampionInsightBuild {
  items: ChampionInsightItem[]
  games: number
  winRate: number
}

export interface ChampionInsightSpellPair {
  spells: string[]
  games: number
  winRate: number
}

export interface ChampionInsight {
  championId: string
  championName: string
  games: number
  wins: number
  losses: number
  winRate: number
  kda: number
  roles: string[]
  runePages: ChampionInsightRunePage[]
  builds: ChampionInsightBuild[]
  spellPairs: ChampionInsightSpellPair[]
  generatedAt: string
}

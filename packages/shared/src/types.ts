export type Role = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'
export type QueueType = 'RANKED_SOLO' | 'RANKED_FLEX' | 'NORMAL' | 'ARAM' | 'CLASH'
export type Region = 'NA' | 'EUW' | 'EUNE' | 'KR' | 'BR' | 'JP' | 'OCE' | 'TR' | 'RU' | 'LAN' | 'LAS'
export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'offline'
export type BridgeMode = 'API' | 'LOCAL_DETECTION' | 'OFFLINE'

export type RiotClientState =
  | 'DISCONNECTED'
  | 'CLIENT_DETECTED'
  | 'CLIENT_READY'
  | 'LOBBY'
  | 'CHAMPION_SELECT'
  | 'BAN_PHASE'
  | 'PICK_PHASE'
  | 'GAME_STARTING'
  | 'IN_GAME'
  | 'POST_GAME'
  | 'ERROR'

export type DiagnosticEventType =
  | 'CLIENT_PROCESS_DETECTED'
  | 'RIOT_SESSION_AVAILABLE'
  | 'LEAGUE_CLIENT_DETECTED'
  | 'ACCOUNT_IDENTITY_MATCHED'
  | 'GAME_SESSION_DETECTED'
  | 'CHAMPION_SELECT_DETECTED'
  | 'BAN_PHASE_DETECTED'
  | 'PICK_PHASE_DETECTED'
  | 'GAME_STARTED'
  | 'GAME_FINISHED'
  | 'CLIENT_DISCONNECTED'
  | 'SYNC_FAILED'
  | 'MODE_CHANGED'
  | 'ADAPTER_HEALTH'
  | 'STATE_RESET'
  | 'SYNC_OK'
  | 'API_CONNECTED'
  | 'SSE_CONNECTED'
  | 'SSE_DISCONNECTED'

export interface DiagnosticEvent {
  id: string
  type: DiagnosticEventType | string
  level: 'info' | 'success' | 'warning' | 'error'
  message: string
  timestamp: string
  metadata?: Record<string, string | number | boolean | null>
}

export interface ProcessSnapshot {
  riotClientDetected: boolean
  leagueClientDetected: boolean
  checkedAt: string
  platform: string
  processes: string[]
  installHints: string[]
}

export interface AdapterHealth {
  id:
    | 'official-riot-api'
    | 'riot-client-process'
    | 'league-client-local'
    | 'backend-api'
    | 'sse-stream'
    | 'data-dragon'
  name: string
  state: 'healthy' | 'available' | 'not_detected' | 'not_configured' | 'blocked_policy' | 'error'
  detail: string
  requiresApproval: boolean
}

export interface RiotUpdateState {
  state: 'idle' | 'updating' | 'ready'
  product: string | null
  progress: number | null
  checkedAt: string
}

export interface BridgeState {
  mode: BridgeMode
  connected: boolean
  api: {
    reachable: boolean
    latencyMs: number | null
    sseConnected: boolean
    serverUrl: string
    error: string | null
  }
  process: ProcessSnapshot
  update: RiotUpdateState
  adapters: AdapterHealth[]
  lastSyncAt: string | null
  lastError: string | null
  updatedAt: string
}


export interface LcuSummoner { gameName: string; tagLine: string; puuid: string; level: number; profileIconId: number; region: string }
export interface LcuRank { tier: string; division: string; leaguePoints: number; wins: number; losses: number; queue: string }
export interface LcuMastery { championId: number; level: number; points: number; highestGrade: string }
export interface LcuMatch { gameId: number; championId: number; win: boolean; kills: number; deaths: number; assists: number; queueId: number; durationSeconds: number; playedAt: string }
export interface LcuFriend { name: string; tag: string; availability: string; gameStatus: string; championId: number }
export interface LcuChampSelect { active: boolean; timeLeft: number; myPick: number; myBan: number; bans: number[]; myTeam: Array<{ position: string; championId: number }> }
export interface LcuLobby { queueId: number; isCustom: boolean; members: number; invitations: number }
export interface LcuRewards { championShards: number; keys: number; chests: number; orbs: number; total: number }
export interface LcuMissions { available: number; completed: number }

export interface LcuSnapshot {
  connected: boolean
  checkedAt: string
  summoner: LcuSummoner | null
  rank: LcuRank | null
  mastery: LcuMastery[]
  ownedChampions: number
  ownedChampionIds: number[]
  currencies: { rp: number | null; blueEssence: number | null }
  matches: LcuMatch[]
  phase: string
  region: string | null
  friends: LcuFriend[]
  lobby: LcuLobby | null
  champSelect: LcuChampSelect | null
  readyCheck: { state: string; playerResponse: string } | null
  rewards: LcuRewards
  missions: LcuMissions
  update: RiotUpdateState
  gameProcess: LcuGameProcess
}

export interface LcuGameProcess {
  running: boolean
  pid: number | null
  path: string | null
  gameId: number | null
  detectedAt: string | null
}

export interface LcuChampSelectAction {
  id: number
  actorCellId: number
  championId: number
  completed: boolean
  isInProgress: boolean
  type: string
  pickTurn: number
}

export interface LcuRuneOverride {
  primaryStyleId: number
  subStyleId: number
  selectedPerkIds: number[]
}

export interface LcuRunePage {
  id: number
  name: string
  current: boolean
  isActive: boolean
  isTemporary: boolean
  isValid: boolean
  primaryStyleId: number
  subStyleId: number
  selectedPerkIds: number[]
  recommendationChampionId: number | null
  runeRecommendationId: string | null
}

export interface LcuLiveChampSelect {
  active: boolean
  localPlayerCellId: number
  phase: string
  timeLeft: number
  totalTime: number
  actions: LcuChampSelectAction[]
  myTeam: Array<{ cellId: number; summonerId: number; championId: number; assignedPosition: string }>
  theirTeam: Array<{ cellId: number; summonerId: number; championId: number; assignedPosition: string }>
  bans: number[]
  pickableChampionIds: number[]
}

export interface LcuAutomationConfig {
  enabled: boolean
  autoAccept: boolean
  autoPick: boolean
  autoBan: boolean
  autoQueue: boolean
  autoRunes: boolean
  afkGuard: boolean
  afkIntervalMs: number
  afkClickX: number
  afkClickY: number
  autoExit: boolean
  exitOnWin: boolean
  exitOnLoss: boolean
  queueId: number
  pickChampionIds: number[]
  banChampionIds: number[]
  runeOverrides: Record<string, LcuRuneOverride>
  acceptDelayMs: number
  actionDelayMs: number
  exitDelayMs: number
}

export interface LcuAutomationAction {
  id: string
  at: string
  kind: 'accept' | 'pick' | 'ban' | 'runes' | 'afk' | 'queue' | 'leave' | 'exit' | 'info' | 'error'
  ok: boolean
  detail: string
}

export interface LcuPenaltyState {
  active: boolean
  kind: string
  message: string
  remainingSeconds: number | null
}

export interface LcuAutomationState {
  enabled: boolean
  connected: boolean
  phase: string
  checkedAt: string
  config: LcuAutomationConfig
  game: LcuGameProcess
  readyCheck: { state: string; playerResponse: string } | null
  champSelect: LcuLiveChampSelect | null
  runes: { championId: number; pageId: number; pageName: string; appliedAt: string } | null
  afk: { enabled: boolean; intervalMs: number; lastNudgeAt: string | null; nudges: number; accessibility: boolean | null; lastResult: string | null } | null
  penalty: LcuPenaltyState | null
  lobby: { queueId: number; isCustom: boolean; members: number; inQueue: boolean } | null
  lastAction: LcuAutomationAction | null
  recentActions: LcuAutomationAction[]
  lastError: string | null
}

export type LcuManualAction =
  | { type: 'accept-ready-check' }
  | { type: 'pick'; championId: number }
  | { type: 'ban'; championId: number }
  | { type: 'apply-runes'; championId: number }
  | { type: 'afk-nudge' }
  | { type: 'queue'; queueId: number }
  | { type: 'leave-lobby' }
  | { type: 'start-custom' }
  | { type: 'close-game' }

export interface LcuActionResult {
  ok: boolean
  message: string
  state: LcuAutomationState
}

export interface RiotAccount {
  id: string
  userId: string
  puuid: string
  gameName: string
  tagLine: string
  region: Region
  summonerLevel: number
  profileIconId: number
  rankTier: string
  rankDivision: string
  leaguePoints: number
  wins: number
  losses: number
  verified: boolean
  verificationMethod: 'demo' | 'riot-sign-on' | 'riot-api' | 'public-api'
  isActive: boolean
  lastSyncedAt: string | null
  createdAt: string
  favoriteChampions: string[]
  preferredRoles: Role[]
}

export interface UserPreferences {
  density: 'comfortable' | 'compact'
  reduceMotion: boolean
  showRiotActivity: boolean
  shareMatchHistory: boolean
  desktopNotifications: boolean
  notificationSound: boolean
  mentionsOnly: boolean
  theme: 'rift-arcade' | 'rift-dark'
}

export interface UserProfile {
  id: string
  username: string
  displayName: string
  email: string | null
  avatar: string
  avatarUrl: string | null
  banner: string
  bio: string
  status: PresenceStatus
  customStatus: string
  riotId: string | null
  favoriteChampions: string[]
  preferredRoles: Role[]
  privacy: {
    publicProfile: boolean
    showPresence: boolean
    showRiotRank: boolean
    allowFriendRequests: boolean
  }
  preferences: UserPreferences
  createdAt: string
}

export interface AuthSession {
  user: UserProfile
  riotAccounts: RiotAccount[]
  activeRiotAccountId: string | null
  expiresAt: string
}

export interface Champion {
  id: string
  key: number
  name: string
  title: string
  roles: Role[]
  difficulty: 'Low' | 'Moderate' | 'High'
  tags: string[]
  accent: string
  secondary: string
  damageType: 'AD' | 'AP' | 'Mixed'
  archetype: string
  splashUrl: string
  squareUrl: string
  blurb: string
}

export interface ChampionPerformance {
  championId: string
  games: number
  wins: number
  losses: number
  winRate: number
  kills: number
  deaths: number
  assists: number
  kda: number
  masteryPoints: number
  masteryLevel: number
  lastPlayedAt: string | null
  roles: Role[]
}

export interface RuneSelection {
  tree: string
  slots: string[]
}

export interface RunePage {
  id: string
  championId: string
  role: Role
  name: string
  primaryTree: string
  secondaryTree: string
  primarySelections: string[]
  secondarySelections: string[]
  shards: string[]
  summonerSpells: string[]
  winRate: number
  games: number
}

export interface BuildItem {
  id: string
  name: string
  cost: number
  iconUrl: string
  note: string
}

export interface ItemBuild {
  id: string
  championId: string
  role: Role
  name: string
  starter: BuildItem[]
  core: BuildItem[]
  situational: BuildItem[]
  skillOrder: string[]
  winRate: number
  games: number
}

export interface RunePreset {
  id: string
  userId: string
  championId: string
  role: Role
  name: string
  primaryTree: string
  secondaryTree: string
  primarySelections: string[]
  secondarySelections: string[]
  shards: string[]
  summonerSpells: string[]
  isFavorite: boolean
  createdAt: string
  updatedAt: string
}

export interface MatchParticipant {
  puuid: string
  displayName: string
  championId: string
  championName: string
  team: 'blue' | 'red'
  role: Role
  level: number
  kills: number
  deaths: number
  assists: number
  cs: number
  gold: number
  damage: number
  damageTaken: number
  visionScore: number
  wardsPlaced: number
  items: number[]
  itemNames: string[]
  summonerSpells: string[]
  runes: {
    primaryTree: string
    secondaryTree: string
    keystone: string
    primarySelections?: string[]
    secondarySelections?: string[]
  }
  isPlayer: boolean
}

export interface MatchTimelineEvent {
  minute: number
  type: 'kill' | 'objective' | 'item' | 'level' | 'fight' | 'death'
  team: 'blue' | 'red' | 'neutral'
  title: string
  description: string
  championName?: string
}

export interface AiReview {
  headline: string
  summary: string
  strengths: string[]
  focusAreas: string[]
  turningPoint: string
}

export interface Match {
  id: string
  riotAccountId: string
  matchId: string
  championId: string
  championName: string
  role: Role
  queue: QueueType
  win: boolean
  kills: number
  deaths: number
  assists: number
  cs: number
  csPerMin: number
  gold: number
  damage: number
  damageShare: number
  visionScore: number
  gameDurationSeconds: number
  playedAt: string
  patch: string
  summonerSpells: string[]
  items: number[]
  itemNames: string[]
  runes: {
    primaryTree: string
    secondaryTree: string
    keystone: string
    primarySelections?: string[]
    secondarySelections?: string[]
  }
  participants: MatchParticipant[]
  timeline: MatchTimelineEvent[]
  aiReview: AiReview
}

export interface Community {
  id: string
  name: string
  tag: string
  description: string
  icon: string
  iconUrl: string | null
  accent: string
  memberCount: number
  onlineCount: number
  joined: boolean
  channels: Channel[]
}

export interface Channel {
  id: string
  communityId: string
  name: string
  topic: string
  kind: 'text' | 'announcement' | 'voice'
  conversationId: string | null
  iconUrl: string | null
  private: boolean
  badge: string
  badgeColor: string
  memberCount: number
  canManage: boolean
}

export interface ChannelMember {
  userId: string
  displayName: string
  handle: string
  avatarUrl: string | null
}

export interface ChannelWebhook {
  id: string
  channelId: string
  name: string
  createdAt: string
  lastUsedAt: string | null
}

export interface CommunityBan {
  userId: string
  displayName: string
  handle: string
  avatarUrl: string | null
  reason: string
  bannedBy: string | null
  createdAt: string
  expiresAt: string | null
}

export interface AuditEntry {
  id: string
  action: string
  actorName: string | null
  targetName: string | null
  metadata: Record<string, unknown>
  createdAt: string
}

export interface ChannelInvite {
  id: string
  channelId: string | null
  email: string | null
  maxUses: number
  uses: number
  expiresAt: string
  createdAt: string
  revokedAt: string | null
}

export interface ChannelInviteCreated {
  invite: ChannelInvite
  token: string
  url: string
  emailSent: boolean
}

export interface ChannelWebhookCreated {
  webhook: ChannelWebhook
  token: string
  endpoint: string
}

export interface Friend {
  id: string
  displayName: string
  gameName: string
  tagLine: string
  avatar: string
  avatarUrl: string | null
  status: PresenceStatus
  activity: string
  rank: string
  champion: string | null
  currentUserIsFriend: boolean
}

export interface FriendRequest {
  id: string
  displayName: string
  gameName: string
  tagLine: string
  avatar: string
  avatarUrl: string | null
  mutualFriends: number
  createdAt: string
}

export interface DirectMessage {
  id: string
  participantId: string
  participantName: string
  avatar: string
  avatarUrl: string | null
  status: PresenceStatus
  lastMessage: string
  lastMessageAt: string
  unread: number
}

export interface MessageAttachment {
  id: string
  url: string
  name: string
  contentType: string
  kind: 'image' | 'gif' | 'sticker'
  width?: number
  height?: number
}

export interface MessageReaction {
  emoji: string
  count: number
  reacted: boolean
}

export interface MessageReplyPreview {
  id: string
  senderName: string
  body: string
  deleted: boolean
}

export interface Message {
  id: string
  snowflake?: string | null
  conversationId: string
  senderId: string
  senderName: string
  senderAvatar: string
  senderAvatarUrl: string | null
  body: string
  attachments: MessageAttachment[]
  kind: 'text' | 'system' | 'match-share'
  replyToId: string | null
  replyTo: MessageReplyPreview | null
  pinnedAt: string | null
  expiresAt: string | null
  stickerId: string | null
  reactions: MessageReaction[]
  readBy?: number
  createdAt: string
  editedAt: string | null
}

export interface ChatConversation {
  id: string
  kind: 'direct' | 'channel'
  title: string
  subtitle: string
  avatar: string
  avatarUrl: string | null
  iconUrl?: string | null
  status: PresenceStatus
  communityId: string | null
  channelId: string | null
  memberCount: number | null
  lastReadAt: string | null
}

export interface PerformanceSummary {
  games: number
  wins: number
  losses: number
  winRate: number
  avgKills: number
  avgDeaths: number
  avgAssists: number
  kda: number
  avgCsPerMin: number
  avgDamagePerMin: number
  killParticipation: number
  avgVisionScore: number
  consistency: number
  currentStreak: { type: 'win' | 'loss'; count: number }
  roleBreakdown: Array<{ role: Role; games: number; winRate: number }>
  championBreakdown: Array<{
    championId: string
    championName: string
    games: number
    winRate: number
    kda: number
  }>
  trend: Array<{ index: number; result: 'W' | 'L'; kills: number; deaths: number; assists: number; csPerMin: number; damage: number; minute: number }>
}

export interface AnalystReport {
  generatedAt: string
  sampleSize: number
  summary: string
  grade: string
  headline: string
  strengths: Array<{ title: string; detail: string }>
  focusAreas: Array<{ title: string; detail: string; drill: string }>
  championPicks: Array<{ champion: string; verdict: string; reason: string }>
  trendNarrative: string
}

export interface SimulationDraft {
  phase: 'IDLE' | 'BAN_PHASE' | 'PICK_PHASE' | 'COMPLETE'
  role: Role
  timer: number
  bans: Array<{ team: 'blue' | 'red'; championId: string; championName: string }>
  allies: Array<{ slot: number; championId: string | null; championName: string | null; displayName: string }>
  enemies: Array<{ slot: number; championId: string | null; championName: string | null; displayName: string }>
  enemyPicksVisible: boolean
}


export interface RegisterInput {
  username: string
  displayName: string
  email?: string
  password: string
}

export interface LoginInput {
  identifier: string
  password: string
}

export interface LinkRiotAccountInput {
  gameName: string
  tagLine: string
  region: Region
  demo?: boolean
}

export interface UpdateProfileInput {
  displayName?: string
  bio?: string
  avatar?: string
  banner?: string
  status?: PresenceStatus
  customStatus?: string
  favoriteChampions?: string[]
  preferredRoles?: Role[]
  privacy?: Partial<UserProfile['privacy']>
  preferences?: Partial<UserPreferences>
}

export interface DiagResult {
  ok: boolean
  error?: string
  detail?: string
}

export interface VoiceParticipant {
  userId: string
  displayName: string
  avatarUrl: string | null
}

export interface VoiceJoinResult {
  channelId: string
  participants: VoiceParticipant[]
}

export type VoiceSignalType = 'offer' | 'answer' | 'candidate'

export interface VoiceSignalInput {
  communityId: string
  channelId: string
  toUserId: string
  signalType: VoiceSignalType
  data: unknown
}

export interface RunePresetInput {
  id?: string
  championId: string
  role: Role
  name: string
  primaryTree: string
  secondaryTree: string
  primarySelections: string[]
  secondarySelections: string[]
  shards: string[]
  summonerSpells: string[]
  isFavorite?: boolean
}

export interface SyncResult {
  added: number
  lastSyncedAt: string
}

export interface AppInfo {
  version: string
  platform: string
  packaged: boolean
  riotApiConfigured: boolean
  aiConfigured: boolean
  backendUrl: string
  googleConfigured: boolean
}

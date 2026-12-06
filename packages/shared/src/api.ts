import type {
  AnalystReport,
  AppInfo,
  AuthSession,
  BridgeState,
  ChampionPerformance,
  Channel,
  ChatConversation,
  DiagnosticEvent,
  ChannelInvite,
  CommunityBan,
  AuditEntry,
  ChannelInviteCreated,
  ChannelWebhook,
  ChannelWebhookCreated,
  Friend,
  FriendRequest,
  LinkRiotAccountInput,
  LcuActionResult,
  LcuAutomationConfig,
  LcuAutomationState,
  LcuManualAction,
  LcuSnapshot,
  Match,
  Message,
  MessageAttachment,
  RiotAccount,
  RunePreset,
  RunePresetInput,
  UpdateProfileInput,
  VoiceJoinResult,
  VoiceParticipant,
  VoiceSignalInput,
  UserProfile,
} from './types'
import type {
  BackendBootstrap,
  ChampionInsight,
  CommunityCreateInput,
  CommunityDetail,
  ConversationListItem,
  GameDataBootstrap,
  MessagePage,
  RealtimeStatus,
  ServerConfig,
  SessionInfo,
  UserSearchResult,
} from './server-api'
export interface AppBootstrap {
  session: AuthSession | null
  bridge: BridgeState
  stats: {
    friendsOnline: number
    unreadMessages: number
    lastSyncAt: string | null
  }
  server: ServerConfig | null
}

export interface RiftPilotApi {
  app: {
    info(): Promise<AppInfo>
    bootstrap(): Promise<AppBootstrap>
    serverConfig(): Promise<ServerConfig>
    serverHealth(): Promise<{ ok: boolean; latencyMs: number; error: string | null }>
    openExternal(url: string): Promise<void>
  }
  cache: {
    available(): Promise<boolean>
    load(userId: string): Promise<string | null>
    save(userId: string, payload: string): Promise<boolean>
    clear(userId?: string): Promise<void>
  }
  auth: {
    googleSignIn(): Promise<AuthSession>
    restore(): Promise<AuthSession | null>
    logout(allDevices?: boolean): Promise<void>
    updateProfile(input: UpdateProfileInput): Promise<UserProfile>
    uploadAvatar(input: { data: string; contentType: 'image/png' | 'image/jpeg' | 'image/webp' }): Promise<UserProfile>
    deleteAccount(): Promise<void>
    sessions(): Promise<SessionInfo[]>
    revokeSession(sessionId: string): Promise<void>
    backendBootstrap(): Promise<BackendBootstrap>
    onExpired(listener: () => void): () => void
  }
  lcu: {
    snapshot(): Promise<LcuSnapshot>
    automation(): Promise<LcuAutomationState>
    updateAutomation(patch: Partial<LcuAutomationConfig>): Promise<LcuAutomationState>
    action(action: LcuManualAction): Promise<LcuActionResult>
    onAutomation(listener: (state: LcuAutomationState) => void): () => void
  }
  riot: {
    accounts(): Promise<{ accounts: RiotAccount[]; activeAccountId: string | null; riotEnabled: boolean }>
    link(input: LinkRiotAccountInput): Promise<RiotAccount>
    remove(accountId: string): Promise<void>
    setActive(accountId: string): Promise<RiotAccount>
    sync(accountId: string): Promise<{ added: number; account: RiotAccount }>
    matches(accountId: string, limit?: number, offset?: number): Promise<{ matches: Match[]; hasMore: boolean }>
    match(matchId: string): Promise<Match>
    championPerformance(accountId: string): Promise<ChampionPerformance[]>
    championInsights(accountId: string, championId: string): Promise<ChampionInsight>
    status(): Promise<{ enabled: boolean; ownershipVerification: string; ownershipDetail: string }>
  }
  bridge: {
    state(): Promise<BridgeState>
    refresh(): Promise<BridgeState>
    events(limit?: number): Promise<DiagnosticEvent[]>
    diagnostics(): Promise<string>
    copyDiagnostics(): Promise<void>
    subscribe(listener: (state: BridgeState) => void): () => void
  }
  realtime: {
    status(): Promise<RealtimeStatus>
    subscribe(listener: (event: unknown) => void): () => void
    subscribeStatus(listener: (status: RealtimeStatus) => void): () => void
    reconnect(): Promise<void>
  }
  social: {
    friends(): Promise<Friend[]>
    requests(): Promise<FriendRequest[]>
    outgoingRequests(): Promise<FriendRequest[]>
    searchUsers(query: string): Promise<UserSearchResult[]>
    addFriend(input: { handle?: string; userId?: string }): Promise<unknown>
    acceptRequest(requestId: string): Promise<unknown>
    declineRequest(requestId: string): Promise<void>
    cancelRequest(requestId: string): Promise<void>
    removeFriend(friendId: string): Promise<void>
    blockUser(userId: string): Promise<void>
    unblockUser(userId: string): Promise<void>
    allConversations(): Promise<ConversationListItem[]>
    directMessages(): Promise<ConversationListItem[]>
    directConversation(userId: string): Promise<ChatConversation>
    conversation(conversationId: string): Promise<ChatConversation>
    channelConversation(channelId: string): Promise<ChatConversation>
    messages(conversationId: string, before?: string, limit?: number): Promise<MessagePage>
    sendMessage(conversationId: string, body: string, clientNonce?: string, attachments?: MessageAttachment[], extra?: { replyToId?: string; expiresInSeconds?: number; stickerId?: string }): Promise<Message>
    searchMessages(conversationId: string, query: string): Promise<Message[]>
    toggleReaction(messageId: string, emoji: string): Promise<Message>
    pinMessage(messageId: string): Promise<Message>
    unpinMessage(messageId: string): Promise<Message>
    typing(conversationId: string): Promise<void>
    uploadAttachment(input: { data: string; contentType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' }): Promise<MessageAttachment>
    editMessage(messageId: string, body: string): Promise<Message>
    deleteMessage(messageId: string): Promise<void>
    markRead(conversationId: string): Promise<void>
    communities(): Promise<CommunityDetail[]>
    community(communityId: string): Promise<CommunityDetail>
    joinCommunity(communityId: string): Promise<CommunityDetail>
    leaveCommunity(communityId: string): Promise<void>
    createCommunity(input: CommunityCreateInput): Promise<CommunityDetail>
    createChannel(communityId: string, input: { name: string; topic?: string; kind?: 'text' | 'announcement' | 'voice'; private?: boolean; badge?: string; badgeColor?: string }): Promise<Channel>
    updateChannel(communityId: string, channelId: string, input: { name?: string; topic?: string; private?: boolean; badge?: string; badgeColor?: string }): Promise<Channel>
    uploadChannelIcon(communityId: string, channelId: string, input: { data: string; contentType: 'image/png' | 'image/jpeg' | 'image/webp' }): Promise<Channel>
    channelMembers(communityId: string, channelId: string): Promise<Array<{ userId: string; displayName: string; handle: string; avatarUrl: string | null }>>
    addChannelMember(communityId: string, channelId: string, userId: string): Promise<void>
    removeChannelMember(communityId: string, channelId: string, userId: string): Promise<void>
    webhooks(communityId: string, channelId: string): Promise<ChannelWebhook[]>
    createWebhook(communityId: string, channelId: string, name: string): Promise<ChannelWebhookCreated>
    deleteWebhook(communityId: string, channelId: string, webhookId: string): Promise<void>
    invites(communityId: string, channelId: string): Promise<ChannelInvite[]>
    createInvite(communityId: string, channelId: string, input: { email?: string; maxUses?: number; expiresInHours?: number }): Promise<ChannelInviteCreated>
    revokeInvite(communityId: string, channelId: string, inviteId: string): Promise<void>
    acceptInvite(token: string): Promise<{ communityId: string; channelId: string | null }>
    bans(communityId: string): Promise<CommunityBan[]>
    banMember(communityId: string, userId: string, input: { reason: string; expiresInHours?: number }): Promise<void>
    unbanMember(communityId: string, userId: string): Promise<void>
    audit(communityId: string): Promise<AuditEntry[]>
    deleteChannel(communityId: string, channelId: string): Promise<void>
    communityMembers(communityId: string): Promise<Array<{ id: string; displayName: string; handle: string; role: string; status: string; avatarUrl: string | null }>>
    unreadCount(): Promise<number>
  }
  analysis: {
    report(accountId: string, style?: 'concise' | 'detailed'): Promise<AnalystReport>
    ask(accountId: string, question: string): Promise<{ answer: string }>
  }
  presets: {
    list(): Promise<RunePreset[]>
    save(input: RunePresetInput): Promise<RunePreset>
    remove(presetId: string): Promise<void>
  }
  gameData: {
    bootstrap(): Promise<GameDataBootstrap>
  }
  voice: {
    participants(communityId: string, channelId: string): Promise<VoiceParticipant[]>
    join(communityId: string, channelId: string): Promise<VoiceJoinResult>
    leave(communityId: string, channelId: string): Promise<void>
    heartbeat(communityId: string, channelId: string): Promise<void>
    signal(input: VoiceSignalInput): Promise<void>
  }
  notifications: {
    show(input: { title: string; body: string; target: string; silent?: boolean }): Promise<void>
    onClick(listener: (target: string) => void): () => void
  }
  invites: {
    onToken(listener: (token: string) => void): () => void
  }
  clipboard: {
    writeText(text: string): Promise<void>
  }
  window: {
    minimize(): Promise<void>
    toggleMaximize(): Promise<void>
    close(): Promise<void>
  }
}


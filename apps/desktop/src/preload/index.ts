import { contextBridge, ipcRenderer } from 'electron'
import type { RiftPilotApi } from '@shared/api'
import type { BridgeState, LcuAutomationState } from '@shared/types'
import type { RealtimeStatus } from '@shared/server-api'

const invoke = <T>(channel: string, payload?: unknown): Promise<T> =>
  payload === undefined ? ipcRenderer.invoke(channel) : ipcRenderer.invoke(channel, payload)

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: RiftPilotApi = {
  app: {
    info: () => invoke('app:info'),
    bootstrap: () => invoke('app:bootstrap'),
    serverConfig: () => invoke('app:server-config'),
    serverHealth: () => invoke('app:server-health'),
    openExternal: (url) => invoke('app:open-external', { url }),
  },
  cache: {
    available: () => invoke('cache:available'),
    load: (userId) => invoke('cache:load', { userId }),
    save: (userId, payload) => invoke('cache:save', { userId, payload }),
    clear: (userId) => invoke('cache:clear', userId === undefined ? undefined : { userId }),
  },
  auth: {
    googleSignIn: () => invoke('auth:google'),
    restore: () => invoke('auth:restore'),
    logout: (allDevices) => invoke('auth:logout', { allDevices }),
    updateProfile: (input) => invoke('auth:update-profile', input),
    uploadAvatar: (input) => invoke('auth:upload-avatar', input),
    deleteAccount: () => invoke('auth:delete-account'),
    sessions: () => invoke('auth:sessions'),
    revokeSession: (sessionId) => invoke('auth:revoke-session', { sessionId }),
    backendBootstrap: () => invoke('auth:backend-bootstrap'),
    onExpired: (listener) => subscribe('auth:expired', listener),
  },
  lcu: {
    snapshot: () => invoke('lcu:snapshot'),
    automation: () => invoke('lcu:automation'),
    updateAutomation: (patch) => invoke('lcu:automation-update', patch),
    action: (action) => invoke('lcu:action', action),
    onAutomation: (listener) => subscribe<LcuAutomationState>('lcu:automation', listener),
  },
  riot: {
    accounts: () => invoke('riot:accounts'),
    link: (input) => invoke('riot:link', input),
    remove: (accountId) => invoke('riot:remove', { accountId }),
    setActive: (accountId) => invoke('riot:set-active', { accountId }),
    sync: (accountId) => invoke('riot:sync', { accountId }),
    matches: (accountId, limit, offset) => invoke('riot:matches', { accountId, limit, offset }),
    match: (matchId) => invoke('riot:match', { matchId }),
    championPerformance: (accountId) => invoke('riot:champion-performance', { accountId }),
    championInsights: (accountId, championId) => invoke('riot:champion-insights', { accountId, championId }),
    status: () => invoke('riot:status'),
  },
  bridge: {
    state: () => invoke('bridge:state'),
    refresh: () => invoke('bridge:refresh'),
    events: (limit) => invoke('bridge:events', { limit }),
    diagnostics: () => invoke('bridge:diagnostics'),
    copyDiagnostics: () => invoke('bridge:copy-diagnostics'),
    subscribe: (listener) => subscribe<BridgeState>('bridge:state', listener),
  },
  realtime: {
    status: () => invoke('realtime:status'),
    subscribe: (listener) => subscribe<unknown>('realtime:event', listener),
    subscribeStatus: (listener) => subscribe<RealtimeStatus>('realtime:status', listener),
    reconnect: () => invoke('realtime:reconnect'),
  },
  social: {
    friends: () => invoke('social:friends'),
    requests: () => invoke('social:requests'),
    outgoingRequests: () => invoke('social:outgoing-requests'),
    searchUsers: (query) => invoke('social:search-users', { query }),
    addFriend: (input) => invoke('social:add-friend', input),
    acceptRequest: (requestId) => invoke('social:accept-request', { requestId }),
    declineRequest: (requestId) => invoke('social:decline-request', { requestId }),
    cancelRequest: (requestId) => invoke('social:cancel-request', { requestId }),
    removeFriend: (friendId) => invoke('social:remove-friend', { friendId }),
    blockUser: (userId) => invoke('social:block-user', { friendId: userId }),
    unblockUser: (userId) => invoke('social:unblock-user', { friendId: userId }),
    allConversations: () => invoke('social:conversations'),
    directMessages: () => invoke('social:dms'),
    directConversation: (userId) => invoke('social:direct-conversation', { userId }),
    conversation: (conversationId) => invoke('social:conversation', { conversationId }),
    channelConversation: (channelId) => invoke('social:channel-conversation', { channelId }),
    messages: (conversationId, before, limit) => invoke('social:messages', { conversationId, before, limit }),
    sendMessage: (conversationId, body, clientNonce, attachments, extra) => invoke('social:send-message', { conversationId, body, clientNonce, attachments, ...extra }),
    searchMessages: (conversationId, query) => invoke('social:search-messages', { conversationId, query }),
    toggleReaction: (messageId, emoji) => invoke('social:toggle-reaction', { messageId, emoji }),
    pinMessage: (messageId) => invoke('social:pin-message', { messageId, pinned: true }),
    unpinMessage: (messageId) => invoke('social:pin-message', { messageId, pinned: false }),
    typing: (conversationId) => invoke('social:typing', { conversationId }),
    uploadAttachment: (input) => invoke('social:upload-attachment', input),
    editMessage: (messageId, body) => invoke('social:edit-message', { messageId, body }),
    deleteMessage: (messageId) => invoke('social:delete-message', { messageId }),
    markRead: (conversationId) => invoke('social:mark-read', { conversationId }),
    communities: () => invoke('social:communities'),
    community: (communityId) => invoke('social:community', { communityId }),
    joinCommunity: (communityId) => invoke('social:join-community', { communityId }),
    leaveCommunity: (communityId) => invoke('social:leave-community', { communityId }),
    createCommunity: (input) => invoke('social:create-community', input),
    createChannel: (communityId, input) => invoke('social:create-channel', { communityId, ...input }),
    updateChannel: (communityId, channelId, input) => invoke('social:update-channel', { communityId, channelId, ...input }),
    uploadChannelIcon: (communityId, channelId, input) => invoke('social:upload-channel-icon', { communityId, channelId, ...input }),
    channelMembers: (communityId, channelId) => invoke('social:channel-members', { communityId, channelId }),
    addChannelMember: (communityId, channelId, userId) => invoke('social:add-channel-member', { communityId, channelId, userId }),
    removeChannelMember: (communityId, channelId, userId) => invoke('social:remove-channel-member', { communityId, channelId, userId }),
    webhooks: (communityId, channelId) => invoke('social:webhooks', { communityId, channelId }),
    createWebhook: (communityId, channelId, name) => invoke('social:create-webhook', { communityId, channelId, name }),
    deleteWebhook: (communityId, channelId, webhookId) => invoke('social:delete-webhook', { communityId, channelId, webhookId }),
    invites: (communityId, channelId) => invoke('social:invites', { communityId, channelId }),
    createInvite: (communityId, channelId, input) => invoke('social:create-invite', { communityId, channelId, ...input }),
    revokeInvite: (communityId, channelId, inviteId) => invoke('social:revoke-invite', { communityId, channelId, inviteId }),
    acceptInvite: (token) => invoke('social:accept-invite', { token }),
    deleteChannel: (communityId, channelId) => invoke('social:delete-channel', { communityId, channelId }),
    communityMembers: (communityId) => invoke('social:community-members', { communityId }),
    bans: (communityId) => invoke('social:bans', { communityId }),
    banMember: (communityId, userId, input) => invoke('social:ban-member', { communityId, userId, ...input }),
    unbanMember: (communityId, userId) => invoke('social:unban-member', { communityId, userId }),
    audit: (communityId) => invoke('social:audit', { communityId }),
    unreadCount: () => invoke('social:unread-count'),
  },
  analysis: {
    report: (accountId, style) => invoke('analysis:report', { accountId, style }),
    ask: (accountId, question) => invoke('analysis:ask', { accountId, question }),
  },
  presets: {
    list: () => invoke('presets:list'),
    save: (input) => invoke('presets:save', input),
    remove: (presetId) => invoke('presets:remove', { presetId }),
  },
  gameData: {
    bootstrap: () => invoke('game-data:bootstrap'),
  },
  voice: {
    participants: (communityId, channelId) => invoke('voice:participants', { communityId, channelId }),
    join: (communityId, channelId) => invoke('voice:join', { communityId, channelId }),
    leave: (communityId, channelId) => invoke('voice:leave', { communityId, channelId }),
    heartbeat: (communityId, channelId) => invoke('voice:heartbeat', { communityId, channelId }),
    signal: (input) => invoke('voice:signal', input),
  },
  notifications: {
    show: (input) => invoke('notifications:show', input),
    onClick: (listener) => subscribe<string>('notifications:clicked', listener),
  },
  invites: {
    onToken: (listener) => subscribe<string>('invites:token', listener),
  },
  clipboard: {
    writeText: (text) => invoke('clipboard:write', { text }),
  },
  window: {
    minimize: () => invoke('window:minimize'),
    toggleMaximize: () => invoke('window:toggle-maximize'),
    close: () => invoke('window:close'),
  },
}

contextBridge.exposeInMainWorld('riftpilot', api)

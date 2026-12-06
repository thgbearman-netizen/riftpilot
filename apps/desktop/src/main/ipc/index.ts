import { app, type BrowserWindow, clipboard, ipcMain, Notification, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type {
  AppBootstrap,
  AppInfo,
  AuthSession,
  BackendBootstrap,
  CommunityDetail,
  GameDataBootstrap,
  LcuAutomationConfig,
  LcuManualAction,
  MessagePage,
  ServerConfig,
} from '@riftpilot/shared'
import type { ServerClient } from '../server/client.ts'
import type { CacheStore } from '../server/cache-store.ts'
import { BackendError } from '../server/client.ts'
import type { GoogleOAuthClient } from '../server/oauth.ts'
import type { RealtimeClient } from '../server/realtime.ts'
import type { LocalBridge } from '../bridge/index.ts'
import { LcuService } from '../lcu/service.ts'
import { LcuAutomationService } from '../lcu/automation.ts'
import { log } from '../logger.ts'
import {
  accountIdSchema,
  avatarSchema,
  addFriendSchema,
  analysisAskSchema,
  analysisReportSchema,
  channelIdSchema,
  clipboardSchema,
  communityIdSchema,
  conversationIdSchema,
  createChannelSchema,
  createCommunitySchema,
  updateChannelSchema,
  channelIconSchema,
  searchMessagesSchema,
  reactionSchema,
  pinMessageSchema,
  typingSchema,
  channelMemberSchema,
  channelMemberTargetSchema,
  webhookSchema,
  banSchema,
  unbanSchema,
  createWebhookSchema,
  deleteWebhookSchema,
  createInviteSchema,
  revokeInviteSchema,
  acceptInviteSchema,
  deleteChannelSchema,
  deleteMessageSchema,
  directConversationSchema,
  editMessageSchema,
  eventsLimitSchema,
  friendIdSchema,
  logoutSchema,
  markReadSchema,
  matchIdSchema,
  matchesSchema,
  messagesSchema,
  openExternalSchema,
  presetIdSchema,
  presetInputSchema,
  requestIdSchema,
  riotLinkSchema,
  searchUsersSchema,
  sendMessageSchema,
  uploadAttachmentSchema,
  sessionIdSchema,
  updateProfileSchema,
  notificationSchema,
  voiceChannelSchema,
  voiceSignalSchema,
} from './schemas.ts'

interface Dependencies {
  serverClient: ServerClient
  oauth: GoogleOAuthClient
  realtime: RealtimeClient
  bridge: LocalBridge
  cacheStore: CacheStore
  getWindow: () => BrowserWindow | null
  appVersion: string
  packaged: boolean
}

function sessionFromBackend(bootstrap: BackendBootstrap): AuthSession {
  const current = bootstrap.sessions.find((session) => session.current) ?? bootstrap.sessions[0]
  return {
    user: bootstrap.user,
    riotAccounts: bootstrap.riotAccounts,
    activeRiotAccountId: bootstrap.activeRiotAccountId,
    expiresAt: current?.expiresAt ?? new Date(Date.now() + 86_400_000).toISOString(),
  }
}

export function registerIpcHandlers(deps: Dependencies): void {
  const { serverClient, oauth, realtime, bridge, cacheStore, getWindow, appVersion, packaged } = deps
  const lcu = new LcuService()
  let gameDataCache: { data: GameDataBootstrap; expiresAt: number } | null = null

  const send = (channel: string, payload: unknown) => {
    const window = getWindow()
    if (window && !window.isDestroyed()) window.webContents.send(channel, payload)
  }

  const automation = new LcuAutomationService(lcu, app.getPath('userData'), log, (state) => send('lcu:automation', state))
  automation.start()
  app.once('before-quit', () => automation.stop())

  const lcuAutomationPatchSchema = z.object({
    enabled: z.boolean().optional(),
    autoAccept: z.boolean().optional(),
    autoPick: z.boolean().optional(),
    autoBan: z.boolean().optional(),
    autoQueue: z.boolean().optional(),
    autoRunes: z.boolean().optional(),
    afkGuard: z.boolean().optional(),
    afkIntervalMs: z.number().int().min(1000).max(120000).optional(),
    afkClickX: z.number().int().min(0).max(10000).optional(),
    afkClickY: z.number().int().min(0).max(10000).optional(),
    autoExit: z.boolean().optional(),
    exitOnWin: z.boolean().optional(),
    exitOnLoss: z.boolean().optional(),
    queueId: z.number().int().min(0).max(9999).optional(),
    pickChampionIds: z.array(z.number().int().positive()).max(10).optional(),
    banChampionIds: z.array(z.number().int().positive()).max(10).optional(),
    runeOverrides: z.record(z.string(), z.object({ primaryStyleId: z.number().int().positive(), subStyleId: z.number().int().positive(), selectedPerkIds: z.array(z.number().int().positive()).length(9) })).optional(),
    acceptDelayMs: z.number().int().min(0).max(10000).optional(),
    actionDelayMs: z.number().int().min(0).max(10000).optional(),
    exitDelayMs: z.number().int().min(0).max(60000).optional(),
  }).strict()
  const lcuManualActionSchema = z.discriminatedUnion('type', [
    z.object({ type: z.literal('accept-ready-check') }),
    z.object({ type: z.literal('pick'), championId: z.number().int().positive() }),
    z.object({ type: z.literal('ban'), championId: z.number().int().positive() }),
    z.object({ type: z.literal('apply-runes'), championId: z.number().int().positive() }),
    z.object({ type: z.literal('afk-nudge') }),
    z.object({ type: z.literal('queue'), queueId: z.number().int().min(0).max(9999) }),
    z.object({ type: z.literal('leave-lobby') }),
    z.object({ type: z.literal('start-custom') }),
    z.object({ type: z.literal('close-game') }),
  ])

  const trusted = (event: Electron.IpcMainInvokeEvent): void => {
    const window = getWindow()
    if (!window || event.sender.id !== window.webContents.id) throw new Error('Untrusted IPC sender.')
    const url = event.senderFrame?.url ?? ''
    const devUrl = process.env.ELECTRON_RENDERER_URL ?? ''
    if (!(devUrl && url.startsWith(devUrl)) && !url.startsWith('file://')) {
      throw new Error('Untrusted IPC frame.')
    }
  }

  const authError = (error: unknown): Error => {
    if (error instanceof BackendError) {
      if (error.status === 401 || error.code === 'session_revoked' || error.code === 'invalid_access_token') {
        void serverClient.clearSession(false)
        realtime.stop()
        send('auth:expired', { code: error.code })
      }
      return new Error(error.message)
    }
    return error instanceof Error ? error : new Error('Something went wrong.')
  }

  const handle = <T>(channel: string, handler: (payload: unknown) => Promise<T> | T): void => {
    ipcMain.handle(channel, async (event, payload) => {
      trusted(event)
      try {
        return await handler(payload)
      } catch (error) {
        throw authError(error)
      }
    })
  }

  const fetchBootstrap = async (): Promise<BackendBootstrap> => {
    return serverClient.request<BackendBootstrap>('/v1/bootstrap')
  }

  const startSessionServices = async (): Promise<void> => {
    realtime.start()
    await bridge.refresh()
  }

  const cacheUserSchema = z.object({ userId: z.string().uuid() })
  const cacheSaveSchema = z.object({ userId: z.string().uuid(), payload: z.string().max(4_000_000) })
  handle('cache:available', async () => cacheStore.isAvailable())
  handle('cache:load', async (payload) => cacheStore.load(cacheUserSchema.parse(payload).userId))
  handle('cache:save', async (payload) => { const input = cacheSaveSchema.parse(payload); return cacheStore.save(input.userId, input.payload) })
  handle('cache:clear', async (payload) => { if (payload === undefined || payload === null) { cacheStore.clear(); return true } cacheStore.clear(cacheUserSchema.parse(payload).userId); return true })

  handle('app:info', async (): Promise<AppInfo> => {
    let config: ServerConfig | null = null
    try {
      config = await serverClient.serverConfigOrFetch()
      serverClient.apply(config)
    } catch {
      config = serverClient.currentServerConfig
    }
    return {
      version: appVersion,
      platform: process.platform,
      packaged,
      riotApiConfigured: Boolean(config?.riotEnabled),
      aiConfigured: false,
      backendUrl: serverClient.baseUrl,
      googleConfigured: Boolean(config?.googleEnabled),
    }
  })

  handle('app:bootstrap', async (): Promise<AppBootstrap> => {
    let config: ServerConfig | null = null
    try {
      config = await serverClient.serverConfigOrFetch(true)
      serverClient.apply(config)
    } catch {
      config = serverClient.currentServerConfig
    }

    let backendBootstrap: BackendBootstrap | null = null
    try {
      if (!serverClient.hasSession && serverClient.hasStoredSession()) {
        const restored = await serverClient.restore()
        if (!restored) backendBootstrap = null
      }
      if (serverClient.hasSession) {
        backendBootstrap = await fetchBootstrap()
        await startSessionServices()
      }
    } catch {
      backendBootstrap = null
    }

    await bridge.refresh()
    const session = backendBootstrap ? sessionFromBackend(backendBootstrap) : null
    return {
      session,
      bridge: bridge.state(),
      stats: {
        friendsOnline: backendBootstrap?.onlineFriends ?? 0,
        unreadMessages: backendBootstrap?.unreadMessages ?? 0,
        lastSyncAt: backendBootstrap?.riotAccounts.find((account) => account.isActive)?.lastSyncedAt ?? null,
      },
      server: config,
    }
  })

  handle('app:server-config', async () => {
    const config = await serverClient.serverConfigOrFetch(true)
    serverClient.apply(config)
    return config
  })

  handle('app:server-health', async () => {
    const health = await serverClient.health()
    return health
  })

  handle('app:open-external', async (payload) => {
    const { url } = openExternalSchema.parse(payload)
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') throw new Error('Only secure external links are allowed.')
    const allowlist = new Set([
      'leagueoflegends.com',
      'www.leagueoflegends.com',
      'support-leagueoflegends.riotgames.com',
      'www.riotgames.com',
      'op.gg',
      'www.op.gg',
      'discord.gg',
      'discord.com',
    ])
    if (!allowlist.has(parsed.hostname)) throw new Error('That external host is not allowed.')
    await shell.openExternal(parsed.toString())
  })

  handle('auth:google', async (): Promise<AuthSession> => {
    await oauth.signIn()
    const backendBootstrap = await fetchBootstrap()
    await startSessionServices()
    return sessionFromBackend(backendBootstrap)
  })

  handle('auth:restore', async (): Promise<AuthSession | null> => {
    const restored = serverClient.hasSession || (await serverClient.restore())
    if (!restored) return null
    const backendBootstrap = await fetchBootstrap()
    await startSessionServices()
    return sessionFromBackend(backendBootstrap)
  })

  handle('auth:logout', async (payload) => {
    const { allDevices } = logoutSchema.parse(payload ?? {})
    await serverClient.clearSession(true, Boolean(allDevices))
    realtime.stop()
    await bridge.refresh()
  })

  handle('auth:update-profile', async (payload) => {
    const input = updateProfileSchema.parse(payload)
    return serverClient.request('/v1/me', { method: 'PATCH', body: input })
  })

  handle('auth:upload-avatar', async (payload) => {
    const input = avatarSchema.parse(payload)
    return serverClient.request('/v1/me/avatar', { method: 'PUT', body: input })
  })

  handle('auth:delete-account', async () => {
    await serverClient.request('/v1/me', { method: 'DELETE' })
    realtime.stop()
    await serverClient.clearSession(false)
    await bridge.refresh()
  })

  handle('auth:sessions', async () => serverClient.request('/v1/auth/sessions'))

  handle('auth:revoke-session', async (payload) => {
    const { sessionId } = sessionIdSchema.parse(payload)
    await serverClient.request(`/v1/auth/sessions/${sessionId}`, { method: 'DELETE' })
  })

  handle('auth:backend-bootstrap', async () => fetchBootstrap())

  handle('riot:accounts', async () => serverClient.request('/v1/riot/accounts'))

  handle('riot:link', async (payload) => {
    const input = riotLinkSchema.parse(payload)
    return serverClient.request('/v1/riot/accounts/link', { method: 'POST', body: input })
  })

  handle('riot:remove', async (payload) => {
    const { accountId } = accountIdSchema.parse(payload)
    await serverClient.request(`/v1/riot/accounts/${accountId}`, { method: 'DELETE' })
  })

  handle('riot:set-active', async (payload) => {
    const { accountId } = accountIdSchema.parse(payload)
    return serverClient.request(`/v1/riot/accounts/${accountId}/activate`, { method: 'POST' })
  })

  handle('riot:sync', async (payload) => {
    const { accountId } = accountIdSchema.parse(payload)
    try {
      const result = await serverClient.request<{ added: number; account: unknown }>(`/v1/riot/accounts/${accountId}/sync`, { method: 'POST' })
      bridge.noteSync()
      return result
    } catch (error) {
      bridge.noteError(error instanceof Error ? error.message : 'Riot sync failed.')
      throw error
    }
  })

  handle('riot:matches', async (payload) => {
    const input = matchesSchema.parse(payload)
    const params = new URLSearchParams()
    if (input.limit) params.set('limit', String(input.limit))
    if (input.offset) params.set('offset', String(input.offset))
    return serverClient.request(`/v1/riot/accounts/${input.accountId}/matches?${params.toString()}`)
  })

  handle('riot:match', async (payload) => {
    const { matchId } = matchIdSchema.parse(payload)
    return serverClient.request(`/v1/riot/matches/${encodeURIComponent(matchId)}`)
  })

  handle('riot:champion-performance', async (payload) => {
    const { accountId } = accountIdSchema.parse(payload)
    return serverClient.request(`/v1/riot/accounts/${accountId}/champion-performance`)
  })

  handle('riot:champion-insights', async (payload) => {
    const input = z.object({ accountId: z.string().uuid(), championId: z.string().min(1).max(40) }).parse(payload)
    return serverClient.request(`/v1/riot/accounts/${input.accountId}/champions/${encodeURIComponent(input.championId)}/insights`)
  })

  handle('riot:status', async () => serverClient.request('/v1/riot/status'))

  handle('bridge:state', async () => bridge.state())
  handle('bridge:refresh', async () => bridge.refresh())
  handle('bridge:events', async (payload) => {
    const { limit } = eventsLimitSchema.parse(payload ?? {})
    return bridge.getEvents(limit ?? 200)
  })
  handle('bridge:diagnostics', async () => bridge.diagnosticsText())
  handle('bridge:copy-diagnostics', async () => {
    clipboard.writeText(bridge.diagnosticsText())
  })

  handle('realtime:status', async () => realtime.status())
  handle('realtime:reconnect', async () => {
    await realtime.reconnect()
  })

  handle('social:friends', async () => {
    const result = await serverClient.request<{ friends: unknown[] }>('/v1/friends')
    return result.friends
  })
  handle('social:requests', async () => {
    const result = await serverClient.request<{ incoming: unknown[] }>('/v1/friends')
    return result.incoming
  })
  handle('social:outgoing-requests', async () => {
    const result = await serverClient.request<{ outgoing: unknown[] }>('/v1/friends')
    return result.outgoing
  })
  handle('social:search-users', async (payload) => {
    const { query } = searchUsersSchema.parse(payload)
    return serverClient.request(`/v1/users/search?q=${encodeURIComponent(query)}`)
  })
  handle('social:add-friend', async (payload) => {
    const input = addFriendSchema.parse(payload)
    return serverClient.request('/v1/friends/requests', { method: 'POST', body: input })
  })
  handle('social:accept-request', async (payload) => {
    const { requestId } = requestIdSchema.parse(payload)
    return serverClient.request(`/v1/friends/requests/${requestId}/accept`, { method: 'POST' })
  })
  handle('social:decline-request', async (payload) => {
    const { requestId } = requestIdSchema.parse(payload)
    await serverClient.request(`/v1/friends/requests/${requestId}/decline`, { method: 'POST' })
  })
  handle('social:cancel-request', async (payload) => {
    const { requestId } = requestIdSchema.parse(payload)
    await serverClient.request(`/v1/friends/requests/${requestId}`, { method: 'DELETE' })
  })
  handle('social:remove-friend', async (payload) => {
    const { friendId } = friendIdSchema.parse(payload)
    await serverClient.request(`/v1/friends/${friendId}`, { method: 'DELETE' })
  })
  handle('social:block-user', async (payload) => {
    const { friendId } = friendIdSchema.parse(payload)
    await serverClient.request(`/v1/blocks/${friendId}`, { method: 'POST' })
  })
  handle('social:unblock-user', async (payload) => {
    const { friendId } = friendIdSchema.parse(payload)
    await serverClient.request(`/v1/blocks/${friendId}`, { method: 'DELETE' })
  })
  handle('social:conversations', async () => {
    return serverClient.request('/v1/conversations')
  })
  handle('social:dms', async () => serverClient.request('/v1/conversations?kind=direct'))
  handle('social:direct-conversation', async (payload) => {
    const { userId } = directConversationSchema.parse(payload)
    return serverClient.request('/v1/conversations/direct', { method: 'POST', body: { userId } })
  })
  handle('social:conversation', async (payload) => {
    const { conversationId } = conversationIdSchema.parse(payload)
    return serverClient.request(`/v1/conversations/${conversationId}`)
  })
  handle('social:channel-conversation', async (payload) => {
    const { channelId } = channelIdSchema.parse(payload)
    return serverClient.request(`/v1/conversations/by-channel/${channelId}`)
  })
  handle('social:messages', async (payload) => {
    const input = messagesSchema.parse(payload)
    const params = new URLSearchParams()
    if (input.before) params.set('before', input.before)
    if (input.limit) params.set('limit', String(input.limit))
    return serverClient.request<MessagePage>(`/v1/conversations/${input.conversationId}/messages?${params.toString()}`)
  })
  handle('social:send-message', async (payload) => {
    const input = sendMessageSchema.parse(payload)
    const nonce = input.clientNonce ?? randomUUID().replaceAll('-', '')
    return serverClient.request(`/v1/conversations/${input.conversationId}/messages`, {
      method: 'POST',
      body: {
        body: input.body,
        clientNonce: nonce,
        ...(input.attachments?.length ? { attachments: input.attachments } : {}),
        ...(input.replyToId ? { replyToId: input.replyToId } : {}),
        ...(input.expiresInSeconds ? { expiresInSeconds: input.expiresInSeconds } : {}),
        ...(input.stickerId ? { stickerId: input.stickerId } : {}),
      },
    })
  })
  handle('social:upload-attachment', async (payload) => {
    const input = uploadAttachmentSchema.parse(payload)
    return serverClient.request('/v1/uploads/message', { method: 'POST', body: input })
  })
  handle('social:edit-message', async (payload) => {
    const input = editMessageSchema.parse(payload)
    return serverClient.request(`/v1/messages/${input.messageId}`, { method: 'PATCH', body: { body: input.body } })
  })
  handle('social:delete-message', async (payload) => {
    const { messageId } = deleteMessageSchema.parse(payload)
    await serverClient.request(`/v1/messages/${messageId}`, { method: 'DELETE' })
  })
  handle('social:mark-read', async (payload) => {
    const { conversationId } = markReadSchema.parse(payload)
    await serverClient.request(`/v1/conversations/${conversationId}/read`, { method: 'POST' })
  })
  handle('social:communities', async () => serverClient.request<CommunityDetail[]>('/v1/communities'))
  handle('social:community', async (payload) => {
    const { communityId } = communityIdSchema.parse(payload)
    return serverClient.request(`/v1/communities/${communityId}`)
  })
  handle('social:join-community', async (payload) => {
    const { communityId } = communityIdSchema.parse(payload)
    return serverClient.request(`/v1/communities/${communityId}/join`, { method: 'POST' })
  })
  handle('social:leave-community', async (payload) => {
    const { communityId } = communityIdSchema.parse(payload)
    await serverClient.request(`/v1/communities/${communityId}/leave`, { method: 'POST' })
  })
  handle('social:create-community', async (payload) => {
    const input = createCommunitySchema.parse(payload)
    return serverClient.request('/v1/communities', { method: 'POST', body: input })
  })
  handle('social:create-channel', async (payload) => {
    const input = createChannelSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels`, {
      method: 'POST',
      body: { name: input.name, topic: input.topic, kind: input.kind },
    })
  })
  handle('social:update-channel', async (payload) => {
    const input = updateChannelSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}`, {
      method: 'PATCH',
      body: { ...(input.name !== undefined ? { name: input.name } : {}), ...(input.topic !== undefined ? { topic: input.topic } : {}) },
    })
  })
  handle('social:upload-channel-icon', async (payload) => {
    const input = channelIconSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/icon`, { method: 'PUT', body: { data: input.data, contentType: input.contentType } })
  })
  handle('social:delete-channel', async (payload) => {
    const input = deleteChannelSchema.parse(payload)
    await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}`, { method: 'DELETE' })
  })
  handle('social:community-members', async (payload) => {
    const { communityId } = communityIdSchema.parse(payload)
    return serverClient.request(`/v1/communities/${communityId}/members`)
  })
  handle('social:unread-count', async () => {
    const result = await serverClient.request<{ count: number }>('/v1/conversations/unread-count')
    return result.count
  })

  handle('analysis:report', async (payload) => {
    const input = analysisReportSchema.parse(payload)
    const query = new URLSearchParams({ accountId: input.accountId })
    if (input.style) query.set('style', input.style)
    return serverClient.request(`/v1/analysis/report?${query.toString()}`)
  })
  handle('analysis:ask', async (payload) => {
    const input = analysisAskSchema.parse(payload)
    return serverClient.request('/v1/analysis/ask', { method: 'POST', body: input })
  })

  handle('presets:list', async () => serverClient.request('/v1/presets'))
  handle('presets:save', async (payload) => {
    const input = presetInputSchema.parse(payload)
    return serverClient.request('/v1/presets', { method: 'POST', body: input })
  })
  handle('presets:remove', async (payload) => {
    const { presetId } = presetIdSchema.parse(payload)
    await serverClient.request(`/v1/presets/${presetId}`, { method: 'DELETE' })
  })

  handle('game-data:bootstrap', async (): Promise<GameDataBootstrap> => {
    if (gameDataCache && gameDataCache.expiresAt > Date.now()) return gameDataCache.data
    const data = await serverClient.request<GameDataBootstrap>('/v1/game-data', { auth: false, retry: true })
    gameDataCache = { data, expiresAt: Date.now() + 12 * 60 * 60 * 1000 }
    return data
  })

  handle('voice:participants', async (payload) => {
    const input = voiceChannelSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/voice`)
  })
  handle('voice:join', async (payload) => {
    const input = voiceChannelSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/voice/join`, { method: 'POST' })
  })
  handle('voice:leave', async (payload) => {
    const input = voiceChannelSchema.parse(payload)
    await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/voice/leave`, { method: 'POST' })
  })
  handle('voice:heartbeat', async (payload) => {
    const input = voiceChannelSchema.parse(payload)
    await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/voice/heartbeat`, { method: 'POST' })
  })
  handle('voice:signal', async (payload) => {
    const input = voiceSignalSchema.parse(payload)
    await serverClient.request('/v1/voice/signal', { method: 'POST', body: input })
  })
  handle('social:search-messages', async (payload) => {
    const input = searchMessagesSchema.parse(payload)
    return serverClient.request(`/v1/conversations/${input.conversationId}/search?q=${encodeURIComponent(input.query)}`)
  })
  handle('social:toggle-reaction', async (payload) => {
    const input = reactionSchema.parse(payload)
    return serverClient.request(`/v1/messages/${input.messageId}/reactions`, { method: 'POST', body: { emoji: input.emoji } })
  })
  handle('social:pin-message', async (payload) => {
    const input = pinMessageSchema.parse(payload)
    return serverClient.request(`/v1/messages/${input.messageId}/${input.pinned ? 'pin' : 'unpin'}`, { method: 'POST' })
  })
  handle('social:typing', async (payload) => {
    const input = typingSchema.parse(payload)
    await serverClient.request(`/v1/conversations/${input.conversationId}/typing`, { method: 'POST' })
  })
  handle('social:channel-members', async (payload) => {
    const input = channelMemberSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/members`)
  })
  handle('social:add-channel-member', async (payload) => {
    const input = channelMemberTargetSchema.parse(payload)
    await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/members`, { method: 'POST', body: { userId: input.userId } })
  })
  handle('social:remove-channel-member', async (payload) => {
    const input = channelMemberTargetSchema.parse(payload)
    await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/members/${input.userId}`, { method: 'DELETE' })
  })
  handle('social:webhooks', async (payload) => {
    const input = webhookSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/webhooks`)
  })
  handle('social:create-webhook', async (payload) => {
    const input = createWebhookSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/webhooks`, { method: 'POST', body: { name: input.name } })
  })
  handle('social:delete-webhook', async (payload) => {
    const input = deleteWebhookSchema.parse(payload)
    await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/webhooks/${input.webhookId}`, { method: 'DELETE' })
  })
  handle('notifications:show', async (payload) => {
    const input = notificationSchema.parse(payload)
    if (!Notification.isSupported()) return
    const notification = new Notification({ title: input.title, body: input.body, silent: input.silent ?? true })
    notification.on('click', () => {
      const window = getWindow()
      window?.show()
      window?.focus()
      window?.webContents.send('notifications:clicked', input.target)
    })
    notification.show()
  })
  handle('social:invites', async (payload) => {
    const input = webhookSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/invites`)
  })
  handle('social:create-invite', async (payload) => {
    const input = createInviteSchema.parse(payload)
    return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/invites`, { method: 'POST', body: { ...(input.email ? { email: input.email } : {}), ...(input.maxUses ? { maxUses: input.maxUses } : {}), ...(input.expiresInHours ? { expiresInHours: input.expiresInHours } : {}) } })
  })
  handle('social:revoke-invite', async (payload) => {
    const input = revokeInviteSchema.parse(payload)
    await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/invites/${input.inviteId}`, { method: 'DELETE' })
  })
  handle('social:accept-invite', async (payload) => {
    const input = acceptInviteSchema.parse(payload)
    return serverClient.request(`/v1/invites/${input.token}/accept`, { method: 'POST' })
  })
  handle('social:bans', async (payload) => {
    const { communityId } = communityIdSchema.parse(payload)
    return serverClient.request(`/v1/communities/${communityId}/bans`)
  })
  handle('social:ban-member', async (payload) => {
    const input = banSchema.parse(payload)
    await serverClient.request(`/v1/communities/${input.communityId}/bans`, { method: 'POST', body: { userId: input.userId, reason: input.reason, ...(input.expiresInHours ? { expiresInHours: input.expiresInHours } : {}) } })
  })
  handle('social:unban-member', async (payload) => {
    const input = unbanSchema.parse(payload)
    await serverClient.request(`/v1/communities/${input.communityId}/bans/${input.userId}`, { method: 'DELETE' })
  })
  handle('social:audit', async (payload) => {
    const { communityId } = communityIdSchema.parse(payload)
    return serverClient.request(`/v1/communities/${communityId}/audit`)
  })
  handle('clipboard:write', async (payload) => {
    const { text } = clipboardSchema.parse(payload)
    clipboard.writeText(text)
  })

  handle('lcu:snapshot', async () => lcu.snapshot())
  handle('lcu:automation', async () => automation.getState())
  handle('lcu:automation-update', async (payload) => automation.updateConfig(lcuAutomationPatchSchema.parse(payload ?? {}) as Partial<LcuAutomationConfig>))
  handle('lcu:action', async (payload) => automation.runAction(lcuManualActionSchema.parse(payload) as LcuManualAction))

  handle('window:minimize', async () => getWindow()?.minimize())
  handle('window:toggle-maximize', async () => {
    const window = getWindow()
    if (!window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })
  handle('window:close', async () => getWindow()?.close())

  bridge.subscribe((state) => send('bridge:state', state))
  realtime.subscribeEvents((event) => send('realtime:event', event))
  realtime.subscribeStatus((status) => send('realtime:status', status))
  serverClient.events.on('auth-expired', () => send('auth:expired', { code: 'auth_expired' }))
  serverClient.events.on('signed-out', () => send('auth:expired', { code: 'signed_out' }))
}

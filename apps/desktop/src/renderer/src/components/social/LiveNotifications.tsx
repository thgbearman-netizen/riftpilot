import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import type { FriendRequest, Message } from '@shared/types'
import { useAppStore } from '../../store/app-store'
import { playNotificationCue } from '../../lib/notification-sound'

interface ConversationCacheItem {
  id: string
  kind: 'direct' | 'channel'
  participantName: string
  communityId: string | null
  channelId: string | null
}

interface RealtimeEnvelope {
  id?: number
  type?: string
  payload?: Record<string, unknown>
}

export function LiveNotifications() {
  const session = useAppStore((state) => state.session)
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const seenEventsRef = useRef<Set<number>>(new Set())

  useEffect(() => {
    seenEventsRef.current.clear()
  }, [session?.user.id])

  useEffect(() => window.riftpilot.notifications.onClick((target) => navigate(target)), [navigate])

  useEffect(() => {
    if (!session) return
    const preferences = session.user.preferences
    const unsubscribe = window.riftpilot.realtime.subscribe((raw) => {
      const event = raw as RealtimeEnvelope
      if (!event.type) return
      if (typeof event.id === 'number') {
        if (seenEventsRef.current.has(event.id)) return
        seenEventsRef.current.add(event.id)
        if (seenEventsRef.current.size > 500) {
          const oldest = seenEventsRef.current.values().next().value
          if (oldest !== undefined) seenEventsRef.current.delete(oldest)
        }
      }

      if (event.type === 'friend.request.created') {
        const request = event.payload?.request as FriendRequest | undefined
        if (!request) return
        if (preferences.notificationSound) void playNotificationCue(0.38)
        if (preferences.desktopNotifications) {
          void window.riftpilot.notifications.show({
            title: 'New friend request',
            body: `${request.displayName} wants to join your circle.`,
            target: `/friends?request=${encodeURIComponent(request.id)}`,
            silent: true,
          }).catch(() => undefined)
        }
        return
      }

      if (event.type !== 'message.created') return
      const message = event.payload?.message as Message | undefined
      if (!message || message.senderId === session.user.id) return
      const conversations = queryClient.getQueryData<ConversationCacheItem[]>(['dms']) ?? []
      const conversation = conversations.find((item) => item.id === message.conversationId)
      const viewingConversation = location.pathname.includes(message.conversationId)
        || Boolean(conversation?.channelId && location.pathname.includes(conversation.channelId))
      if (viewingConversation) return

      const mention = message.body.toLowerCase().includes(`@${session.user.username.toLowerCase()}`)
      if (preferences.mentionsOnly && !mention) return
      if (preferences.notificationSound) void playNotificationCue(0.38)

      if (!preferences.desktopNotifications) return
      const title = conversation?.kind === 'channel' ? `${message.senderName} in ${conversation.participantName}` : message.senderName
      const body = message.body || (message.stickerId ? 'Sent a sticker' : 'Sent an attachment')
      const base = conversation?.kind === 'channel' && conversation.communityId && conversation.channelId
        ? `/communities/${conversation.communityId}/${conversation.channelId}`
        : `/messages/${message.conversationId}`
      void window.riftpilot.notifications.show({ title, body, target: `${base}?message=${encodeURIComponent(message.id)}`, silent: true }).catch(() => undefined)
    })
    return unsubscribe
  }, [location.pathname, navigate, queryClient, session])

  return null
}

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Loader2 } from 'lucide-react'
import { MessageSquareDotIcon, RiftCheckIcon, RiftSettingsIcon, RiftUserPlusIcon } from '../rift/RiftIcons'
import { Avatar } from '../ui/Avatar'
import { Tooltip } from '../ui/Tooltip'
import type { FriendRequest } from '@shared/types'
import type { ConversationListItem } from '@shared/server-api'
import { useAppStore } from '../../store/app-store'
import { Button } from '../ui/Button'
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from '../ui/Dropdown'
import { getErrorMessage, relativeTime } from '../../lib/utils'
import { toast } from 'sonner'

function friendlyTime(value: string): string {
  try { return relativeTime(value) } catch { return '' }
}

export function NotificationCenter() {
  const session = useAppStore((state) => state.session)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'messages' | 'requests'>('all')
  const { data: conversations } = useQuery({
    queryKey: ['all-conversations'],
    queryFn: () => window.riftpilot.social.allConversations(),
    enabled: Boolean(session),
    refetchInterval: 20_000,
  })
  const { data: requests } = useQuery({
    queryKey: ['friend-requests'],
    queryFn: () => window.riftpilot.social.requests(),
    enabled: Boolean(session),
    refetchInterval: 20_000,
  })

  const unread = useMemo(() => (conversations ?? []).filter((conversation) => conversation.unread > 0), [conversations])
  const unreadMessages = unread.reduce((total, conversation) => total + conversation.unread, 0)
  const incoming = requests ?? []
  const activityCount = unreadMessages + incoming.length
  const badgeCount = unreadMessages
  const visibleConversations = filter === 'requests' ? [] : unread
  const visibleRequests = filter === 'messages' ? [] : incoming
  const visibleCount = filter === 'requests' ? incoming.length : filter === 'messages' ? unreadMessages : activityCount

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['all-conversations'] }),
      queryClient.invalidateQueries({ queryKey: ['unread-count'] }),
      queryClient.invalidateQueries({ queryKey: ['dms'] }),
      queryClient.invalidateQueries({ queryKey: ['friend-requests'] }),
    ])
  }

  const markRead = async (conversation: ConversationListItem) => {
    setBusy(conversation.id)
    try {
      await window.riftpilot.social.markRead(conversation.id)
      await refresh()
      if (conversation.kind === 'direct') void queryClient.invalidateQueries({ queryKey: ['conversation', conversation.id] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const markAllRead = async () => {
    setBusy('all')
    try {
      await Promise.all(unread.map((conversation) => window.riftpilot.social.markRead(conversation.id)))
      await refresh()
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const openConversation = async (conversation: ConversationListItem) => {
    setBusy(conversation.id)
    try {
      const page = await window.riftpilot.social.messages(conversation.id)
      const lastRead = conversation.lastReadAt ? new Date(conversation.lastReadAt).getTime() : 0
      const unreadMessages = page.messages.filter((message) => message.senderId !== session?.user.id && new Date(message.createdAt).getTime() > lastRead)
      const target = unreadMessages.at(-1) ?? page.messages.at(-1)
      await window.riftpilot.social.markRead(conversation.id)
      await refresh()
      const base = conversation.kind === 'channel' && conversation.communityId && conversation.channelId
        ? `/communities/${conversation.communityId}/${conversation.channelId}`
        : `/messages/${conversation.id}`
      setOpen(false)
      if (!target) {
        navigate(base)
        toast.info('That conversation has no readable message yet.')
        return
      }
      navigate(`${base}?message=${encodeURIComponent(target.id)}`)
    } catch (error) {
      toast.error(`That notification target is unavailable. ${getErrorMessage(error)}`)
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  const openRequest = (request: FriendRequest) => {
    setOpen(false)
    navigate(`/friends?request=${encodeURIComponent(request.id)}`)
  }

  return (
    <Dropdown open={open} onOpenChange={setOpen}>
      <Tooltip content={activityCount ? `Notifications · ${activityCount} unread` : 'Notifications'} side="bottom">
      <span className="notification-trigger-wrap">
      <DropdownTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={activityCount ? `Notifications, ${unreadMessages} unread${incoming.length ? `, ${incoming.length} request${incoming.length === 1 ? '' : 's'}` : ''}` : 'Notifications'}
          title="Notifications"
          className="notification-trigger relative text-ghost"
        >
          {activityCount ? <MessageSquareDotIcon size={18} className="text-[#ffb1a8]" /> : <MessageSquareDotIcon size={18} />}
        </Button>
      </DropdownTrigger>
      {badgeCount ? <span key={badgeCount} className="notification-badge">{badgeCount > 99 ? '99+' : badgeCount}</span> : null}
      </span>
      </Tooltip>
      <DropdownContent className="notification-panel w-[386px] p-0">
        <div className="notification-panel-head">
          <div>
            <div className="text-[11px] font-bold text-white">Notifications</div>
            <div className="mt-0.5 text-[9px] text-ghost">{activityCount ? `${unreadMessages} unread message${unreadMessages === 1 ? '' : 's'}${incoming.length ? ` · ${incoming.length} request${incoming.length === 1 ? '' : 's'}` : ''}` : 'No unread activity'}</div>
          </div>
          {unread.length ? <Tooltip content="Mark all as read"><Button variant="ghost" size="icon-sm" disabled={busy === 'all'} onClick={() => void markAllRead()} aria-label="Mark all as read">{busy === 'all' ? <Loader2 size={11} className="animate-spin" /> : <RiftCheckIcon size={14} />}</Button></Tooltip> : null}
        </div>
        <div className="notification-filter-row">
          {([
            ['all', 'All', activityCount],
            ['messages', 'Messages', unreadMessages],
            ['requests', 'Requests', incoming.length],
          ] as const).map(([id, label, count]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} className={`notification-filter ${filter === id ? 'is-active' : ''}`} aria-pressed={filter === id}>
              <span>{label}</span><span>{count}</span>
            </button>
          ))}
        </div>
        <div className="max-h-[420px] overflow-y-auto p-1.5 scrollbar-thin">
          {visibleConversations.map((conversation) => (
            <div key={conversation.id} className="notification-row flex items-stretch gap-1">
              <DropdownItem className="notification-row-main min-w-0 flex-1 items-start py-2" onSelect={() => void openConversation(conversation)}>
                {conversation.kind === 'channel' && conversation.iconUrl ? <img src={conversation.iconUrl} alt="" className="h-8 w-8 shrink-0 rounded-[7px] object-cover" /> : <Avatar name={conversation.participantName} color={conversation.avatar} avatarUrl={conversation.avatarUrl} status={conversation.kind === 'direct' ? conversation.status : undefined} size="sm" />}
                <span className="min-w-0 flex-1 text-left">
                  <span className="flex items-baseline gap-2"><span className="truncate text-[12px] font-semibold text-white">{conversation.participantName}</span><span className="ml-auto shrink-0 text-[9px] text-ghost">{friendlyTime(conversation.lastMessageAt)}</span></span>
                  <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-[#aeb6c9]">{conversation.lastMessage || 'New message'}</span>
                  <span className="notification-row-foot"><span className="notification-source">{conversation.kind === 'channel' ? conversation.subtitle : 'Direct message'}</span><span className="notification-unread">{conversation.unread} unread</span><ChevronRight size={12} strokeWidth={1.75} /></span>
                </span>
              </DropdownItem>
              <Tooltip content="Mark read"><Button variant="ghost" size="icon-sm" disabled={busy === conversation.id} onClick={() => void markRead(conversation)} aria-label={`Mark ${conversation.participantName} read`} className="my-1">{busy === conversation.id ? <Loader2 size={11} className="animate-spin" /> : <RiftCheckIcon size={14} />}</Button></Tooltip>
            </div>
          ))}
          {visibleRequests.map((request) => (
            <DropdownItem key={request.id} className="notification-row-main notification-request-row items-start py-2" onSelect={() => openRequest(request)}>
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#ff5a5f]/10 text-[#ffb1a8]"><RiftUserPlusIcon size={15} /></span>
              <span className="min-w-0 flex-1 text-left">
                <span className="flex items-baseline gap-2"><span className="truncate text-[11px] font-semibold text-white">{request.displayName}</span><span className="ml-auto shrink-0 text-[8px] text-ghost">{friendlyTime(request.createdAt)}</span></span>
                <span className="mt-0.5 block text-[11px] text-[#aeb6c9]">Wants to join your circle{request.mutualFriends ? ` · ${request.mutualFriends} mutual` : ''}</span>
                <span className="notification-row-foot"><span className="notification-source">Friend request</span><ChevronRight size={12} strokeWidth={1.75} /></span>
              </span>
            </DropdownItem>
          ))}
          {!visibleCount ? <div className="px-4 py-8 text-center"><MessageSquareDotIcon size={20} className="mx-auto text-ghost/50" /><div className="mt-2 text-[12px] font-semibold text-white">{filter === 'requests' ? 'No pending requests' : filter === 'messages' ? 'No unread messages' : 'You\'re all caught up'}</div><div className="mt-1 text-[10px] leading-relaxed text-ghost">{filter === 'requests' ? 'New requests will appear here.' : filter === 'messages' ? 'New messages will appear here.' : 'New activity will appear here.'}</div></div> : null}
        </div>
        <DropdownSeparator />
        <div className="flex justify-end px-2 py-1">
          <Tooltip content="Notification preferences"><Button variant="ghost" size="icon-sm" onClick={() => { setOpen(false); navigate('/settings?tab=notifications') }} aria-label="Notification preferences"><RiftSettingsIcon size={14} /></Button></Tooltip>
        </div>
      </DropdownContent>
    </Dropdown>
  )
}

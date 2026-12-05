import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { format } from 'date-fns'
import {
  ArrowUp, Clock3, Copy, Hash, ImagePlus, Link2, Loader2, MessageSquare, PanelRight, Pin, Reply, Search,
  Smile, SmilePlus, Sparkles, Sticker, Trash2, Users, X,
} from 'lucide-react'
import { toast } from 'sonner'
import type { Message, MessageAttachment } from '@shared/types'
import { Avatar } from '../ui/Avatar'
import { STICKERS, StickerArt } from './StickerArt'
import { MessageImage } from './MessageImage'
import { cn, getErrorMessage, relativeTime } from '../../lib/utils'
import { useAppStore } from '../../store/app-store'
import { EmptyState } from '../ui/EmptyState'

const QUICK_REACTIONS = ['👍', '🔥', '❤️', '😂', '👀', '🎯']
const EMOJI_GROUPS = [
  { label: 'Recent', emoji: ['👍', '🔥', '😂', '❤️', '👀', '🎯', '💜', '✨'] },
  { label: 'League', emoji: ['⚔️', '🛡️', '🏆', '🐉', '👑', '🧠', '⚡', '💎', '🎮', '🫡'] },
  { label: 'Faces', emoji: ['😀', '😎', '😭', '😤', '🤝', '🫠', '🤔', '😴', '🥹', '😈'] },
  { label: 'Symbols', emoji: ['✅', '❌', '⚠️', '💡', '📌', '🎉', '❤️‍🔥', '💯', '🔔', '🔒'] },
]
const EPHEMERAL_OPTIONS = [
  { label: 'Off', seconds: 0 },
  { label: '1 hour', seconds: 3600 },
  { label: '24 hours', seconds: 86400 },
  { label: '7 days', seconds: 604800 },
]

function timeLabel(value: string): string {
  try { return format(new Date(value), 'h:mm a') } catch { return '' }
}
function dayKey(value: string): string {
  try { return format(new Date(value), 'EEEE, MMMM d') } catch { return '' }
}

export function ChatPanel({ conversationId, headerAction, className, onOpenDetails }: { conversationId: string; headerAction?: React.ReactNode; className?: string; onOpenDetails?: () => void }) {
  const session = useAppStore((state) => state.session)
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const focusMessageId = searchParams.get('message')
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null)
  const handledFocusRef = useRef<string | null>(null)
  const [draft, setDraft] = useState('')
  const [showEmoji, setShowEmoji] = useState(false)
  const [sending, setSending] = useState(false)
  const [attachments, setAttachments] = useState<MessageAttachment[]>([])
  const [uploading, setUploading] = useState(false)
  const [replyingTo, setReplyingTo] = useState<Message | null>(null)
  const [editing, setEditing] = useState<Message | null>(null)
  const [showJump, setShowJump] = useState(false)
  const [messageMenu, setMessageMenu] = useState<{ x: number; y: number; message: Message } | null>(null)

  const [reactionTarget, setReactionTarget] = useState<string | null>(null)
  const [ephemeralSeconds, setEphemeralSeconds] = useState(0)
  const [ephemeralOpen, setEphemeralOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [typingUsers, setTypingUsers] = useState<Record<string, { name: string; expiresAt: number }>>({})
  const fileRef = useRef<HTMLInputElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const lastTypingAt = useRef(0)

  const { data: conversation } = useQuery({
    queryKey: ['conversation', conversationId],
    queryFn: () => window.riftpilot.social.conversation(conversationId),
    enabled: Boolean(session && conversationId),
  })
  const { data: messagePage, isLoading } = useQuery({
    queryKey: ['messages', conversationId],
    queryFn: () => window.riftpilot.social.messages(conversationId, undefined, 80),
    enabled: Boolean(session && conversationId),
  })
  const { data: searchResults, isFetching: searching } = useQuery({
    queryKey: ['message-search', conversationId, searchQuery],
    queryFn: () => window.riftpilot.social.searchMessages(conversationId, searchQuery.trim()),
    enabled: Boolean(session && searchQuery.trim().length >= 2),
  })
  const messages = messagePage?.messages ?? []
  const unreadDividerRef = useRef<string | null>(null)
  if (conversation?.lastReadAt && !unreadDividerRef.current) {
    const firstUnread = messages.find((message) => message.senderId !== session?.user.id && message.createdAt > conversation.lastReadAt!)
    unreadDividerRef.current = firstUnread?.id ?? null
  }

  const lastOwnMessageId = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index]?.senderId === session?.user.id) return messages[index]!.id
    }
    return null
  }, [messages, session?.user.id])

  useEffect(() => {
    if (!messagePage) return
    void queryClient.invalidateQueries({ queryKey: ['dms'] })
    void queryClient.invalidateQueries({ queryKey: ['unread-count'] })
  }, [messagePage, queryClient])

  useEffect(() => {
    if (!focusMessageId || !messagePage || handledFocusRef.current === focusMessageId) return
    handledFocusRef.current = focusMessageId
    const timer = window.setTimeout(() => {
      const element = document.getElementById(`message-${focusMessageId}`)
      if (!element) {
        toast.info('The referenced message is no longer available in this view.')
        return
      }
      element.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setHighlightedMessageId(focusMessageId)
      window.setTimeout(() => setHighlightedMessageId(null), 2600)
      const next = new URLSearchParams(searchParams)
      next.delete('message')
      setSearchParams(next, { replace: true })
    }, 90)
    return () => window.clearTimeout(timer)
  }, [focusMessageId, messagePage, searchParams, setSearchParams])

  useEffect(() => {
    if (!conversation || !messagePage || !session || document.visibilityState === 'hidden') return
    const lastRead = conversation.lastReadAt ? new Date(conversation.lastReadAt).getTime() : 0
    const hasUnread = messagePage.messages.some((message) => message.senderId !== session.user.id && new Date(message.createdAt).getTime() > lastRead)
    if (!hasUnread) return
    const timer = window.setTimeout(() => {
      void window.riftpilot.social.markRead(conversationId).then(() => Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dms'] }),
        queryClient.invalidateQueries({ queryKey: ['unread-count'] }),
        queryClient.invalidateQueries({ queryKey: ['all-conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['conversation', conversationId] }),
      ])).catch(() => undefined)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [conversation, conversationId, messagePage, queryClient, session])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, conversationId])

  useEffect(() => {
    setShowEmoji(false)
    setDraft('')
    setReplyingTo(null)
    setEphemeralOpen(false)
    setSearchOpen(false)
    setSearchQuery('')
  }, [conversationId])

  useEffect(() => {
    if (!messageMenu) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMessageMenu(null); setReactionTarget(null) } }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [messageMenu])

  useEffect(() => {
    if (!conversationId) return
    const unsubscribe = window.riftpilot.realtime.subscribe((raw) => {
      const event = raw as { type?: string; payload?: Record<string, unknown> }
      if (event.type === 'typing.start' && event.payload?.conversationId === conversationId && event.payload.userId !== session?.user.id) {
        const userId = String(event.payload.userId)
        setTypingUsers((current) => ({ ...current, [userId]: { name: String(event.payload?.displayName ?? 'Someone'), expiresAt: Date.now() + 5000 } }))
      }
      if (event.type === 'conversation.read' && event.payload?.conversationId === conversationId) {
        void queryClient.invalidateQueries({ queryKey: ['messages', conversationId] })
      }
    })
    const ticker = window.setInterval(() => {
      const now = Date.now()
      setTypingUsers((current) => {
        const next = Object.fromEntries(Object.entries(current).filter(([, value]) => value.expiresAt > now))
        return Object.keys(next).length === Object.keys(current).length ? current : next
      })
    }, 1000)
    return () => { unsubscribe(); window.clearInterval(ticker) }
  }, [conversationId, queryClient, session?.user.id])

  const send = async () => {
    const body = draft.trim()
    if ((!body && !attachments.length) || sending || !conversationId) return
    setSending(true)
    setDraft('')
    const outgoing = attachments
    const replyId = replyingTo?.id
    const ttl = ephemeralSeconds
    setAttachments([])
    setReplyingTo(null)
    if (editing) {
      try {
        await window.riftpilot.social.editMessage(editing.id, body)
        setEditing(null)
        await queryClient.invalidateQueries({ queryKey: ['messages', conversationId] })
      } catch (error) {
        setDraft(body)
        toast.error(getErrorMessage(error))
      } finally {
        setSending(false)
      }
      return
    }
    try {
      await window.riftpilot.social.sendMessage(conversationId, body, undefined, outgoing, {
        ...(replyId ? { replyToId: replyId } : {}),
        ...(ttl ? { expiresInSeconds: ttl } : {}),
      })
      await queryClient.invalidateQueries({ queryKey: ['messages', conversationId] })
      await queryClient.invalidateQueries({ queryKey: ['dms'] })
      await queryClient.invalidateQueries({ queryKey: ['unread-count'] })
      await queryClient.invalidateQueries({ queryKey: ['all-conversations'] })
      if (conversation?.kind === 'channel') await queryClient.invalidateQueries({ queryKey: ['communities'] })
    } catch (error) {
      setDraft(body)
      setAttachments(outgoing)
      if (replyId) setReplyingTo(replyingTo)
      toast.error(getErrorMessage(error))
    } finally {
      setSending(false)
      textareaRef.current?.focus()
    }
  }

  const sendSticker = async (stickerId: string) => {
    if (!conversationId) return
    try {
      await window.riftpilot.social.sendMessage(conversationId, '', undefined, [], { stickerId })
      await queryClient.invalidateQueries({ queryKey: ['messages', conversationId] })
      await queryClient.invalidateQueries({ queryKey: ['dms'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const upload = async (file: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      toast.error('Use a PNG, JPEG, WebP, or GIF image.')
      return
    }
    if (file.size > 5_000_000) { toast.error('Choose an image under 5 MB.'); return }
    setUploading(true)
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
      })
      const attachment = await window.riftpilot.social.uploadAttachment({ data, contentType: file.type as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' })
      setAttachments((current) => [...current, { ...attachment, name: file.name }].slice(0, 4))
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setUploading(false) }
  }

  const copyText = async (text: string) => {
    try { await window.riftpilot.clipboard.writeText(text) } catch (error) { toast.error(getErrorMessage(error)) } finally { setMessageMenu(null) }
  }

  const react = async (message: Message, emoji: string) => {
    setReactionTarget(null)
    try {
      await window.riftpilot.social.toggleReaction(message.id, emoji)
      await queryClient.invalidateQueries({ queryKey: ['messages', conversationId] })
    } catch (error) { toast.error(getErrorMessage(error)) }
  }

  const pin = async (message: Message) => {
    setMessageMenu(null)
    try {
      if (message.pinnedAt) await window.riftpilot.social.unpinMessage(message.id)
      else await window.riftpilot.social.pinMessage(message.id)
      await queryClient.invalidateQueries({ queryKey: ['messages', conversationId] })
    } catch (error) { toast.error(getErrorMessage(error)) }
  }

  const deleteMessage = async (message: Message) => {
    setMessageMenu(null)
    try {
      await window.riftpilot.social.deleteMessage(message.id)
      await queryClient.invalidateQueries({ queryKey: ['messages', conversationId] })
      await queryClient.invalidateQueries({ queryKey: ['dms'] })
      await queryClient.invalidateQueries({ queryKey: ['unread-count'] })
      await queryClient.invalidateQueries({ queryKey: ['all-conversations'] })
    } catch (error) { toast.error(getErrorMessage(error)) }
  }

  const handleDraft = (value: string) => {
    setDraft(value)
    if (value.trim() && Date.now() - lastTypingAt.current > 2500) {
      lastTypingAt.current = Date.now()
      void window.riftpilot.social.typing(conversationId).catch(() => undefined)
    }
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send() }
    if (event.key === 'Escape' && (replyingTo || editing)) { setReplyingTo(null); setEditing(null); setDraft('') }
    if (event.key === 'ArrowUp' && !draft && !attachments.length && !replyingTo && !editing) {
      const lastOwn = [...messages].reverse().find((message) => message.senderId === session?.user.id && message.kind !== 'system')
      if (lastOwn) { event.preventDefault(); setEditing(lastOwn); setDraft(lastOwn.body) }
    }
  }

  if (!conversation) {
    return <div className="flex h-full items-center justify-center rounded-2xl border border-white/[0.06] bg-panel/40"><Loader2 size={18} className="animate-spin text-violet-300" /></div>
  }

  const grouped: Array<{ day: string; items: Message[] }> = []
  for (const message of messages) {
    const key = dayKey(message.createdAt)
    const last = grouped[grouped.length - 1]
    if (!last || last.day !== key) grouped.push({ day: key, items: [message] })
    else last.items.push(message)
  }
  const typingNames = Object.values(typingUsers).map((user) => user.name)

  return (
    <section className={cn('chat-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-white/[0.07] bg-[#0f0f18]/85', className)}>
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-white/[0.055] px-4 py-2">
        {conversation.kind === 'channel' ? (
          conversation.iconUrl ? <img src={conversation.iconUrl} alt="" className="h-9 w-9 rounded-xl border border-white/[0.07] object-cover" /> : <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-violet-300"><Hash size={17} /></div>
        ) : (
          <Avatar name={conversation.title} color={conversation.avatar} avatarUrl={conversation.avatarUrl} size="sm" status={conversation.status} />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate font-display text-sm font-bold text-white">{conversation.title}</h2>
            {conversation.kind === 'channel' && conversation.memberCount ? <span className="hidden items-center gap-1 text-[9px] text-ghost sm:flex"><Users size={10} /> {conversation.memberCount.toLocaleString()}</span> : null}
          </div>
          <div className="truncate text-[10px] text-ghost">{conversation.kind === 'channel' ? conversation.subtitle : conversation.status === 'online' ? 'Online now' : conversation.status}</div>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button onClick={() => { setSearchOpen((value) => !value); setSearchQuery('') }} className={cn('flex h-8 w-8 items-center justify-center rounded-lg text-ghost transition hover:bg-white/[0.06] hover:text-white', searchOpen && 'bg-white/[0.07] text-white')} aria-label="Search messages"><Search size={15} /></button>
          {onOpenDetails ? <button onClick={onOpenDetails} className="message-details-button" aria-label="Conversation details"><PanelRight size={15} /></button> : null}
          {headerAction}
        </div>
        {searchOpen ? (
          <div className="order-last w-full pb-2">
            <div className="flex items-center gap-2 rounded-xl border border-violet-400/20 bg-black/25 px-3 py-2">
              <Search size={13} className="text-violet-300" />
              <input autoFocus value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search this conversation" className="flex-1 bg-transparent text-[11px] text-white outline-none placeholder:text-ghost/50 focus-visible:outline-none" />
              {searching ? <Loader2 size={12} className="animate-spin text-ghost" /> : <span className="text-[9px] text-ghost">{searchResults?.length ?? 0} results</span>}
            </div>
            {searchQuery.trim().length >= 2 && searchResults?.length ? (
              <div className="mt-1 max-h-44 overflow-y-auto rounded-xl border border-white/[0.07] bg-[#12121d] p-1.5 shadow-xl">
                {searchResults.slice(0, 12).map((message) => (
                  <button key={message.id} onClick={() => { document.getElementById(`message-${message.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); setSearchOpen(false); setSearchQuery('') }} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/[0.05]">
                    <span className="text-[10px] font-semibold text-violet-200">{message.senderName}</span>
                    <span className="min-w-0 flex-1 truncate text-[10px] text-ghost">{message.body}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="relative min-h-0 flex-1 overflow-y-auto scrollbar-thin px-4 py-4" onScroll={(event) => { const element = event.currentTarget; setShowJump(element.scrollHeight - element.scrollTop - element.clientHeight > 220) }}>
        {showJump ? <button onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })} className="sticky bottom-2 left-1/2 z-20 -translate-x-1/2 rounded-[6px] border border-white/10 bg-[#101827] px-3 py-1.5 text-[9px] font-semibold text-white shadow-xl">Jump to latest</button> : null}
        {isLoading ? <div className="flex h-full items-center justify-center"><Loader2 size={17} className="animate-spin text-violet-300" /></div> : !messages.length ? (
          <EmptyState icon={MessageSquare} title="No messages yet" description="Send the first message." />
        ) : (
          <div className="space-y-1">
            {grouped.map((group) => (
              <div key={group.day}>
                <div className="my-4 flex items-center gap-3"><div className="h-px flex-1 bg-white/[0.05]" /><span className="rounded-full border border-white/[0.05] bg-white/[0.02] px-2 py-0.5 text-[8px] font-semibold uppercase tracking-[0.14em] text-ghost/70">{group.day}</span><div className="h-px flex-1 bg-white/[0.05]" /></div>
                {group.items.map((message, index) => {
                  const own = message.senderId === session?.user.id
                  const previous = group.items[index - 1]
                  const consecutive = previous && previous.senderId === message.senderId && !message.replyToId
                  if (message.kind === 'system') return <div key={message.id} className="my-3 flex justify-center"><span className="rounded-full border border-white/[0.06] bg-white/[0.025] px-3 py-1 text-[10px] text-ghost">{message.body}</span></div>
                  return (
                    <div key={message.id}>
                    {message.id === unreadDividerRef.current ? <div className="my-3 flex items-center gap-2"><span className="h-px flex-1 bg-[#ff5a5f]/25" /><span className="rounded-[4px] bg-[#ff5a5f]/10 px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.12em] text-[#ff8a8d]">New messages</span><span className="h-px flex-1 bg-[#ff5a5f]/25" /></div> : null}
                    <div
                      id={`message-${message.id}`}
                      key={message.id}
                      onContextMenu={(event) => { event.preventDefault(); setMessageMenu({ x: event.clientX, y: event.clientY, message }) }}
                      data-message-highlight={highlightedMessageId === message.id ? 'true' : undefined}
                      className={cn('group relative flex gap-3 rounded-2xl px-1.5 py-1.5 transition hover:bg-white/[0.025]', own && 'flex-row-reverse', message.pinnedAt && 'bg-gold/[0.035] ring-1 ring-inset ring-gold/10', highlightedMessageId === message.id && 'message-highlight')}
                    >
                      <div className={cn('w-9 shrink-0', consecutive && 'opacity-0')}>
                        {!consecutive ? <button onClick={() => setReplyingTo(message)} className="rounded-full transition hover:scale-105 hover:ring-2 hover:ring-violet-400/30" aria-label={`Reply to ${message.senderName}`}><Avatar name={message.senderName} color={message.senderAvatar} avatarUrl={message.senderAvatarUrl} size="sm" /></button> : null}
                      </div>
                      <div className={cn('min-w-0 max-w-[78%]', own && 'text-right')}>
                        {!consecutive ? (
                          <div className={cn('mb-1 flex flex-wrap items-center gap-2', own && 'justify-end')}>
                            <span className="text-[11px] font-bold text-white">{message.senderName}</span>
                            <span className="text-[9px] text-ghost/60">{timeLabel(message.createdAt)}</span>
                            {message.pinnedAt ? <Pin size={10} className="text-gold" /> : null}
                            {message.expiresAt ? <span className="flex items-center gap-0.5 rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[8px] text-violet-200"><Clock3 size={8} /> {relativeTime(message.expiresAt)}</span> : null}
                          </div>
                        ) : null}
                        <div className={cn('relative inline-block max-w-full text-left text-[12px] leading-relaxed', own ? 'message-own rounded-[14px] px-3.5 py-2 text-white' : 'bg-transparent px-0 py-0.5 text-mist', consecutive && 'mt-0.5')}>
                          {message.replyTo ? (
                            <div className={cn('mb-1.5 flex max-w-full items-start gap-1.5 rounded-lg border-l-2 border-violet-400/40 bg-black/15 px-2 py-1 text-left', own && 'border-white/30 bg-black/20')}>
                              <Reply size={10} className="mt-0.5 shrink-0 text-violet-300" />
                              <div className="min-w-0"><div className="truncate text-[9px] font-semibold text-violet-200">{message.replyTo.senderName}</div><div className="truncate text-[9px] text-ghost">{message.replyTo.body || 'Attachment'}</div></div>
                            </div>
                          ) : null}
                          {message.stickerId ? (
                            <StickerArt id={message.stickerId} className="h-28 w-28 drop-shadow-2xl" />
                          ) : message.body ? (
                            <span className={cn('whitespace-pre-wrap break-words', /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic})\s*$/u.test(message.body) ? 'block text-3xl leading-none' : '')}>{message.body}</span>
                          ) : null}
                          {message.attachments?.length ? (
                            <div className="mt-2 grid gap-1.5">
                              {message.attachments.map((attachment) => <MessageImage key={attachment.id} attachment={attachment} />)}
                            </div>
                          ) : null}
                        </div>
                        {message.reactions.length ? (
                          <div className={cn('mt-1 flex flex-wrap gap-1', own && 'justify-end')}>
                            {message.reactions.map((reaction) => (
                              <button key={reaction.emoji} onClick={() => void react(message, reaction.emoji)} className={cn('flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] transition', reaction.reacted ? 'border-violet-400/30 bg-violet-500/15 text-violet-100' : 'border-white/[0.07] bg-black/20 text-ghost hover:border-white/15')}>{reaction.emoji}<span className="text-[9px]">{reaction.count}</span></button>
                            ))}
                          </div>
                        ) : null}
                        {own && message.id === lastOwnMessageId && message.readBy ? <div className="mt-1 text-[8px] font-medium text-teal/80">Seen</div> : null}
                      </div>

                      <div className={cn('absolute -top-3 z-20 hidden items-center gap-0.5 rounded-lg border border-white/10 bg-[#151b2e] p-0.5 shadow-xl group-hover:flex', own ? 'left-2' : 'right-2')}>
                        <button onClick={() => setReactionTarget(reactionTarget === message.id ? null : message.id)} className="rounded-md p-1 text-ghost hover:bg-white/[0.07] hover:text-white" aria-label="Add reaction"><SmilePlus size={13} /></button>
                        <button onClick={() => { setReplyingTo(message); textareaRef.current?.focus() }} className="rounded-md p-1 text-ghost hover:bg-white/[0.07] hover:text-white" aria-label="Reply"><Reply size={13} /></button>
                        <button onClick={() => void pin(message)} className="rounded-md p-1 text-ghost hover:bg-white/[0.07] hover:text-white" aria-label={message.pinnedAt ? 'Unpin' : 'Pin'}><Pin size={13} /></button>
                      </div>
                      {reactionTarget === message.id ? (
                        <div className={cn('rift-menu absolute -top-10 z-30 flex gap-0.5 p-1', own ? 'left-2' : 'right-2')}>
                          {QUICK_REACTIONS.map((emoji) => <button key={emoji} onClick={() => void react(message, emoji)} className="rounded-md px-1 py-0.5 text-base hover:bg-white/[0.08]">{emoji}</button>)}
                        </div>
                      ) : null}
                    </div>
                    </div>
                  )
                })}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-white/[0.055] p-3">
        {editing ? (
          <div className="mb-2 flex items-center gap-2 rounded-[6px] border border-[#ffc94a]/20 bg-[#ffc94a]/[0.05] px-3 py-1.5 text-[10px]">
            <span className="font-semibold text-[#ffc94a]">Editing message</span>
            <span className="min-w-0 flex-1 truncate text-ghost">{editing.body}</span>
            <button onClick={() => { setEditing(null); setDraft('') }} className="text-ghost hover:text-white" aria-label="Cancel edit"><X size={12} /></button>
          </div>
        ) : null}
        {replyingTo ? (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-violet-400/15 bg-violet-500/[0.06] px-3 py-1.5 text-[10px]">
            <Reply size={12} className="text-violet-300" />
            <span className="font-semibold text-violet-200">Replying to {replyingTo.senderName}</span>
            <span className="min-w-0 flex-1 truncate text-ghost">{replyingTo.body || 'Attachment'}</span>
            <button onClick={() => setReplyingTo(null)} className="text-ghost hover:text-white" aria-label="Cancel reply"><X size={12} /></button>
          </div>
        ) : null}
        {attachments.length ? (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((attachment) => (
              <div key={attachment.id} className="group/image relative overflow-hidden rounded-xl border border-white/10 bg-black/20">
                <img src={attachment.url} alt={attachment.name} className="h-16 w-16 object-cover" />
                <button type="button" onClick={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))} className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white opacity-0 transition group-hover/image:opacity-100" aria-label="Remove attachment"><X size={10} /></button>
              </div>
            ))}
          </div>
        ) : null}
        {ephemeralSeconds ? <div className="mb-2 inline-flex items-center gap-1 rounded-full border border-violet-400/15 bg-violet-500/[0.06] px-2 py-0.5 text-[9px] text-violet-200"><Clock3 size={9} /> Disappears after {EPHEMERAL_OPTIONS.find((option) => option.seconds === ephemeralSeconds)?.label}</div> : null}
        <div
          className="composer-bar relative flex items-end gap-2 rounded-[14px] border border-white/[0.09] bg-black/25 p-1.5 transition focus-within:border-[#ff5a5f]/40 focus-within:bg-black/35"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); const file = event.dataTransfer.files?.[0]; if (file) void upload(file) }}
        >
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file) }} />
          <div className="composer-tools flex items-center gap-0.5 rounded-[6px] border border-white/[0.06] bg-white/[0.025] p-0.5">
            <IconButton label="Attach image or GIF" onClick={() => fileRef.current?.click()} disabled={uploading || attachments.length >= 4}>{uploading ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />}</IconButton>
            <div className="h-4 w-px bg-white/[0.07]" />
            <div className="relative">
              <IconButton label="Emoji and stickers" onClick={() => setShowEmoji((value) => !value)} active={showEmoji}><Smile size={15} /></IconButton>
              {showEmoji ? <ExpressionPicker onEmoji={(emoji) => { setDraft((value) => value + emoji); setShowEmoji(false); textareaRef.current?.focus() }} onSticker={(id) => { setShowEmoji(false); void sendSticker(id) }} /> : null}
            </div>
            <div className="relative">
              <IconButton label="Disappearing messages" onClick={() => setEphemeralOpen((value) => !value)} active={Boolean(ephemeralSeconds)}><Clock3 size={15} /></IconButton>
              {ephemeralOpen ? (
                <div className="rift-menu absolute bottom-10 left-0 z-30 w-44 p-1">
                  <div className="px-2 py-1 text-[8px] font-bold uppercase tracking-[0.14em] text-ghost">Disappearing</div>
                  {EPHEMERAL_OPTIONS.map((option) => <button key={option.label} onClick={() => { setEphemeralSeconds(option.seconds); setEphemeralOpen(false) }} className={cn('flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[10px] hover:bg-white/[0.06]', ephemeralSeconds === option.seconds ? 'text-violet-200' : 'text-mist')}>{option.label}{ephemeralSeconds === option.seconds ? <Sparkles size={10} /> : null}</button>)}
                </div>
              ) : null}
            </div>
          </div>
          <textarea data-testid="composer" ref={textareaRef} value={draft} onChange={(event) => handleDraft(event.target.value)} onKeyDown={handleKeyDown} onPaste={(event) => { const file = event.clipboardData.files?.[0]; if (file) { event.preventDefault(); void upload(file) } }} onInput={(event) => { const element = event.currentTarget; element.style.height = 'auto'; element.style.height = `${Math.min(128, element.scrollHeight)}px` }} placeholder={`Message ${conversation.title}`} rows={1} className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-1 py-2 text-[12px] text-white outline-none placeholder:text-[#8b93a8]" />
          {(draft.trim() || attachments.length) ? <button type="button" onClick={() => void send()} disabled={sending || uploading} className="send-button flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-white disabled:opacity-35" aria-label="Send message">{sending ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={15} />}</button> : null}
        </div>
        <div className="mt-1.5 flex items-center justify-between px-1 text-[9px] text-ghost/55">
          <span className="flex min-h-3 items-center gap-1">{typingNames.length ? <><span className="typing-dots"><i /><i /><i /></span>{typingNames.slice(0, 2).join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing…</> : ''}</span>
          <span>Enter to send · Shift+Enter for a new line</span>
        </div>
      </div>

      {messageMenu ? (
        <>
          <button className="fixed inset-0 z-40 cursor-default" aria-label="Close message menu" onClick={() => setMessageMenu(null)} onContextMenu={(event) => { event.preventDefault(); setMessageMenu(null) }} />
          <div className="rift-menu fixed z-50 w-56 overflow-hidden p-1" style={{ left: Math.min(messageMenu.x, window.innerWidth - 235), top: Math.min(messageMenu.y, window.innerHeight - 330) }}>
            <MenuRow icon={Reply} label="Reply" onClick={() => { setReplyingTo(messageMenu.message); setMessageMenu(null); textareaRef.current?.focus() }} />
            <MenuRow icon={SmilePlus} label="Add reaction" onClick={() => { setReactionTarget(messageMenu.message.id); setMessageMenu(null) }} />
            <MenuRow icon={Pin} label={messageMenu.message.pinnedAt ? 'Unpin message' : 'Pin message'} onClick={() => void pin(messageMenu.message)} />
            <div className="my-1 h-px bg-white/[0.06]" />
            {messageMenu.message.body ? <MenuRow icon={Copy} label="Copy text" onClick={() => void copyText(messageMenu.message.body)} /> : null}
            <MenuRow icon={Link2} label="Copy message link" onClick={() => void copyText(`riftpilot://message/${conversationId}/${messageMenu.message.id}`)} />
            <MenuRow icon={Hash} label="Copy message ID" onClick={() => void copyText(messageMenu.message.id)} />
            <MenuRow icon={Users} label="Copy author ID" onClick={() => void copyText(messageMenu.message.senderId)} />
            {messageMenu.message.senderId === session?.user.id ? <><div className="my-1 h-px bg-white/[0.06]" /><MenuRow icon={Trash2} label="Delete message" danger onClick={() => void deleteMessage(messageMenu.message)} /></> : null}
          </div>
        </>
      ) : null}
    </section>
  )
}

function IconButton({ children, label, onClick, disabled, active }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} className={cn('flex h-8 w-8 items-center justify-center rounded-lg text-ghost transition hover:bg-white/[0.06] hover:text-white disabled:opacity-35', active && 'bg-violet-500/15 text-violet-200')} aria-label={label}>{children}</button>
}

function MenuRow({ icon: Icon, label, onClick, danger }: { icon: typeof Copy; label: string; onClick: () => void; danger?: boolean }) {
  return <button onClick={onClick} className={cn('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-white/[0.06]', danger ? 'text-[#ff8a8d]' : 'text-[#c5cbe0]')}><Icon size={12} /> {label}</button>
}

function ExpressionPicker({ onEmoji, onSticker }: { onEmoji: (emoji: string) => void; onSticker: (id: string) => void }) {
  const [tab, setTab] = useState<'emoji' | 'stickers'>('emoji')
  const [group, setGroup] = useState(EMOJI_GROUPS[0]!.label)
  return (
    <div className="rift-menu absolute bottom-10 left-0 z-30 w-[286px] overflow-hidden">
      <div className="flex border-b border-white/[0.06] p-1.5">
        <button onClick={() => setTab('emoji')} className={cn('flex-1 rounded-[4px] px-2 py-1 text-[8px] font-bold uppercase tracking-wider', tab === 'emoji' ? 'bg-[#ff5a5f]/15 text-[#ffb1a8]' : 'text-[#7d869d]')}>Emoji</button>
        <button onClick={() => setTab('stickers')} className={cn('flex-1 rounded-[4px] px-2 py-1 text-[8px] font-bold uppercase tracking-wider', tab === 'stickers' ? 'bg-[#ff5a5f]/15 text-[#ffb1a8]' : 'text-[#7d869d]')}>Stickers</button>
      </div>
      {tab === 'emoji' ? (
        <>
          <div className="flex gap-1 overflow-x-auto border-b border-white/[0.06] p-1.5 scrollbar-none">{EMOJI_GROUPS.map((item) => <button key={item.label} onClick={() => setGroup(item.label)} className={cn('shrink-0 rounded-[4px] px-2 py-1 text-[8px] font-bold uppercase tracking-wider', group === item.label ? 'bg-white/[0.07] text-white' : 'text-[#7d869d] hover:text-white')}>{item.label}</button>)}</div>
          <div className="grid grid-cols-7 gap-0.5 p-2">{(EMOJI_GROUPS.find((item) => item.label === group)?.emoji ?? []).map((emoji) => <button key={emoji} onClick={() => onEmoji(emoji)} className="rounded-[4px] p-1 text-lg transition hover:bg-white/[0.08]">{emoji}</button>)}</div>
        </>
      ) : (
        <div className="grid grid-cols-4 gap-1.5 p-2">{STICKERS.map((sticker) => <button key={sticker.id} onClick={() => onSticker(sticker.id)} className="rounded-[6px] p-0.5 transition hover:bg-white/[0.07]" title={sticker.label}><StickerArt id={sticker.id} className="h-14 w-14" /></button>)}</div>
      )}
    </div>
  )
}

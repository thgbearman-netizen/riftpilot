import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Image, MessageCircle, Pin, X } from 'lucide-react'
import { useAppStore } from '../store/app-store'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ChatPanel } from '../components/social/ChatPanel'
import { Card } from '../components/ui/Card'
import { Dialog, DialogContent } from '../components/ui/Dialog'
import { relativeTime } from '../lib/utils'

export function MessagesPage() {
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const session = useAppStore((state) => state.session)
  const { data: conversations, isLoading } = useQuery({
    queryKey: ['dms'],
    queryFn: () => window.riftpilot.social.directMessages(),
    enabled: Boolean(session),
  })
  const dms = conversations?.filter((conversation) => conversation.kind === 'direct')
  const { data: friends } = useQuery({
    queryKey: ['friends'],
    queryFn: () => window.riftpilot.social.friends(),
    enabled: Boolean(session),
  })
  const { data: conversation } = useQuery({
    queryKey: ['conversation', conversationId],
    queryFn: () => window.riftpilot.social.conversation(conversationId!),
    enabled: Boolean(session && conversationId),
  })
  const { data: messagePage } = useQuery({
    queryKey: ['messages', conversationId],
    queryFn: () => window.riftpilot.social.messages(conversationId!, undefined, 100),
    enabled: Boolean(session && conversationId),
  })
  const pinned = (messagePage?.messages ?? []).filter((message) => message.pinnedAt)
  const media = (messagePage?.messages ?? []).flatMap((message) => message.attachments).filter((attachment) => attachment.kind !== 'sticker').slice(-6).reverse()
  const [mediaPreview, setMediaPreview] = useState<{ url: string; name: string } | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)

  useEffect(() => {
    if (!conversationId && dms?.length) navigate(`/messages/${dms[0]!.id}`, { replace: true })
  }, [conversationId, dms, navigate])

  if (isLoading) {
    return <div className="flex h-[60vh] items-center justify-center text-xs text-ghost">Loading conversations…</div>
  }

  if (!dms?.length) {
    return (
      <Card className="min-h-[560px]">
        <EmptyState
          icon={MessageCircle}
          title="No direct messages yet"
          description="Choose a friend to start a conversation."
          action={<Button variant="primary" onClick={() => navigate('/friends')}>Find a friend <ChevronRight size={14} /></Button>}
        />
      </Card>
    )
  }

  const selected = dms.find((dm) => dm.id === conversationId)
  const friend = friends?.find((item) => item.displayName === selected?.participantName || item.displayName === conversation?.title)

  return (
    <div className="messages-layout flex h-[calc(100vh-188px)] min-h-[560px] gap-4">
      <ChatPanel conversationId={conversationId ?? ''} onOpenDetails={() => setDetailsOpen(true)} />
      {detailsOpen ? <button className="messages-context-backdrop" aria-label="Close conversation details" onClick={() => setDetailsOpen(false)} /> : null}
      {selected ? (
        <aside className={detailsOpen ? 'messages-context mobile-open' : 'messages-context'}>
          <div className="messages-context-top"><span className="signal-label"><span className="signal-dot mint" /> Conversation</span><span className="flex items-center gap-2"><span className="text-[8px] text-[#5f6b81]">{conversation?.subtitle || 'Direct message'}</span><button className="messages-context-close" aria-label="Close conversation details" onClick={() => setDetailsOpen(false)}><X size={13} /></button></span></div>

          <section className="messages-profile">
            <div className="messages-profile-cover"><span className="messages-profile-grid" /><span className="messages-profile-ring" /></div>
            <div className="messages-profile-body">
              <div className="-mt-8 flex items-end justify-between"><div className="rounded-[18px] border-4 border-[#0e1524] bg-[#0e1524]"><Avatar name={selected.participantName} color={selected.avatar} avatarUrl={selected.avatarUrl} size="xl" status={selected.status} showHoverCard={false} /></div><span className="messages-presence">{selected.status === 'online' ? 'Online' : selected.status}</span></div>
              <h3 className="mt-2 truncate font-display text-[19px] font-extrabold tracking-[-.04em] text-white">{selected.participantName}</h3>
              <div className="mt-0.5 truncate text-[10px] text-[#7d869d]">{conversation?.subtitle || 'RiftPilot member'}</div>
              {friend?.activity ? <p className="mt-3 line-clamp-2 text-[10px] leading-relaxed text-[#a7aec1]">{friend.activity}</p> : null}
              <div className="mt-3 flex items-center justify-between border-t border-white/[.055] pt-3 text-[9px] text-[#7d869d]"><span>Last message</span><span className="tabular-nums text-[#a7aec1]">{relativeTime(selected.lastMessageAt)}</span></div>
              <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={() => document.querySelector<HTMLTextAreaElement>('[data-testid="composer"]')?.focus()}><MessageCircle size={12} /> Message</Button>
            </div>
          </section>

          <section className="messages-context-section">
            <div className="messages-section-head"><div className="flex items-center gap-1.5"><Pin size={11} className="text-[#ff8a8d]" /><span>Pinned</span></div><span>{pinned.length}</span></div>
            {pinned.length ? <div className="messages-pinned">{pinned.slice(0, 4).map((message) => <div key={message.id}><span>{message.senderName}</span><p>{message.body || 'Attachment'}</p></div>)}</div> : <div className="messages-context-empty"><Pin size={14} /><span>Nothing pinned yet.</span></div>}
          </section>

          <section className="messages-context-section messages-media-section">
            <div className="messages-section-head"><div className="flex items-center gap-1.5"><Image size={11} className="text-[#57e2c2]" /><span>Shared media</span></div><span>{media.length}</span></div>
            {media.length ? (
              <div className="messages-media-grid">{media.map((attachment) => (
                <button key={attachment.id} type="button" onClick={() => setMediaPreview({ url: attachment.url, name: attachment.name })} className="group/media relative aspect-[4/3] overflow-hidden border border-white/[.065] bg-black/25" title={`Preview ${attachment.name}`}>
                  <img src={attachment.url} alt={attachment.name} className="h-full w-full object-cover transition duration-200 group-hover/media:scale-[1.04]" loading="lazy" />
                  <span className="absolute inset-0 flex items-end bg-gradient-to-t from-black/75 to-transparent p-2 text-[8px] font-medium text-white/85 opacity-0 transition group-hover/media:opacity-100"><span className="truncate">{attachment.name}</span></span>
                </button>
              ))}</div>
            ) : (
              <div className="messages-media-empty"><span className="messages-media-glyph"><Image size={18} /></span><strong>No images yet</strong><p>Photos and GIFs from this conversation collect here.</p><Button variant="ghost" size="sm" onClick={() => document.querySelector<HTMLInputElement>('input[type="file"][accept*="image"]')?.click()}>Send an image</Button></div>
            )}
          </section>
        </aside>
      ) : null}
      <Dialog open={Boolean(mediaPreview)} onOpenChange={(open) => { if (!open) setMediaPreview(null) }}>
        <DialogContent title={mediaPreview?.name ?? 'Shared media'} description="Attachment preview">
          {mediaPreview ? <img src={mediaPreview.url} alt={mediaPreview.name} className="max-h-[70vh] w-full object-contain" /> : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}


import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, ChevronRight, Hash, Plus, Radio, Volume2 } from 'lucide-react'
import { RiftCommunityIcon, RiftFriendsIcon, RiftMessageIcon } from '../components/rift/RiftIcons'
import { useAppStore } from '../store/app-store'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { relativeTime } from '../lib/utils'

export function HomePage() {
  const navigate = useNavigate()
  const session = useAppStore((state) => state.session)
  const { data: friends } = useQuery({ queryKey: ['friends'], queryFn: () => window.riftpilot.social.friends(), enabled: Boolean(session) })
  const { data: conversations } = useQuery({ queryKey: ['all-conversations'], queryFn: () => window.riftpilot.social.allConversations(), enabled: Boolean(session) })
  const { data: communities } = useQuery({ queryKey: ['communities'], queryFn: () => window.riftpilot.social.communities(), enabled: Boolean(session) })

  const online = useMemo(() => (friends ?? []).filter((friend) => friend.status !== 'offline'), [friends])
  const unread = useMemo(() => (conversations ?? []).filter((conversation) => conversation.unread > 0), [conversations])
  const joined = useMemo(() => (communities ?? []).filter((community) => community.joined), [communities])
  const unreadCount = unread.reduce((total, conversation) => total + conversation.unread, 0)
  const latest = conversations?.find((conversation) => conversation.lastMessage)
  const next = unread[0] ?? latest
  const rest = (conversations ?? []).filter((conversation) => conversation.id !== next?.id && conversation.lastMessage).slice(0, 5)
  const voiceTarget = useMemo(() => joined.flatMap((community) => community.channels.filter((channel) => channel.kind === 'voice').map((channel) => ({ community, channel })))[0], [joined])
  const { data: voiceParticipants } = useQuery({
    queryKey: ['home-voice', voiceTarget?.channel.id],
    queryFn: () => window.riftpilot.voice.participants(voiceTarget!.community.id, voiceTarget!.channel.id),
    enabled: Boolean(session && voiceTarget),
  })

  const openConversation = (conversation: NonNullable<typeof conversations>[number]) => {
    if (conversation.kind === 'channel' && conversation.communityId && conversation.channelId) navigate(`/communities/${conversation.communityId}/${conversation.channelId}`)
    else navigate(`/messages/${conversation.id}`)
  }

  const displayName = session?.user.displayName ?? 'Player'
  const statusLine = unreadCount
    ? `${unreadCount} unread message${unreadCount === 1 ? '' : 's'} across your circle.`
    : online.length
      ? `${online.length} ${online.length === 1 ? 'friend is' : 'friends are'} online right now.`
      : 'Your circle is quiet. Start something.'

  return (
    <div className="home-page mx-auto max-w-[1280px] pb-10">
      <header className="home-hero">
        <div className="home-radar" aria-hidden="true"><i /><i /><i /><span /></div>
        <div className="relative z-10">
          <div className="signal-label"><span className="signal-dot" /> Live desk</div>
          <h1 className="mt-2 font-display text-[clamp(1.9rem,3.2vw,3.15rem)] font-black leading-[.94] tracking-[-.06em] text-white">Welcome back,<br /><span className="text-[#ff8a8d]">{displayName}.</span></h1>
          <p className="mt-4 max-w-lg text-[13px] leading-relaxed text-[#a7aec1]">{statusLine}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={() => navigate('/messages')}><RiftMessageIcon size={15} /> Open direct messages</Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/friends')}><RiftFriendsIcon size={15} /> Find friends</Button>
          </div>
        </div>
        <div className="home-pulse">
          <div><span>Online</span><strong>{online.length}</strong><small>friends</small></div>
          <div><span>Unread</span><strong>{unreadCount}</strong><small>messages</small></div>
          <div><span>Spaces</span><strong>{joined.length}</strong><small>communities</small></div>
        </div>
      </header>

      <div className="home-priority-grid">
        <section className="home-priority">
          <div className="flex items-center justify-between gap-3">
            <span className="signal-label"><span className="signal-dot mint" /> {unreadCount ? 'Needs a reply' : 'Pick up here'}</span>
            {next?.unread ? <span className="unread-chip">{next.unread} unread</span> : null}
          </div>
          {next ? (
            <button onClick={() => openConversation(next)} className="group mt-6 block w-full text-left">
              <div className="flex items-start gap-4">
                {next.kind === 'channel' ? (next.iconUrl ? <img src={next.iconUrl} alt="" className="home-channel-mark object-cover" /> : <span className="home-channel-mark"><Hash size={20} /></span>) : <Avatar name={next.participantName} color={next.avatar} avatarUrl={next.avatarUrl} size="lg" status={next.status} showHoverCard={false} />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-[.15em] text-[#7d869d]"><span>{next.kind === 'channel' ? 'Channel' : 'Direct message'}</span><span className="h-1 w-1 rounded-full bg-[#4c5870]" /><span>{relativeTime(next.lastMessageAt)}</span></div>
                  <div className="mt-1.5 truncate font-display text-[22px] font-extrabold tracking-[-.035em] text-white">{next.participantName}</div>
                  <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-[#9099ad]">{next.lastMessage || 'No messages yet.'}</p>
                </div>
                <span className="home-go"><ArrowRight size={16} /></span>
              </div>
            </button>
          ) : (
            <div className="mt-7"><div className="font-display text-[22px] font-bold text-white">A quiet start.</div><p className="mt-1 text-[12px] text-[#8d96aa]">Open a friend’s profile or find someone new.</p><Button className="mt-4" size="sm" variant="secondary" onClick={() => navigate('/friends')}>Find friends <ArrowRight size={12} /></Button></div>
          )}
          <div className="home-priority-foot"><span className="signal-rule" /><span>Messages stay in sync here</span><Radio size={11} /></div>
        </section>

        <aside className="home-side">
          <div className="home-side-head"><div><div className="signal-label">Your circle</div><h2>Online now</h2></div><button onClick={() => navigate('/friends')} className="home-link">View all <ChevronRight size={12} /></button></div>
          <div className="home-people">
            {online.length ? online.slice(0, 4).map((friend) => (
              <button key={friend.id} onClick={() => navigate(`/friends?friend=${friend.id}`)} className="home-person">
                <Avatar name={friend.displayName} color={friend.avatar} avatarUrl={friend.avatarUrl} size="sm" status={friend.status} showHoverCard={false} />
                <span className="min-w-0 flex-1"><strong>{friend.displayName}</strong><small>{friend.activity || friend.status}</small></span>
                <RiftMessageIcon size={15} />
              </button>
            )) : <div className="home-empty">No one online yet. Your next duo is out there.</div>}
          </div>
          {voiceTarget ? (
            <button onClick={() => navigate(`/communities/${voiceTarget.community.id}/${voiceTarget.channel.id}`)} className={`home-voice ${voiceParticipants?.length ? 'is-live' : ''}`}>
              <span className="home-voice-icon"><Volume2 size={15} /></span>
              <span className="min-w-0 flex-1"><small>{voiceParticipants?.length ? 'Voice live' : 'Voice ready'}</small><strong>{voiceTarget.channel.name}</strong><span>{voiceParticipants?.length ? `${voiceParticipants.map((participant) => participant.displayName).slice(0, 2).join(', ')}${voiceParticipants.length > 2 ? ` +${voiceParticipants.length - 2}` : ''}` : voiceTarget.community.name}</span></span>
              <ChevronRight size={14} />
            </button>
          ) : null}
        </aside>
      </div>

      <section className="home-stream">
        <div className="home-section-head"><div><div className="signal-label">In motion</div><h2>Recent conversations</h2></div><button onClick={() => navigate('/messages')} className="home-link">View all messages <ChevronRight size={12} /></button></div>
        <div className="home-stream-list">
          {rest.length ? rest.map((conversation, index) => (
            <button key={conversation.id} onClick={() => openConversation(conversation)} className="home-stream-row">
              <span className="home-stream-index">{String(index + 1).padStart(2, '0')}</span>
              {conversation.kind === 'channel' ? (conversation.iconUrl ? <img src={conversation.iconUrl} alt="" className="home-stream-icon object-cover" /> : <span className="home-stream-icon"><Hash size={14} /></span>) : <Avatar name={conversation.participantName} color={conversation.avatar} avatarUrl={conversation.avatarUrl} size="xs" status={conversation.status} showHoverCard={false} />}
              <span className="min-w-0 flex-1"><strong>{conversation.participantName}</strong><small>{conversation.lastMessage || 'No messages yet.'}</small></span>
              <span className="home-stream-time">{relativeTime(conversation.lastMessageAt)}</span>
              {conversation.unread ? <span className="unread-chip">{conversation.unread}</span> : <ChevronRight size={13} className="text-[#465169]" />}
            </button>
          )) : <div className="home-empty-row"><RiftMessageIcon size={16} /> Your recent conversations will collect here.</div>}
        </div>
      </section>

      <section className="home-communities">
        <div className="home-section-head"><div><div className="signal-label">Shared spaces</div><h2>Your communities</h2></div><div className="flex gap-1"><button onClick={() => navigate('/communities?create=1')} className="home-icon-button" aria-label="Create community"><Plus size={14} /></button><button onClick={() => navigate('/communities')} className="home-link">View communities <ChevronRight size={12} /></button></div></div>
        <div className="home-community-row">
          {joined.length ? joined.slice(0, 4).map((community) => {
            const first = community.channels.find((channel) => channel.kind === 'text')
            return <button key={community.id} onClick={() => first ? navigate(`/communities/${community.id}/${first.id}`) : navigate('/communities')} className="home-community">
              <span className="home-community-mark" style={{ background: `${community.accent}22`, color: community.accent }}>{community.icon.slice(0, 2)}</span>
              <span className="min-w-0 flex-1"><strong>{community.name}</strong><small>{community.onlineCount} online · {community.memberCount} members</small></span>
              <ChevronRight size={13} />
            </button>
          }) : <button onClick={() => navigate('/communities?create=1')} className="home-community home-community-empty"><RiftCommunityIcon size={16} /><span><strong>Create a space</strong><small>Bring your people together.</small></span><Plus size={13} /></button>}
        </div>
      </section>
    </div>
  )
}

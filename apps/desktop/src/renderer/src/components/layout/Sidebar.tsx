import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  Bell,
  ChevronDown,
  ChevronRight,
  Compass,
  Gamepad2,
  Hash,
  Lock,
  MessageCircle,
  Plus,
  Copy,
  Link2,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Swords,
  Trophy,
  UserRound,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react'
import { toast } from 'sonner'
import type { ChampionPerformance, Channel, Match, Role } from '@shared/types'
import { computePerformance } from '@shared/analytics'
import { champions } from '@shared/champions'
import { useActiveAccount, useAppStore } from '../../store/app-store'
import { cn, getErrorMessage, relativeTime } from '../../lib/utils'
import { Avatar } from '../ui/Avatar'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { RankBadge } from '../rift/RankBadge'
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '../ui/Dropdown'
import { Progress } from '../ui/Progress'
import { UserDock } from './UserDock'
import { Dialog, DialogContent } from '../ui/Dialog'
import { Input } from '../ui/Input'

function SidebarShell({
  children,
  title,
  badge,
  action,
}: {
  children: React.ReactNode
  title: string
  badge?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <aside className="app-sidebar flex w-[276px] shrink-0 flex-col border-r border-white/[0.055] bg-[#0c1222]/92">
      <div className="flex h-[60px] items-center justify-between border-b border-white/[0.045] px-4">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate font-display text-[13px] font-extrabold uppercase tracking-[0.11em] text-white">{title}</h2>
          {badge}
        </div>
        {action}
      </div>
      <div className="flex-1 overflow-y-auto scrollbar-thin">{children}</div>
      <UserDock />
    </aside>
  )
}

function SectionLabel({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-4 pb-1.5 pt-4">
      <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-ghost/80">{children}</span>
      {action}
    </div>
  )
}

function Row({
  icon: Icon,
  label,
  detail,
  active,
  onClick,
  badge,
  tone,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>
  label: string
  detail?: string
  active?: boolean
  onClick?: () => void
  badge?: React.ReactNode
  tone?: 'violet' | 'teal' | 'gold' | 'rose'
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'group flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition',
        active ? 'sidebar-active text-white' : 'text-mist hover:bg-white/[0.035] hover:text-white',
      )}
    >
      <Icon
        size={15}
        className={cn(
          'shrink-0',
          active
            ? 'text-violet-300'
            : tone === 'teal'
              ? 'text-teal'
              : tone === 'gold'
                ? 'text-gold'
                : tone === 'rose'
                  ? 'text-rose'
                  : 'text-ghost group-hover:text-mist',
        )}
      />
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      {detail ? <span className="shrink-0 text-[9px] text-ghost">{detail}</span> : null}
      {badge}
    </button>
  )
}

function MessagesSidebar() {
  const navigate = useNavigate()
  const location = useLocation()
  const session = useAppStore((state) => state.session)
  const { data: dms } = useQuery({
    queryKey: ['dms'],
    queryFn: () => window.riftpilot.social.directMessages(),
    enabled: Boolean(session),
  })
  const { data: friends } = useQuery({
    queryKey: ['friends'],
    queryFn: () => window.riftpilot.social.friends(),
    enabled: Boolean(session),
  })
  const selectedId = location.pathname.split('/')[2]
  const directMessages = dms?.filter((conversation) => conversation.kind === 'direct') ?? []
  const online = friends?.filter((friend) => friend.status !== 'offline') ?? []

  return (
    <SidebarShell
      title="Messages"
      action={
        <Button variant="ghost" size="icon-sm" onClick={() => navigate('/friends')} aria-label="Find someone">
          <Plus size={15} />
        </Button>
      }
    >
      <div className="p-3">
        <button
          onClick={() => navigate('/friends')}
          className="flex w-full items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-xs text-ghost transition hover:border-violet-400/25 hover:text-white"
        >
          <Search size={14} />
          Find or start a conversation
          <span className="ml-auto font-mono text-[9px]">⌘K</span>
        </button>
      </div>
      <SectionLabel action={<span className="text-[9px] text-ghost">{directMessages.length}</span>}>Direct messages</SectionLabel>
      <div className="space-y-0.5 px-2">
        {directMessages.map((dm) => (
          <button
            key={dm.id}
            data-participant-name={dm.participantName}
            onClick={() => navigate(`/messages/${dm.id}`)}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition',
              selectedId === dm.id ? 'bg-white/[0.065]' : 'hover:bg-white/[0.035]',
            )}
          >
            <Avatar name={dm.participantName} color={dm.avatar} avatarUrl={dm.avatarUrl} size="sm" status={dm.status} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className={cn('truncate text-xs font-semibold', dm.unread ? 'text-white' : 'text-mist')}>{dm.participantName}</span>
                <span className="ml-auto shrink-0 text-[8px] text-ghost/70">{relativeTime(dm.lastMessageAt)}</span>
              </div>
              <div className={cn('truncate text-[10px]', dm.unread ? 'font-medium text-white/70' : 'text-ghost')}>{dm.lastMessage}</div>
            </div>
            {dm.unread ? (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-violet-500 px-1 text-[8px] font-bold text-white">
                {dm.unread}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <SectionLabel>Online now — {online.length}</SectionLabel>
      <div className="space-y-0.5 px-2 pb-3">
        {online.slice(0, 5).map((friend) => (
          <button
            key={friend.id}
            data-friend-name={friend.displayName}
            onClick={() => navigate(`/friends?friend=${friend.id}`)}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition hover:bg-white/[0.035]"
          >
            <Avatar name={friend.displayName} color={friend.avatar} avatarUrl={friend.avatarUrl} size="sm" status={friend.status} />
            <div className="min-w-0">
              <div className="truncate text-xs text-mist">{friend.displayName}</div>
              <div className="truncate text-[9px] text-ghost">{friend.activity}</div>
            </div>
          </button>
        ))}
      </div>
    </SidebarShell>
  )
}

function FriendsSidebar() {
  const navigate = useNavigate()
  const location = useLocation()
  const session = useAppStore((state) => state.session)
  const { data: friends } = useQuery({
    queryKey: ['friends'],
    queryFn: () => window.riftpilot.social.friends(),
    enabled: Boolean(session),
  })
  const { data: requests } = useQuery({
    queryKey: ['friend-requests'],
    queryFn: () => window.riftpilot.social.requests(),
    enabled: Boolean(session),
  })
  const online = friends?.filter((friend) => friend.status !== 'offline') ?? []
  const offline = friends?.filter((friend) => friend.status === 'offline') ?? []
  const params = new URLSearchParams(location.search)
  const focused = params.get('friend')

  return (
    <SidebarShell title="Social" badge={<Badge tone="teal">{online.length} online</Badge>}>
      <div className="p-3">
        <button
          onClick={() => navigate('/messages')}
          className="mb-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-mist transition hover:bg-white/[0.04] hover:text-white"
        >
          <MessageCircle size={15} className="text-violet-300" /> Direct messages
          <ChevronRight size={12} className="ml-auto text-ghost" />
        </button>
        <button
          onClick={() => navigate('/communities')}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-mist transition hover:bg-white/[0.04] hover:text-white"
        >
          <Compass size={15} className="text-teal" /> Communities
          <ChevronRight size={12} className="ml-auto text-ghost" />
        </button>
      </div>
      <SectionLabel>
        Pending
        <span className="rounded-full bg-rose/10 px-1.5 py-0.5 text-[8px] font-bold text-rose">{requests?.length ?? 0}</span>
      </SectionLabel>
      <div className="space-y-0.5 px-2">
        {(requests ?? []).slice(0, 3).map((request) => (
          <button
            key={request.id}
            onClick={() => navigate(`/friends?request=${request.id}`)}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/[0.035]"
          >
            <Avatar name={request.displayName} color={request.avatar} avatarUrl={request.avatarUrl} size="sm" />
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-mist">{request.displayName}</div>
              <div className="text-[9px] text-ghost">{request.mutualFriends} mutual friends</div>
            </div>
          </button>
        ))}
        {!requests?.length ? <div className="px-3 py-2 text-[10px] text-ghost">No pending requests.</div> : null}
      </div>
      <SectionLabel>
        Online
        <span className="ml-1.5 text-[9px] text-ghost">{online.length}</span>
      </SectionLabel>
      <div className="space-y-0.5 px-2">
        {online.map((friend) => (
          <button
            key={friend.id}
            data-friend-name={friend.displayName}
            onClick={() => navigate(`/friends?friend=${friend.id}`)}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition',
              focused === friend.id ? 'bg-white/[0.065]' : 'hover:bg-white/[0.035]',
            )}
          >
            <Avatar name={friend.displayName} color={friend.avatar} avatarUrl={friend.avatarUrl} size="sm" status={friend.status} />
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-mist">{friend.displayName}</div>
              <div className="truncate text-[9px] text-ghost">{friend.activity}</div>
            </div>
          </button>
        ))}
      </div>
      <SectionLabel>
        Offline
        <span className="ml-1.5 text-[9px] text-ghost">{offline.length}</span>
      </SectionLabel>
      <div className="space-y-0.5 px-2 pb-3">
        {offline.map((friend) => (
          <button
            key={friend.id}
            data-friend-name={friend.displayName}
            onClick={() => navigate(`/friends?friend=${friend.id}`)}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left opacity-55 transition hover:bg-white/[0.035] hover:opacity-100"
          >
            <Avatar name={friend.displayName} color={friend.avatar} avatarUrl={friend.avatarUrl} size="sm" />
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-mist">{friend.displayName}</div>
              <div className="truncate text-[9px] text-ghost">{friend.activity}</div>
            </div>
          </button>
        ))}
      </div>
    </SidebarShell>
  )
}

function channelBadgeTone(color: string): 'teal' | 'rose' | 'gold' | 'neutral' {
  if (color === 'teal') return 'teal'
  if (color === 'rose') return 'rose'
  if (color === 'gold') return 'gold'
  return 'neutral'
}

function CommunitiesSidebar() {
  const navigate = useNavigate()
  const location = useLocation()
  const session = useAppStore((state) => state.session)
  const { data: communities, refetch } = useQuery({
    queryKey: ['communities'],
    queryFn: () => window.riftpilot.social.communities(),
    enabled: Boolean(session),
  })
  const segments = location.pathname.split('/').filter(Boolean)
  const selectedCommunityId = segments[1]
  const selected = communities?.find((community) => community.id === selectedCommunityId) ?? communities?.find((community) => community.joined)
  const [creating, setCreating] = useState(false)
  const [channelMenu, setChannelMenu] = useState<{ x: number; y: number; channel: Channel } | null>(null)
  const [renameTarget, setRenameTarget] = useState<Channel | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Channel | null>(null)
  const [channelBusy, setChannelBusy] = useState(false)

  const canManage = selected?.role === 'owner' || selected?.role === 'admin'

  useEffect(() => {
    if (!channelMenu) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setChannelMenu(null) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [channelMenu])

  const copyChannel = async (channel: Channel, nameOnly = false) => {
    try {
      const text = nameOnly ? `#${channel.name}` : `riftpilot://channel/${selected?.id}/${channel.id}`
      await window.riftpilot.clipboard.writeText(text)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setChannelMenu(null)
    }
  }

  const openRename = (channel: Channel) => {
    setChannelMenu(null)
    setRenameTarget(channel)
    setRenameValue(channel.name)
  }

  const submitRename = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!renameTarget || !selected) return
    setChannelBusy(true)
    try {
      await window.riftpilot.social.updateChannel(selected.id, renameTarget.id, { name: renameValue })
      await refetch()
      setRenameTarget(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setChannelBusy(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget || !selected) return
    setChannelBusy(true)
    try {
      await window.riftpilot.social.deleteChannel(selected.id, deleteTarget.id)
      await refetch()
      const next = selected.channels.find((item) => item.kind === 'text' && item.id !== deleteTarget.id)
      setDeleteTarget(null)
      navigate(next ? `/communities/${selected.id}/${next.id}` : '/communities')
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setChannelBusy(false)
    }
  }

  const join = async (communityId: string) => {
    try {
      await window.riftpilot.social.joinCommunity(communityId)
      await refetch()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <SidebarShell title="Communities" action={<Button variant="ghost" size="icon-sm" onClick={() => setCreating((value) => !value)} aria-label="Create community"><Plus size={15} /></Button>}>
      {creating ? (
        <div className="p-3">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-violet-300">New community</div>
            <p className="mt-1 text-[10px] leading-relaxed text-ghost">Create a local community with channels to organize your squad.</p>
            <Button
              size="sm"
              variant="primary"
              className="mt-2 w-full"
              onClick={() => {
                setCreating(false)
                navigate('/communities?create=1')
              }}
            >
              Open builder
            </Button>
          </div>
        </div>
      ) : null}
      <SectionLabel>Your communities</SectionLabel>
      <div className="space-y-0.5 px-2">
        {(communities ?? []).filter((community) => community.joined).map((community) => (
          <div key={community.id}>
            <button
              onClick={() => {
                const first = community.channels.find((channel) => channel.kind === 'text')
                navigate(first ? `/communities/${community.id}/${first.id}` : '/communities')
              }}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition',
                selected?.id === community.id ? 'bg-white/[0.06]' : 'hover:bg-white/[0.035]',
              )}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg text-[9px] font-black text-white" style={{ background: `${community.accent}cc` }}>
                {community.icon.slice(0, 2)}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-mist">{community.name}</span>
              <ChevronDown size={12} strokeWidth={1.75} className="text-ghost" />
            </button>
            {selected?.id === community.id ? (
              <div className="mb-1 ml-4 border-l border-white/[0.065] pl-2">
                {community.channels.map((channel) => {
                  const path = `/communities/${community.id}/${channel.id}`
                  const active = location.pathname === path
                  return (
                    <button
                      key={channel.id}
                      onClick={() => navigate(path)}
                      onContextMenu={(event) => {
                        if (!canManage) return
                        event.preventDefault()
                        setChannelMenu({ x: event.clientX, y: event.clientY, channel })
                      }}
                      className={cn(
                        'mt-0.5 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[11px] transition',
                        active ? 'bg-[#ff5a5f]/10 text-[#ffd8d6] shadow-[inset_2px_0_0_#ff5a5f]' : 'text-ghost hover:bg-white/[0.035] hover:text-mist',
                      )}
                    >
                      {channel.iconUrl ? <img src={channel.iconUrl} alt="" className="h-4 w-4 rounded-[3px] object-cover" /> : channel.private ? <Lock size={11} className="shrink-0 text-gold/80" /> : channel.kind === 'voice' ? <Volume2 size={13} /> : <Hash size={13} />}
                      <span className="truncate">{channel.name}</span>
                      {channel.badge ? <Badge tone={channelBadgeTone(channel.badgeColor)} className="ml-auto shrink-0">{channel.badge}</Badge> : null}
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <SectionLabel>Discover</SectionLabel>
      <div className="space-y-1 px-2 pb-3">
        {(communities ?? []).filter((community) => !community.joined).map((community) => (
          <div key={community.id} className="rounded-xl border border-white/[0.055] bg-white/[0.02] p-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg text-[9px] font-black text-white" style={{ background: `${community.accent}bb` }}>
                {community.icon.slice(0, 2)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-semibold text-mist">{community.name}</div>
                <div className="text-[9px] text-ghost">{community.memberCount.toLocaleString()} members</div>
              </div>
              <button onClick={() => void join(community.id)} className="rounded-md bg-violet-500/12 px-2 py-1 text-[9px] font-bold text-violet-200 hover:bg-violet-500/20">
                Join
              </button>
            </div>
          </div>
        ))}
      </div>
      {channelMenu ? (
        <>
          <button className="fixed inset-0 z-40 cursor-default" aria-label="Close channel menu" onClick={() => setChannelMenu(null)} />
          <div className="rift-menu fixed z-50 w-44 overflow-hidden p-1" style={{ left: Math.min(channelMenu.x, window.innerWidth - 190), top: Math.min(channelMenu.y, window.innerHeight - 130) }}>
            <div className="px-2 py-1 text-[9px] font-bold uppercase tracking-[0.1em] text-[#68718a]">#{channelMenu.channel.name}</div>
            <button onClick={() => void copyChannel(channelMenu.channel)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-[#c5cbe0] hover:bg-white/[0.06]"><Link2 size={12} /> Copy channel link</button>
            <button onClick={() => void copyChannel(channelMenu.channel, true)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-[#c5cbe0] hover:bg-white/[0.06]"><Copy size={12} /> Copy channel name</button>
            <button onClick={() => { setChannelMenu(null); navigate(`/communities/${selected?.id}/${channelMenu.channel.id}?settings=1`) }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-[#c5cbe0] hover:bg-white/[0.06]"><Settings2 size={12} /> Channel settings</button>
            <button onClick={() => openRename(channelMenu.channel)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-[#c5cbe0] hover:bg-white/[0.06]"><Settings2 size={12} /> Rename channel</button>
            <button onClick={() => { setDeleteTarget(channelMenu.channel); setChannelMenu(null) }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-[#ff8a8d] hover:bg-[#ff5a5f]/10">Delete channel</button>
          </div>
        </>
      ) : null}
      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => { if (!open) setRenameTarget(null) }}>
        <DialogContent title="Rename channel" description="Use lowercase letters, numbers, and hyphens. Members see the change immediately.">
          <form onSubmit={submitRename} className="space-y-4">
            <Input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} minLength={3} maxLength={40} autoFocus />
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setRenameTarget(null)}>Cancel</Button><Button type="submit" variant="primary" disabled={channelBusy}>{channelBusy ? 'Saving…' : 'Save name'}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        <DialogContent title="Delete channel?" description={`#${deleteTarget?.name ?? ''} and its messages will be removed for every member.`}>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button><Button type="button" variant="danger" disabled={channelBusy} onClick={() => void confirmDelete()}>{channelBusy ? 'Deleting…' : 'Delete channel'}</Button></div>
        </DialogContent>
      </Dialog>
    </SidebarShell>
  )
}

function SettingsSidebar() {
  const navigate = useNavigate()
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const tab = params.get('tab') ?? 'profile'
  const isDiagnostics = location.pathname === '/settings/diagnostics'
  const items = [
    { id: 'profile', label: 'Profile', icon: UserRound },
    { id: 'appearance', label: 'Appearance', icon: Sparkles },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'privacy', label: 'Privacy & data', icon: Settings2 },
  ]
  return (
    <SidebarShell title="Settings">
      <div className="space-y-0.5 p-2">
        {items.map((item) => (
          <Row
            key={item.id}
            icon={item.icon}
            label={item.label}
            active={!isDiagnostics && tab === item.id}
            onClick={() => navigate(`/settings?tab=${item.id}`)}
          />
        ))}
        <div className="my-2 h-px bg-white/[0.06]" />
        <Row icon={Activity} label="Connection diagnostics" active={isDiagnostics} onClick={() => navigate('/settings/diagnostics')} />
      </div>
    </SidebarShell>
  )
}

function HomeSidebar() {
  const navigate = useNavigate()
  const session = useAppStore((state) => state.session)
  const { data: friends } = useQuery({ queryKey: ['friends'], queryFn: () => window.riftpilot.social.friends(), enabled: Boolean(session) })
  const online = friends?.filter((friend) => friend.status !== 'offline') ?? []

  return (
    <SidebarShell title="You" badge={<Badge tone="outline">Home</Badge>}>
      <SectionLabel>Shortcuts</SectionLabel>
      <div className="space-y-0.5 px-2">
        <Row icon={Users} label="Friends" detail={`${online.length} online`} onClick={() => navigate('/friends')} />
        <Row icon={MessageCircle} label="Direct messages" onClick={() => navigate('/messages')} tone="violet" />
        <Row icon={Compass} label="Communities" onClick={() => navigate('/communities')} />
        <Row icon={Gamepad2} label="Game client" detail="Detection" onClick={() => navigate('/client')} tone="teal" />
      </div>
      <SectionLabel action={<button onClick={() => navigate('/friends')} className="text-[9px] font-semibold text-[#ffb1a8]">See all</button>}>Online now</SectionLabel>
      <div className="space-y-0.5 px-2">
        {online.slice(0, 6).map((friend) => (
          <button key={friend.id} onClick={() => navigate(`/friends?friend=${friend.id}`)} className="sidebar-person">
            <Avatar name={friend.displayName} color={friend.avatar} avatarUrl={friend.avatarUrl} size="sm" status={friend.status} showHoverCard={false} />
            <span className="min-w-0"><span>{friend.displayName}</span><small>{friend.activity || friend.status}</small></span>
          </button>
        ))}
        {!online.length ? <div className="px-2 py-2 text-[10px] text-ghost">No one online yet.</div> : null}
      </div>
    </SidebarShell>
  )
}

function ClientSidebar() {
  const navigate = useNavigate()
  const bridge = useAppStore((state) => state.bridge)
  const detected = Boolean(bridge?.process.riotClientDetected || bridge?.process.leagueClientDetected)
  return (
    <SidebarShell title="Game Client" badge={<Badge tone={detected ? 'teal' : 'outline'}>{detected ? 'Detected' : 'Idle'}</Badge>}>
      <div className="p-3">
        <div className="rounded-2xl border border-white/[0.08] bg-[#11182a] p-4">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#57e2c2]"><Gamepad2 size={12} /> Local bridge</div>
          <div className="mt-2 text-xs font-semibold text-white">{detected ? 'Riot process visible' : 'No process detected'}</div>
          <p className="mt-1 text-[10px] leading-relaxed text-ghost">Local client detection is active.</p>
        </div>
      </div>
      <SectionLabel>Status</SectionLabel>
      <div className="space-y-0.5 px-2">
        <Row icon={Activity} label="Detection" detail={detected ? 'Process visible' : 'Waiting'} onClick={() => navigate('/client')} tone="teal" />
        <Row icon={Settings2} label="Diagnostics" onClick={() => navigate('/settings/diagnostics')} />
      </div>
      <div className="m-3 rounded-xl border border-white/[0.06] bg-white/[0.018] p-3">
        <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[#57e2c2]"><Radio size={10} /> Local client</div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-ghost">{detected ? 'Rift Client is running.' : 'Riot Client not running.'}</p>
      </div>
    </SidebarShell>
  )
}

export function Sidebar() {
  const location = useLocation()
  const path = location.pathname
  if (path.startsWith('/messages')) return <MessagesSidebar />
  if (path.startsWith('/friends')) return <FriendsSidebar />
  if (path.startsWith('/communities')) return <CommunitiesSidebar />
  if (path.startsWith('/settings')) return <SettingsSidebar />
  if (path.startsWith('/client')) return <ClientSidebar />
  return <HomeSidebar />
}

import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  ChevronRight,
  Clock3,
  Gamepad2,
  MessageCircle,
  MoreHorizontal,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import type { Friend, FriendRequest } from '@shared/types'
import { champions } from '@shared/champions'
import { useAppStore } from '../store/app-store'
import { Button } from '../components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { Badge } from '../components/ui/Badge'
import { Avatar } from '../components/ui/Avatar'
import { Dialog, DialogContent } from '../components/ui/Dialog'
import { EmptyState } from '../components/ui/EmptyState'
import { RankBadge } from '../components/rift/RankBadge'
import { cn, getErrorMessage, relativeTime } from '../lib/utils'

type Tab = 'all' | 'online' | 'pending' | 'add'

export function FriendsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useAppStore((state) => state.session)
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>(params.get('request') ? 'pending' : 'all')
  const [search, setSearch] = useState('')
  const [userQuery, setUserQuery] = useState('')
  const [searchResults, setSearchResults] = useState<Array<{ id: string; displayName: string; handle: string; avatarUrl: string | null; status: string; relationship: string }>>([])
  const [busy, setBusy] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<Friend | null>(null)

  const { data: friends, isLoading } = useQuery({
    queryKey: ['friends'],
    queryFn: () => window.riftpilot.social.friends(),
    enabled: Boolean(session),
  })
  const { data: requests } = useQuery({
    queryKey: ['friend-requests'],
    queryFn: () => window.riftpilot.social.requests(),
    enabled: Boolean(session),
  })

  const selectedFriend = useMemo(() => {
    const id = params.get('friend')
    return friends?.find((friend) => friend.id === id) ?? null
  }, [friends, params])
  const selectedRequest = useMemo(() => {
    const id = params.get('request')
    return requests?.find((request) => request.id === id) ?? null
  }, [requests, params])

  const filtered = (friends ?? []).filter((friend) => {
    const matchesSearch = `${friend.displayName} ${friend.gameName} ${friend.activity}`.toLowerCase().includes(search.toLowerCase())
    if (!matchesSearch) return false
    if (tab === 'online') return friend.status !== 'offline'
    return true
  })
  const online = filtered.filter((friend) => friend.status !== 'offline')
  const offline = filtered.filter((friend) => friend.status === 'offline')

  const selectFriend = (friend: Friend) => {
    const next = new URLSearchParams(params)
    next.delete('request')
    next.set('friend', friend.id)
    setParams(next)
    setTab('all')
  }

  const messageFriend = async (friend: Friend) => {
    try {
      const conversation = await window.riftpilot.social.directConversation(friend.id)
      await queryClient.invalidateQueries({ queryKey: ['dms'] })
      navigate(`/messages/${conversation.id}`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const accept = async (request: FriendRequest) => {
    try {
      const accepted = await window.riftpilot.social.acceptRequest(request.id) as { friend: Friend; conversationId: string }
      const friend = accepted.friend
      await queryClient.invalidateQueries({ queryKey: ['friends'] })
      await queryClient.invalidateQueries({ queryKey: ['friend-requests'] })
      const next = new URLSearchParams(params)
      next.delete('request')
      next.set('friend', friend.id)
      setParams(next)
      setTab('all')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const decline = async (request: FriendRequest) => {
    try {
      await window.riftpilot.social.declineRequest(request.id)
      await queryClient.invalidateQueries({ queryKey: ['friend-requests'] })
      const next = new URLSearchParams(params)
      next.delete('request')
      setParams(next)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const removeFriend = async () => {
    if (!removeTarget) return
    try {
      await window.riftpilot.social.removeFriend(removeTarget.id)
      await queryClient.invalidateQueries({ queryKey: ['friends'] })
      await queryClient.invalidateQueries({ queryKey: ['dms'] })
      setRemoveTarget(null)
      setParams(new URLSearchParams())
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const searchPilots = async (event: React.FormEvent) => {
    event.preventDefault()
    if (userQuery.trim().length < 2) return
    setBusy(true)
    try {
      setSearchResults(await window.riftpilot.social.searchUsers(userQuery.trim()))
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const addPilot = async (userId: string) => {
    setBusy(true)
    try {
      await window.riftpilot.social.addFriend({ userId })
      await queryClient.invalidateQueries({ queryKey: ['friend-requests'] })
      await queryClient.invalidateQueries({ queryKey: ['outgoing-requests'] })
      setSearchResults((current) => current.map((item) => item.id === userId ? { ...item, relationship: 'outgoing' } : item))
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }


  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-300/80">Your circle</div>
          <h2 className="mt-1 font-display text-2xl font-black tracking-[-0.04em] text-white">
            {online.length} friends online
          </h2>
          <p className="mt-1 text-xs text-ghost"></p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative hidden sm:block">
            <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ghost" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search friends" className="h-9 w-[210px] pl-8 text-xs" />
          </div>
          <Button variant="primary" size="sm" onClick={() => setTab('add')}><UserPlus size={13} /> Add friend</Button>
        </div>
      </div>

      <div className="grid grid-cols-[1fr_322px] gap-5 max-xl:grid-cols-1">
        <Card className="min-h-[620px]">
          <div className="flex items-center gap-1 border-b border-white/[0.055] px-4 py-3">
            {([
              ['all', 'All', friends?.length ?? 0],
              ['online', 'Online', online.length],
              ['pending', 'Pending', requests?.length ?? 0],
            ] as Array<[Tab, string, number]>).map(([id, label, count]) => (
              <button
                key={id}
                onClick={() => {
                  setTab(id)
                  if (id !== 'all') {
                    const next = new URLSearchParams(params)
                    if (id !== 'pending') next.delete('request')
                    setParams(next)
                  }
                }}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition',
                  tab === id ? 'bg-white/[0.08] text-white' : 'text-ghost hover:bg-white/[0.04] hover:text-white',
                )}
              >
                {label}
                {count > 0 ? <span className={cn('rounded-full px-1.5 py-0.5 text-[8px]', id === 'pending' ? 'bg-rose/15 text-rose' : 'bg-white/[0.06] text-ghost')}>{count}</span> : null}
              </button>
            ))}
          </div>

          <CardContent className="p-3">
            {tab === 'add' ? (
              <div className="mx-auto max-w-lg px-4 py-8">
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#ff5a5f]/20 bg-[#ff5a5f]/10 text-[#ff8a8d]">
                  <UserPlus size={22} />
                </div>
                <h3 className="font-display text-xl font-extrabold tracking-tight text-white">Send a friend request</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#858da4]">
                  Search by handle, then send a one-time friend request.
                </p>
                <form onSubmit={searchPilots} className="mt-5 flex gap-2">
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#68718a]">@</span>
                    <Input value={userQuery} onChange={(event) => setUserQuery(event.target.value)} placeholder="handle" required minLength={2} maxLength={24} className="pl-8" />
                  </div>
                  <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Searching…' : 'Search'}</Button>
                </form>
                <div className="mt-4 space-y-2">
                  {searchResults.map((result) => (
                    <div key={result.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                      <Avatar name={result.displayName} color="violet" avatarUrl={result.avatarUrl} size="sm" status={result.status} />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white">{result.displayName}</div>
                        <div className="text-[10px] text-[#7d869d]">@{result.handle}</div>
                      </div>
                      {result.relationship === 'friend' ? <Badge tone="teal">Friend</Badge>
                        : result.relationship === 'outgoing' ? <Badge tone="outline">Pending</Badge>
                        : result.relationship === 'incoming' ? <Button size="sm" variant="success" onClick={() => setTab('pending')}>Review</Button>
                        : result.relationship === 'blocked' ? <Badge tone="rose">Blocked</Badge>
                        : result.relationship === 'self' ? <Badge tone="outline">You</Badge>
                        : <Button size="sm" variant="primary" onClick={() => void addPilot(result.id)}>Add</Button>}
                    </div>
                  ))}
                  {!searchResults.length && !busy ? <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-[#7d869d]">Search for a handle.</div> : null}
                </div>
              </div>
            ) : tab === 'pending' ? (
              <div>
                {requests?.length ? (
                  <div className="space-y-2">
                    {requests.map((request) => (
                      <div
                        key={request.id}
                        className={cn(
                          'flex items-center gap-3 rounded-xl border px-3 py-3 transition',
                          selectedRequest?.id === request.id ? 'border-violet-400/25 bg-violet-500/[0.06]' : 'border-white/[0.055] bg-white/[0.015] hover:bg-white/[0.03]',
                        )}
                      >
                        <Avatar name={request.displayName} color={request.avatar} avatarUrl={request.avatarUrl} size="md" />
                        <button
                          onClick={() => {
                            const next = new URLSearchParams(params)
                            next.set('request', request.id)
                            setParams(next)
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">{request.displayName}</span>
                            <span className="text-[10px] text-ghost">#{request.tagLine}</span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-ghost">{request.mutualFriends} mutual friends · {relativeTime(request.createdAt)}</div>
                        </button>
                        <Button variant="success" size="sm" onClick={() => void accept(request)}><Check size={12} /> Accept</Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => void decline(request)} aria-label="Decline"><X size={14} /></Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={UserPlus} title="No pending requests" description="Incoming friend requests appear here." action={<Button variant="secondary" size="sm" onClick={() => setTab('all')}>Back to all friends</Button>} />
                )}
              </div>
            ) : (
              <div>
                {isLoading ? (
                  <div className="space-y-2">{[1, 2, 3, 4].map((index) => <div key={index} className="h-16 animate-pulse rounded-xl bg-white/[0.03]" />)}</div>
                ) : filtered.length === 0 ? (
                  <EmptyState icon={Users} title="No users found" description={search ? 'Try a different search.' : 'Find your first friend.'} action={<Button variant="secondary" size="sm" onClick={() => setTab('all')}>Back to all friends</Button>} />
                ) : (
                  <>
                    <GroupHeader label="Online" count={online.length} />
                    {online.map((friend) => <FriendRow key={friend.id} friend={friend} selected={selectedFriend?.id === friend.id} onClick={() => selectFriend(friend)} onMessage={() => void messageFriend(friend)} />)}
                    <GroupHeader label="Offline" count={offline.length} />
                    {offline.map((friend) => <FriendRow key={friend.id} friend={friend} selected={selectedFriend?.id === friend.id} onClick={() => selectFriend(friend)} onMessage={() => void messageFriend(friend)} />)}
                  </>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          {selectedFriend ? (
            <Card className="overflow-hidden">
              <div className="relative h-24 bg-mesh-violet">
                <div className="absolute -bottom-7 left-5"><Avatar name={selectedFriend.displayName} color={selectedFriend.avatar} avatarUrl={selectedFriend.avatarUrl} size="xl" status={selectedFriend.status} /></div>
              </div>
              <CardContent className="pt-10">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-extrabold tracking-tight text-white">{selectedFriend.displayName}</h3>
                    <div className="mt-0.5 text-[10px] text-ghost">#{selectedFriend.tagLine} · {selectedFriend.rank}</div>
                  </div>
                  <Badge tone={selectedFriend.status === 'online' ? 'teal' : selectedFriend.status === 'dnd' ? 'rose' : selectedFriend.status === 'idle' ? 'gold' : 'outline'}>
                    {selectedFriend.status}
                  </Badge>
                </div>
                <div className="mt-4 rounded-xl border border-white/[0.06] bg-black/20 p-3">
                  <div className="flex items-center gap-2 text-[10px] font-semibold text-mist"><Gamepad2 size={12} className="text-violet-300" /> {selectedFriend.activity}</div>
                  <div className="mt-2 flex items-center gap-2 text-[10px] text-ghost"><Shield size={11} /> Presence is live from the RiftPilot backend</div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-2.5">
                    <div className="text-[8px] uppercase tracking-wider text-ghost">Main champion</div>
                    <div className="mt-1 text-[11px] font-semibold text-white">{champions.find((champion) => champion.id === selectedFriend.champion)?.name ?? 'No champion'}</div>
                  </div>
                  <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-2.5">
                    <div className="text-[8px] uppercase tracking-wider text-ghost">Rank</div>
                    <div className="mt-1 text-[11px] font-semibold text-white">{selectedFriend.rank}</div>
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <Button variant="primary" size="sm" className="flex-1" onClick={() => void messageFriend(selectedFriend)}><MessageCircle size={13} /> Message</Button>
                  <Button variant="ghost" size="icon" onClick={() => setRemoveTarget(selectedFriend)} aria-label="Remove friend"><Trash2 size={14} /></Button>
                </div>
                <p className="mt-3 text-[10px] leading-relaxed text-ghost">Messages stay local. </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-5 text-center">
                <Users size={24} className="mx-auto text-violet-300" />
                <h3 className="mt-3 font-display text-base font-bold text-white">Choose a friend</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-ghost">Select a friend to see presence, activity, and a quick conversation entry point.</p>
              </CardContent>
            </Card>
          )}

          <Card className="border-violet-400/12 bg-gradient-to-br from-violet-500/[0.08] to-transparent">
            <CardContent className="p-4">
              <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-violet-200">Presence</div>
              <p className="mt-2 text-[10px] leading-relaxed text-ghost">
                You control whether Riot activity appears on your profile. You control what appears here. See Settings → Privacy & data.
              </p>
              <button onClick={() => navigate('/settings?tab=privacy')} className="mt-2 flex items-center gap-1 text-[10px] font-semibold text-violet-300">Review privacy <ChevronRight size={11} /></button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={Boolean(removeTarget)} onOpenChange={(open) => !open && setRemoveTarget(null)}>
        <DialogContent title="Remove friend?" description={`${removeTarget?.displayName ?? 'This pilot'} will be removed from your local circle. This does not affect Riot.`}>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoveTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => void removeFriend()}><Trash2 size={13} /> Remove</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function GroupHeader({ label, count }: { label: string; count: number }) {
  return (
    <div className="px-2 pb-1 pt-3 text-[9px] font-bold uppercase tracking-[0.15em] text-ghost">
      {label} — {count}
    </div>
  )
}

function FriendRow({ friend, selected, onClick, onMessage }: { friend: Friend; selected: boolean; onClick: () => void; onMessage: () => void }) {
  return (
    <div data-friend-name={friend.displayName} className={cn('group flex items-center gap-3 rounded-xl border px-2.5 py-2.5 transition', selected ? 'border-violet-400/20 bg-violet-500/[0.055]' : 'border-transparent hover:border-white/[0.06] hover:bg-white/[0.025]', friend.status === 'offline' && 'opacity-60 hover:opacity-100')}>
      <button onClick={onClick} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
        <Avatar name={friend.displayName} color={friend.avatar} avatarUrl={friend.avatarUrl} size="md" status={friend.status} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-xs font-bold text-white">{friend.displayName}</span>
            <span className="text-[9px] text-ghost">#{friend.tagLine}</span>
          </div>
          <div className="truncate text-[10px] text-ghost">{friend.activity}</div>
        </div>
      </button>
      <div className="hidden items-center gap-1 text-[9px] text-ghost sm:flex"><Clock3 size={10} /> {friend.rank}</div>
      <Button variant="ghost" size="icon-sm" onClick={onMessage} aria-label={`Message ${friend.displayName}`} className="opacity-0 group-hover:opacity-100"><MessageCircle size={14} /></Button>
      <MoreHorizontal size={14} className="text-ghost/50" />
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { Ban, Compass, Copy, Gavel, Hash, KeyRound, Link2, Loader2, Lock, Mail, Plus, ScrollText, Settings2, ShieldCheck, Sparkles, Trash2, UserPlus, Users, Volume2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ChannelInviteCreated, ChannelWebhookCreated, Community } from '@shared/types'
import { useAppStore } from '../store/app-store'
import { Card, CardContent } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Dialog, DialogContent } from '../components/ui/Dialog'
import { Input, Select, Textarea } from '../components/ui/Input'
import { Switch } from '../components/ui/Switch'
import { Badge } from '../components/ui/Badge'
import { Avatar } from '../components/ui/Avatar'
import { ChatPanel } from '../components/social/ChatPanel'
import { VoiceRoom } from '../components/social/VoiceRoom'
import { EmptyState } from '../components/ui/EmptyState'
import { getErrorMessage } from '../lib/utils'

export function CommunitiesPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const params = useParams<{ communityId?: string; channelId?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const session = useAppStore((state) => state.session)
  const [dialogOpen, setDialogOpen] = useState(searchParams.get('create') === '1')
  const [name, setName] = useState('')
  const [tag, setTag] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [channelDialogOpen, setChannelDialogOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [channelBusy, setChannelBusy] = useState(false)
  const [newChannel, setNewChannel] = useState({ name: '', topic: '', kind: 'text' as 'text' | 'announcement' | 'voice', private: false, badge: '', badgeColor: 'violet' })
  const [channelForm, setChannelForm] = useState({ name: '', topic: '', private: false, badge: '', badgeColor: 'violet' })
  const [inviteUserId, setInviteUserId] = useState('')
  const [webhookName, setWebhookName] = useState('')
  const [createdWebhook, setCreatedWebhook] = useState<ChannelWebhookCreated | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [moderationOpen, setModerationOpen] = useState(false)
  const [banTarget, setBanTarget] = useState<{ id: string; displayName: string } | null>(null)
  const [banReason, setBanReason] = useState('')
  const [banHours, setBanHours] = useState('0')
  const [moderationBusy, setModerationBusy] = useState(false)
  const [iconUploading, setIconUploading] = useState(false)
  const channelIconRef = useRef<HTMLInputElement>(null)
  const [createdInvite, setCreatedInvite] = useState<ChannelInviteCreated | null>(null)

  const { data: communities, isLoading } = useQuery({
    queryKey: ['communities'],
    queryFn: () => window.riftpilot.social.communities(),
    enabled: Boolean(session),
  })

  const selectedCommunity = communities?.find((community) => community.id === params.communityId)
  const selectedChannel = selectedCommunity?.channels.find((channel) => channel.id === params.channelId)
  const joinedCommunities = communities?.filter((community) => community.joined) ?? []
  const canManage = selectedCommunity?.role === 'owner' || selectedCommunity?.role === 'admin'
  const canModerate = canManage || selectedCommunity?.role === 'moderator'

  useEffect(() => {
    if (!communities || params.communityId || searchParams.get('create') === '1') return
    const first = communities.find((community) => community.joined)
    const firstChannel = first?.channels.find((channel) => channel.kind === 'text')
    if (first && firstChannel) navigate(`/communities/${first.id}/${firstChannel.id}`, { replace: true })
  }, [communities, params.communityId, navigate, searchParams])

  useEffect(() => {
    if (!selectedCommunity || params.channelId || searchParams.get('create') === '1') return
    const firstChannel = selectedCommunity.channels.find((channel) => channel.kind === 'text')
    if (firstChannel) navigate(`/communities/${selectedCommunity.id}/${firstChannel.id}`, { replace: true })
  }, [selectedCommunity, params.channelId, navigate, searchParams])

  useEffect(() => {
    if (searchParams.get('create') === '1') setDialogOpen(true)
  }, [searchParams])

  const { data: conversation } = useQuery({
    queryKey: ['channel-conversation', selectedChannel?.id],
    queryFn: () => window.riftpilot.social.channelConversation(selectedChannel!.id),
    enabled: Boolean(selectedChannel),
  })

  const { data: channelMembers, refetch: refetchChannelMembers } = useQuery({
    queryKey: ['channel-members', selectedChannel?.id],
    queryFn: () => window.riftpilot.social.channelMembers(selectedCommunity!.id, selectedChannel!.id),
    enabled: Boolean(settingsOpen && selectedCommunity && selectedChannel && selectedChannel.private && canManage),
  })
  const { data: communityMembers } = useQuery({
    queryKey: ['community-members', selectedCommunity?.id],
    queryFn: () => window.riftpilot.social.communityMembers(selectedCommunity!.id),
    enabled: Boolean(selectedCommunity),
  })
  const { data: bans, refetch: refetchBans } = useQuery({
    queryKey: ['community-bans', selectedCommunity?.id],
    queryFn: () => window.riftpilot.social.bans(selectedCommunity!.id),
    enabled: Boolean(moderationOpen && selectedCommunity && canModerate),
  })
  const { data: auditEntries } = useQuery({
    queryKey: ['community-audit', selectedCommunity?.id],
    queryFn: () => window.riftpilot.social.audit(selectedCommunity!.id),
    enabled: Boolean(moderationOpen && selectedCommunity && canModerate),
  })

  const { data: webhooks, refetch: refetchWebhooks } = useQuery({
    queryKey: ['channel-webhooks', selectedChannel?.id],
    queryFn: () => window.riftpilot.social.webhooks(selectedCommunity!.id, selectedChannel!.id),
    enabled: Boolean(settingsOpen && selectedCommunity && selectedChannel && selectedChannel.kind !== 'voice' && canManage),
  })

  const { data: invites, refetch: refetchInvites } = useQuery({ queryKey: ['channel-invites', selectedChannel?.id], queryFn: () => window.riftpilot.social.invites(selectedCommunity!.id, selectedChannel!.id), enabled: Boolean(settingsOpen && selectedCommunity && selectedChannel && canManage) })

  useEffect(() => {
    if (searchParams.get('settings') !== '1' || !selectedChannel) return
    setChannelForm({ name: selectedChannel.name, topic: selectedChannel.topic, private: selectedChannel.private, badge: selectedChannel.badge, badgeColor: selectedChannel.badgeColor })
    setSettingsOpen(true)
  }, [searchParams, selectedChannel])

  const openChannelSettings = () => {
    if (!selectedChannel) return
    setChannelForm({ name: selectedChannel.name, topic: selectedChannel.topic, private: selectedChannel.private, badge: selectedChannel.badge, badgeColor: selectedChannel.badgeColor })
    setSettingsOpen(true)
  }

  const createChannel = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selectedCommunity) return
    setChannelBusy(true)
    try {
      const channel = await window.riftpilot.social.createChannel(selectedCommunity.id, {
        name: newChannel.name,
        topic: newChannel.topic,
        kind: newChannel.kind,
        private: newChannel.private,
        badge: newChannel.badge,
        badgeColor: newChannel.badgeColor,
      })
      await queryClient.invalidateQueries({ queryKey: ['communities'] })
      setChannelDialogOpen(false)
      setNewChannel({ name: '', topic: '', kind: 'text', private: false, badge: '', badgeColor: 'violet' })
      navigate(`/communities/${selectedCommunity.id}/${channel.id}`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setChannelBusy(false)
    }
  }

  const uploadChannelIcon = async (file: File) => {
    if (!selectedCommunity || !selectedChannel) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2_000_000) {
      toast.error('Choose a PNG, JPEG, or WebP under 2 MB.')
      return
    }
    setIconUploading(true)
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
      })
      await window.riftpilot.social.uploadChannelIcon(selectedCommunity.id, selectedChannel.id, { data, contentType: file.type as 'image/png' | 'image/jpeg' | 'image/webp' })
      await queryClient.invalidateQueries({ queryKey: ['communities'] })
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setIconUploading(false) }
  }

  const saveChannel = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selectedCommunity || !selectedChannel) return
    setChannelBusy(true)
    try {
      await window.riftpilot.social.updateChannel(selectedCommunity.id, selectedChannel.id, channelForm)
      await queryClient.invalidateQueries({ queryKey: ['communities'] })
      setSettingsOpen(false)
      setSearchParams({})
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setChannelBusy(false)
    }
  }

  const invite = async () => {
    if (!selectedCommunity || !selectedChannel || !inviteUserId) return
    try {
      await window.riftpilot.social.addChannelMember(selectedCommunity.id, selectedChannel.id, inviteUserId)
      setInviteUserId('')
      await refetchChannelMembers()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const removeInvite = async (userId: string) => {
    if (!selectedCommunity || !selectedChannel) return
    try {
      await window.riftpilot.social.removeChannelMember(selectedCommunity.id, selectedChannel.id, userId)
      await refetchChannelMembers()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      const community = await window.riftpilot.social.createCommunity({ name, tag, description })
      await queryClient.invalidateQueries({ queryKey: ['communities'] })
      setDialogOpen(false)
      setSearchParams({})
      const firstChannel = community.channels.find((channel) => channel.kind === 'text')
      if (firstChannel) navigate(`/communities/${community.id}/${firstChannel.id}`)
      setName('')
      setTag('')
      setDescription('')
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const join = async (community: Community) => {
    try {
      await window.riftpilot.social.joinCommunity(community.id)
      await queryClient.invalidateQueries({ queryKey: ['communities'] })
      const firstChannel = community.channels.find((channel) => channel.kind === 'text')
      if (firstChannel) navigate(`/communities/${community.id}/${firstChannel.id}`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const createWebhook = async () => {
    if (!selectedCommunity || !selectedChannel || !webhookName.trim()) return
    try {
      const result = await window.riftpilot.social.createWebhook(selectedCommunity.id, selectedChannel.id, webhookName.trim())
      setCreatedWebhook(result)
      setWebhookName('')
      await refetchWebhooks()
    } catch (error) { toast.error(getErrorMessage(error)) }
  }

  const deleteWebhook = async (webhookId: string) => {
    if (!selectedCommunity || !selectedChannel) return
    try {
      await window.riftpilot.social.deleteWebhook(selectedCommunity.id, selectedChannel.id, webhookId)
      if (createdWebhook?.webhook.id === webhookId) setCreatedWebhook(null)
      await refetchWebhooks()
    } catch (error) { toast.error(getErrorMessage(error)) }
  }

  const createInvite = async () => {
    if (!selectedCommunity || !selectedChannel) return
    try {
      const result = await window.riftpilot.social.createInvite(selectedCommunity.id, selectedChannel.id, { ...(inviteEmail.trim() ? { email: inviteEmail.trim() } : {}), maxUses: 1, expiresInHours: 24 })
      setCreatedInvite(result)
      setInviteEmail('')
      await refetchInvites()
    } catch (error) { toast.error(getErrorMessage(error)) }
  }

  const revokeInvite = async (inviteId: string) => {
    if (!selectedCommunity || !selectedChannel) return
    try {
      await window.riftpilot.social.revokeInvite(selectedCommunity.id, selectedChannel.id, inviteId)
      await refetchInvites()
    } catch (error) { toast.error(getErrorMessage(error)) }
  }

  const banMember = async () => {
    if (!selectedCommunity || !banTarget) return
    setModerationBusy(true)
    try {
      await window.riftpilot.social.banMember(selectedCommunity.id, banTarget.id, { reason: banReason, ...(Number(banHours) ? { expiresInHours: Number(banHours) } : {}) })
      setBanTarget(null)
      setBanReason('')
      setBanHours('0')
      await Promise.all([refetchBans(), queryClient.invalidateQueries({ queryKey: ['communities'] }), queryClient.invalidateQueries({ queryKey: ['community-members', selectedCommunity.id] }), queryClient.invalidateQueries({ queryKey: ['community-audit', selectedCommunity.id] })])
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setModerationBusy(false) }
  }

  const unban = async (userId: string) => {
    if (!selectedCommunity) return
    try {
      await window.riftpilot.social.unbanMember(selectedCommunity.id, userId)
      await Promise.all([refetchBans(), queryClient.invalidateQueries({ queryKey: ['community-audit', selectedCommunity.id] })])
    } catch (error) { toast.error(getErrorMessage(error)) }
  }

  const copy = async (value: string) => {
    try { await window.riftpilot.clipboard.writeText(value) } catch (error) { toast.error(getErrorMessage(error)) }
  }

  if (isLoading) return <div className="flex h-[60vh] items-center justify-center text-xs text-ghost">Loading communities…</div>

  if (!joinedCommunities.length) {
    return (
      <div className="space-y-5">
        <EmptyState
          icon={Compass}
          title="Find your people"
          description="Join a community to see its channels."
          action={<Button variant="primary" onClick={() => setDialogOpen(true)}><Plus size={14} /> Create community</Button>}
        />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {(communities ?? []).map((community) => (
            <Card key={community.id} className="overflow-hidden">
              <div className="h-20" style={{ background: `linear-gradient(135deg, ${community.accent}55, #101018)` }} />
              <CardContent>
                <div className="-mt-10 mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-panel text-sm font-black text-white" style={{ boxShadow: `0 0 30px ${community.accent}33` }}>{community.icon}</div>
                <h3 className="font-display text-base font-bold text-white">{community.name}</h3>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ghost">{community.description}</p>
                <div className="mt-3 flex items-center justify-between"><span className="text-[10px] text-ghost">{community.memberCount.toLocaleString()} members</span><Button size="sm" variant="subtle" onClick={() => void join(community)}>Join</Button></div>
              </CardContent>
            </Card>
          ))}
        </div>
        <CreateCommunityDialog open={dialogOpen} onOpenChange={setDialogOpen} name={name} setName={setName} tag={tag} setTag={setTag} description={description} setDescription={setDescription} submit={create} busy={busy} />
      </div>
    )
  }

  return (
    <div className="community-layout flex h-[calc(100vh-188px)] min-h-[560px] gap-4">
      <div className="community-stage flex min-w-0 flex-1 flex-col gap-3">
        {selectedCommunity ? (
          <>
            {selectedChannel?.kind !== 'voice' ? <div className="community-header">
              <div className="community-head-main">
                {selectedChannel?.iconUrl ? <img src={selectedChannel.iconUrl} alt="" className="community-head-icon object-cover" /> : <div className="community-head-icon" style={{ background: `${selectedCommunity.accent}22`, color: selectedCommunity.accent }}>{selectedCommunity.icon.slice(0, 2)}</div>}
                <div className="min-w-0">
                  <div className="community-kicker"><span>{selectedCommunity.name}</span><span className="h-1 w-1 rounded-full bg-[#4c5870]" /><span>{selectedChannel ? selectedChannel.kind : 'community'}</span>{selectedChannel?.private ? <><span className="h-1 w-1 rounded-full bg-[#4c5870]" /><span className="flex items-center gap-1 text-gold"><Lock size={8} /> Private</span></> : null}</div>
                  <h2 className="community-title text-[16px]">{selectedChannel ? `#${selectedChannel.name}` : selectedCommunity.name}</h2>
                  <p className="community-subtitle">{selectedChannel?.topic || selectedCommunity.description || 'A shared space for your circle.'}</p>
                  <select className="community-mobile-select" aria-label="Switch channel" value={selectedChannel?.id ?? ''} onChange={(event) => { if (event.target.value) navigate(`/communities/${selectedCommunity.id}/${event.target.value}`) }}>
                    {selectedCommunity.channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.kind === 'voice' ? 'Voice' : 'Text'} · #{channel.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="community-actions">
                {canModerate ? <Button variant="ghost" size="sm" onClick={() => setModerationOpen(true)}><Gavel size={12} /> Moderation</Button> : null}
                {canManage ? <><Button variant="ghost" size="sm" onClick={() => setChannelDialogOpen(true)}><Plus size={12} /> New channel</Button>{selectedChannel ? <Button variant="secondary" size="sm" onClick={openChannelSettings}><Settings2 size={12} /> Settings</Button> : null}</> : null}
                {selectedCommunity.channels.some((channel) => channel.kind === 'voice') ? <Button variant="secondary" size="sm" onClick={() => { const voice = selectedCommunity.channels.find((channel) => channel.kind === 'voice'); if (voice) navigate(`/communities/${selectedCommunity.id}/${voice.id}`) }}><Volume2 size={12} /> Voice</Button> : null}
                <div className="community-stats"><span>{selectedCommunity.memberCount.toLocaleString()} members</span><span className="online"><i />{selectedCommunity.onlineCount.toLocaleString()} online</span></div>
              </div>
            </div> : null}
            {selectedChannel?.kind === 'voice' ? (
              <VoiceRoom communityId={selectedCommunity.id} channelId={selectedChannel.id} channelName={selectedChannel.name} communityName={selectedCommunity.name} />
            ) : conversation ? (
              <ChatPanel conversationId={conversation.id} headerAction={<div className="flex items-center gap-1.5">{selectedChannel?.private ? <Lock size={12} className="text-gold" /> : null}{selectedChannel?.badge ? <Badge tone={selectedChannel.badgeColor === 'teal' ? 'teal' : selectedChannel.badgeColor === 'rose' ? 'rose' : selectedChannel.badgeColor === 'gold' ? 'gold' : 'neutral'}>{selectedChannel.badge}</Badge> : null}<Badge tone="outline">Community</Badge></div>} />
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-2xl border border-white/[0.06] bg-panel/40"><Loader /></div>
            )}
          </>
        ) : (
          <Card className="flex flex-1 items-center justify-center">
            <EmptyState icon={Hash} title="Choose a channel" description="Select a text channel from the community sidebar to start reading." />
          </Card>
        )}
      </div>

      <aside className={selectedChannel?.kind === 'voice' ? 'hidden' : 'community-aside'}>
        {selectedCommunity ? (
          <>
            <div className="community-rail-head"><span className="signal-label"><span className="signal-dot mint" /> Space</span><span>{selectedCommunity.tag}</span></div>
            <section className="community-profile">
              <div className="community-profile-cover" style={{ background: `linear-gradient(125deg, ${selectedCommunity.accent}44, #0d1424 68%)` }}><span className="community-profile-ring" /></div>
              <div className="community-profile-body">
                <div className="-mt-7 flex items-end justify-between"><div className="community-profile-mark" style={{ background: `${selectedCommunity.accent}22`, color: selectedCommunity.accent }}>{selectedCommunity.icon.slice(0, 2)}</div><span className="community-role">{selectedCommunity.role ?? 'member'}</span></div>
                <h3>{selectedCommunity.name}</h3>
                <p>{selectedCommunity.description || 'A shared space for your circle.'}</p>
                <div className="community-profile-stats"><div><strong>{selectedCommunity.memberCount.toLocaleString()}</strong><span>members</span></div><div><strong className="text-teal">{selectedCommunity.onlineCount.toLocaleString()}</strong><span>online</span></div></div>
              </div>
            </section>
            <section className="community-members">
              <div className="community-section-head"><div><span className="signal-label">People</span><h4>Members</h4></div><span>{(communityMembers ?? []).length}</span></div>
              <div className="community-member-list">
                {(communityMembers ?? []).slice().sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : a.role === 'admin' ? -1 : b.role === 'admin' ? 1 : a.displayName.localeCompare(b.displayName))).slice(0, 10).map((member) => (
                  <div key={member.id} className="community-member">
                    <Avatar name={member.displayName} avatarUrl={member.avatarUrl} color="violet" size="xs" status={member.status} showHoverCard={false} />
                    <span className="min-w-0 flex-1"><strong>{member.displayName}</strong><small>{member.role === 'member' ? 'Member' : member.role}</small></span>
                    {member.role !== 'member' ? <span className={`community-role ${member.role}`}>{member.role}</span> : <span className="member-presence" />}
                  </div>
                ))}
                {!communityMembers?.length ? <div className="community-empty">No members visible.</div> : null}
              </div>
            </section>
          </>
        ) : null}
      </aside>
      
      <Dialog open={moderationOpen} onOpenChange={setModerationOpen}>
        <DialogContent className="max-w-4xl" title="Moderation" description="Ban members, review bans, and inspect the audit trail.">
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <h4 className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#7d869d]">Members</h4>
              <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                {(communityMembers ?? []).filter((member) => member.id !== selectedCommunity?.ownerId).map((member) => (
                  <div key={member.id} className="flex items-center gap-2 rounded-[6px] border border-white/[0.05] bg-white/[0.018] px-2 py-1.5">
                    <Avatar name={member.displayName} avatarUrl={member.avatarUrl} color="violet" size="xs" status={member.status} showHoverCard={false} />
                    <span className="min-w-0 flex-1 truncate text-[10px] text-mist">{member.displayName}</span>
                    <span className="text-[8px] uppercase tracking-wider text-ghost">{member.role}</span>
                    {member.id !== session?.user.id && canModerate ? <button aria-label={`Ban ${member.displayName}`} onClick={() => setBanTarget({ id: member.id, displayName: member.displayName })} className="rounded-[3px] border border-rose/20 bg-rose/[0.06] px-1.5 py-0.5 text-[8px] font-bold text-rose hover:bg-rose/15"><Ban size={9} /> Ban</button> : null}
                  </div>
                ))}
              </div>
              {banTarget ? <div className="mt-3 rounded-[6px] border border-rose/20 bg-rose/[0.04] p-3"><div className="text-[10px] font-semibold text-white">Ban {banTarget.displayName}</div><Input value={banReason} onChange={(event) => setBanReason(event.target.value)} placeholder="Reason" maxLength={500} className="mt-2" /><div className="mt-2 flex gap-2"><Select value={banHours} onChange={(event) => setBanHours(event.target.value)}><option value="0">Permanent</option><option value="1">1 hour</option><option value="24">1 day</option><option value="168">7 days</option></Select><Button variant="danger" size="sm" onClick={() => void banMember()} disabled={moderationBusy}>{moderationBusy ? <Loader2 size={11} className="animate-spin" /> : 'Confirm ban'}</Button></div></div> : null}
            </div>
            <div>
              <h4 className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#7d869d]"><Ban size={10} /> Active bans</h4>
              <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">{(bans ?? []).length ? (bans ?? []).map((ban) => <div key={ban.userId} className="rounded-[6px] border border-white/[0.05] bg-white/[0.018] px-2 py-1.5"><div className="flex items-center justify-between gap-2"><span className="truncate text-[10px] text-mist">{ban.displayName}</span><button aria-label={`Unban ${ban.displayName}`} onClick={() => void unban(ban.userId)} className="text-[8px] font-bold text-teal">Unban</button></div><div className="mt-0.5 truncate text-[8px] text-ghost">{ban.reason || 'No reason'}</div></div>) : <div className="py-3 text-[9px] text-ghost">No active bans.</div>}</div>
              <h4 className="mt-4 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#7d869d]"><ScrollText size={10} /> Audit</h4>
              <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">{(auditEntries ?? []).slice(0, 12).map((entry) => <div key={entry.id} className="rounded-[6px] bg-white/[0.015] px-2 py-1.5 text-[9px] text-ghost"><span className="font-semibold text-mist">{entry.action}</span> {entry.actorName ?? 'system'} → {entry.targetName ?? '—'}<span className="ml-1 text-[8px]">{new Date(entry.createdAt).toLocaleString()}</span></div>)}{!auditEntries?.length ? <div className="py-2 text-[9px] text-ghost">No audit entries.</div> : null}</div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={channelDialogOpen} onOpenChange={setChannelDialogOpen}>
        <DialogContent title="New channel" description="Text, announcement, or voice. Channel admins can make it private and give it a badge.">
          <form onSubmit={createChannel} className="space-y-4">
            <div className="grid grid-cols-[1fr_130px] gap-3 max-sm:grid-cols-1">
              <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ghost">Name</span><Input value={newChannel.name} onChange={(event) => setNewChannel((current) => ({ ...current, name: event.target.value }))} placeholder="design-lab" required minLength={2} maxLength={40} /></label>
              <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ghost">Type</span><Select value={newChannel.kind} onChange={(event) => setNewChannel((current) => ({ ...current, kind: event.target.value as typeof current.kind }))}><option value="text">Text</option><option value="announcement">Announcement</option><option value="voice">Voice</option></Select></label>
            </div>
            <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ghost">Topic</span><Input value={newChannel.topic} onChange={(event) => setNewChannel((current) => ({ ...current, topic: event.target.value }))} maxLength={160} placeholder="What is this channel for?" /></label>
            <div className="grid grid-cols-[1fr_140px] gap-3">
              <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ghost">Badge</span><Input value={newChannel.badge} onChange={(event) => setNewChannel((current) => ({ ...current, badge: event.target.value.toUpperCase() }))} maxLength={24} placeholder="STAFF" /></label>
              <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ghost">Color</span><Select value={newChannel.badgeColor} onChange={(event) => setNewChannel((current) => ({ ...current, badgeColor: event.target.value }))}><option value="violet">Violet</option><option value="teal">Teal</option><option value="rose">Rose</option><option value="gold">Gold</option><option value="blue">Blue</option></Select></label>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.018] p-3"><div><div className="text-[11px] font-semibold text-white">Private channel</div><div className="text-[9px] text-ghost">Admins and invited members can see it.</div></div><Switch checked={newChannel.private} onCheckedChange={(value) => setNewChannel((current) => ({ ...current, private: value }))} /></div>
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setChannelDialogOpen(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={channelBusy}>{channelBusy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Create channel</Button></div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={settingsOpen} onOpenChange={(open) => { setSettingsOpen(open); if (!open) setSearchParams({}) }}>
        <DialogContent className="max-w-2xl" title="Channel settings" description="Community owners and admins can change these settings.">
          {selectedChannel ? <form onSubmit={saveChannel} className="space-y-4">
            <div className="flex items-center gap-3 rounded-[10px] border border-white/[0.06] bg-white/[0.018] p-3">
              {selectedChannel.iconUrl ? <img src={selectedChannel.iconUrl} alt="" className="h-12 w-12 rounded-[10px] object-cover" /> : <div className="flex h-12 w-12 items-center justify-center rounded-[10px] bg-white/[0.04] text-ghost"><Hash size={18} /></div>}
              <div className="min-w-0 flex-1"><div className="text-[11px] font-semibold text-white">Channel icon</div><div className="text-[9px] text-ghost">PNG, JPEG, or WebP · re-encoded to WebP</div></div>
              <input ref={channelIconRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadChannelIcon(file) }} />
              <Button type="button" variant="secondary" size="sm" onClick={() => channelIconRef.current?.click()} disabled={iconUploading}>{iconUploading ? <Loader2 size={12} className="animate-spin" /> : 'Change icon'}</Button>
            </div>
            <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ghost">Name</span><Input value={channelForm.name} onChange={(event) => setChannelForm((current) => ({ ...current, name: event.target.value }))} required minLength={3} maxLength={40} /></label>
            <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ghost">Topic</span><Input value={channelForm.topic} onChange={(event) => setChannelForm((current) => ({ ...current, topic: event.target.value }))} maxLength={160} /></label>
            <div className="grid grid-cols-[1fr_140px] gap-3">
              <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ghost">Badge</span><Input value={channelForm.badge} onChange={(event) => setChannelForm((current) => ({ ...current, badge: event.target.value.toUpperCase() }))} maxLength={24} placeholder="ANNOUNCEMENTS" /></label>
              <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ghost">Color</span><Select value={channelForm.badgeColor} onChange={(event) => setChannelForm((current) => ({ ...current, badgeColor: event.target.value }))}><option value="violet">Violet</option><option value="teal">Teal</option><option value="rose">Rose</option><option value="gold">Gold</option><option value="blue">Blue</option></Select></label>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.018] p-3"><div><div className="text-[11px] font-semibold text-white">Private channel</div><div className="text-[9px] text-ghost">Hide from community members who are not invited.</div></div><Switch checked={channelForm.private} onCheckedChange={(value) => setChannelForm((current) => ({ ...current, private: value }))} /></div>
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setSettingsOpen(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={channelBusy}>{channelBusy ? <Loader2 size={13} className="animate-spin" /> : <Settings2 size={13} />} Save changes</Button></div>
          </form> : null}
          {selectedChannel?.private ? (
            <div className="mt-4 border-t border-white/[0.06] pt-4">
              <div className="flex items-center justify-between"><div className="text-[11px] font-semibold text-white">Invited members</div><span className="text-[9px] text-ghost">{channelMembers?.length ?? 0}</span></div>
              <div className="mt-2 space-y-1.5">
                {(channelMembers ?? []).map((member) => <div key={member.userId} className="flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.018] px-2 py-1.5"><span className="min-w-0 flex-1 truncate text-[10px] text-mist">{member.displayName} <span className="text-ghost">@{member.handle}</span></span><button type="button" onClick={() => void removeInvite(member.userId)} className="text-ghost hover:text-rose" aria-label={`Remove ${member.displayName}`}><Trash2 size={12} /></button></div>)}
                {!channelMembers?.length ? <div className="text-[9px] text-ghost">No invited members yet.</div> : null}
                <div className="flex gap-2">
                  <Select value={inviteUserId} onChange={(event) => setInviteUserId(event.target.value)} className="flex-1"><option value="">Add a community member…</option>{(communityMembers ?? []).filter((member) => !channelMembers?.some((invited) => invited.userId === member.id)).map((member) => <option key={member.id} value={member.id}>{member.displayName}</option>)}</Select>
                  <Button type="button" variant="secondary" size="sm" disabled={!inviteUserId} onClick={() => void invite()}><UserPlus size={12} /> Add</Button>
                </div>
              </div>
            </div>
          ) : null}
          <div className="mt-4 border-t border-white/[0.06] pt-4">
            <div className="flex items-center justify-between"><div className="text-[11px] font-semibold text-white">Invite by email or link</div><span className="text-[9px] text-ghost">{(invites ?? []).filter((invite) => !invite.revokedAt && invite.uses < invite.maxUses && new Date(invite.expiresAt) > new Date()).length} active</span></div>
            <p className="mt-1 text-[9px] leading-relaxed text-ghost">One use, expires in 24 hours. Tokens are stored hashed and the invite grants Member access.</p>
            <div className="mt-2 flex gap-2"><Input value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="friend@example.com (optional)" type="email" /><Button type="button" variant="secondary" size="sm" onClick={() => void createInvite()}><Mail size={12} /> Create invite</Button></div>
            {(invites ?? []).filter((invite) => !invite.revokedAt && invite.uses < invite.maxUses && new Date(invite.expiresAt) > new Date()).slice(0, 4).map((invite) => <div key={invite.id} className="mt-1.5 flex items-center gap-2 rounded-[6px] border border-white/[0.05] bg-white/[0.018] px-2 py-1.5"><span className="min-w-0 flex-1 truncate text-[9px] text-mist">{invite.email ?? 'Shareable link'}</span><span className="text-[8px] text-ghost">{invite.uses}/{invite.maxUses} · {new Date(invite.expiresAt).toLocaleDateString()}</span><button type="button" onClick={() => void revokeInvite(invite.id)} className="text-ghost hover:text-rose" aria-label="Revoke invite"><Trash2 size={11} /></button></div>)}
            {createdInvite ? <div className="mt-2 rounded-[6px] border border-[#ffc94a]/15 bg-[#ffc94a]/[0.04] p-3"><div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[#ffc94a]"><KeyRound size={10} /> Invite link shown once</div><div className="mt-2 flex items-center gap-1.5"><code className="min-w-0 flex-1 truncate rounded bg-black/30 px-2 py-1 text-[9px] text-[#c5cbe0]">{createdInvite.url}</code><button type="button" onClick={() => void copy(createdInvite.url)} className="text-ghost hover:text-white" aria-label="Copy invite link"><Copy size={11} /></button></div><div className="mt-1 text-[8px] text-ghost">{createdInvite.emailSent ? 'Email sent through Resend.' : 'Copy and send this link.'}</div></div> : null}
          </div>
          {selectedChannel && selectedChannel.kind !== 'voice' ? (
            <div className="mt-4 border-t border-white/[0.06] pt-4">
              <div className="flex items-center justify-between"><div className="text-[11px] font-semibold text-white">Webhooks</div><span className="text-[9px] text-ghost">{(webhooks ?? []).length} active</span></div>
              <p className="mt-1 text-[9px] leading-relaxed text-ghost">Send messages into this channel from trusted services. The token is shown once and stored hashed.</p>
              <div className="mt-2 space-y-1.5">
                {(webhooks ?? []).map((webhook) => <div key={webhook.id} className="flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.018] px-2 py-1.5"><Link2 size={11} className="text-[#57e2c2]" /><span className="min-w-0 flex-1 truncate text-[10px] text-mist">{webhook.name}</span><span className="text-[8px] text-ghost">{webhook.lastUsedAt ? `used ${new Date(webhook.lastUsedAt).toLocaleDateString()}` : 'never used'}</span><button type="button" onClick={() => void deleteWebhook(webhook.id)} className="text-ghost hover:text-rose" aria-label={`Delete ${webhook.name}`}><Trash2 size={11} /></button></div>)}
                <div className="flex gap-2"><Input value={webhookName} onChange={(event) => setWebhookName(event.target.value)} placeholder="Webhook name" maxLength={80} /><Button type="button" variant="secondary" size="sm" disabled={!webhookName.trim()} onClick={() => void createWebhook()}><Plus size={12} /> Create</Button></div>
                {createdWebhook ? <div className="rounded-xl border border-[#ffc94a]/15 bg-[#ffc94a]/[0.04] p-3"><div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[#ffc94a]"><KeyRound size={10} /> Copy now — token shown once</div><div className="mt-2 flex items-center gap-1.5"><code className="min-w-0 flex-1 truncate rounded bg-black/30 px-2 py-1 text-[9px] text-[#c5cbe0]">{createdWebhook.endpoint}</code><button type="button" onClick={() => void copy(createdWebhook.endpoint)} className="text-ghost hover:text-white" aria-label="Copy endpoint"><Copy size={11} /></button></div><div className="mt-1 flex items-center gap-1.5"><code className="min-w-0 flex-1 truncate rounded bg-black/30 px-2 py-1 text-[9px] text-[#c5cbe0]">{createdWebhook.token}</code><button type="button" onClick={() => void copy(createdWebhook.token)} className="text-ghost hover:text-white" aria-label="Copy token"><Copy size={11} /></button></div><div className="mt-1 text-[8px] text-ghost">POST JSON {`{ "content": "..." }`} with header <code>x-webhook-token</code>.</div></div> : null}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

<CreateCommunityDialog open={dialogOpen} onOpenChange={setDialogOpen} name={name} setName={setName} tag={tag} setTag={setTag} description={description} setDescription={setDescription} submit={create} busy={busy} />
    </div>
  )
}

function Loader() {
  return <div className="h-6 w-6 animate-spin rounded-full border-2 border-violet-400/30 border-t-violet-300" />
}

function CreateCommunityDialog({
  open,
  onOpenChange,
  name,
  setName,
  tag,
  setTag,
  description,
  setDescription,
  submit,
  busy,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  name: string
  setName: (value: string) => void
  tag: string
  setTag: (value: string) => void
  description: string
  setDescription: (value: string) => void
  submit: (event: React.FormEvent) => void
  busy: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Create a community" description="Start a shared space with text and voice channels. Your community lives on the RiftPilot API.">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-[1fr_110px] gap-3">
            <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-mist">Name</span><Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Baron Lab" required minLength={3} maxLength={40} /></label>
            <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-mist">Tag</span><Input value={tag} onChange={(event) => setTag(event.target.value.toUpperCase())} placeholder="LAB" required minLength={2} maxLength={5} /></label>
          </div>
          <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-mist">Description</span><Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What belongs here?" rows={3} maxLength={160} required /></label>
          <div className="rounded-xl border border-gold/15 bg-gold/[0.04] p-3 text-[10px] leading-relaxed text-ghost">Community channels are live. Member counts come from actual RiftPilot members.</div>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}><Plus size={14} /> Create</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

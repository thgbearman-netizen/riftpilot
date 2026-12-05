import { useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  Bell,
  Check,
  ExternalLink,
  Globe2,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Monitor,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Shield,
  Trash2,
  UserPlus,
  UserRound,
  Volume2,
} from 'lucide-react'
import { toast } from 'sonner'
import type { PresenceStatus, Region, Role, UserPreferences } from '@shared/types'
import type { SessionInfo } from '@shared/server-api'
import { champions, championById } from '@shared/champions'
import { useAppStore } from '../store/app-store'
import { Button } from '../components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/Card'
import { Input, Select, Textarea } from '../components/ui/Input'
import { Switch } from '../components/ui/Switch'
import { Badge } from '../components/ui/Badge'
import { Avatar } from '../components/ui/Avatar'
import { Dialog, DialogContent } from '../components/ui/Dialog'
import { cn, getErrorMessage, relativeTime, roleLabel } from '../lib/utils'
import { clearSessionCache } from '../lib/session-cache'
import { playNotificationCue } from '../lib/notification-sound'

const REGIONS: Region[] = ['NA', 'EUW', 'EUNE', 'KR', 'BR', 'JP', 'OCE', 'TR', 'RU', 'LAN', 'LAS']
const ROLES: Role[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
const STATUSES: PresenceStatus[] = ['online', 'idle', 'dnd', 'offline']
const STATUS_LABELS: Record<PresenceStatus, string> = { online: 'Online', idle: 'Idle', dnd: 'Do not disturb', offline: 'Offline' }

type Tab = 'profile' | 'appearance' | 'notifications' | 'privacy'

export function SettingsPage() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab | null) ?? 'profile'
  const session = useAppStore((state) => state.session)
  const logout = useAppStore((state) => state.logout)
  const setSession = useAppStore((state) => state.setSession)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [deleteOpen, setDeleteOpen] = useState(false)

  if (!session) return null
  const user = session.user

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff8a8d]">Settings</div>
        <h2 className="mt-1 font-display text-xl font-black tracking-[-0.04em] text-white">Your account</h2>
        <p className="mt-1 text-sm text-[#858da4]">Profile, notifications, privacy, and sessions.</p>
      </div>

      <div className="settings-tabs">
        {([
          ['profile', 'Profile', UserRound],
          ['appearance', 'Appearance', Palette],
          ['notifications', 'Notifications', Bell],
          ['privacy', 'Privacy & account', Settings2],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} onClick={() => setParams({ tab: id })} className={tab === id ? 'is-active' : ''}>
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>

      {tab === 'profile' ? <ProfilePanel /> : null}
      {tab === 'appearance' ? <AppearancePanel /> : null}
      {tab === 'notifications' ? <NotificationsPanel /> : null}
      {tab === 'privacy' ? <PrivacyPanel /> : null}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2 text-[11px] text-[#858da4]"><Activity size={13} className="text-[#ff8a8d]" /> Connection and process status.</div>
          <div className="flex gap-2"><Button variant="secondary" size="sm" onClick={() => navigate('/settings/diagnostics')}>Diagnostics <ExternalLink size={12} /></Button><Button variant="ghost" size="sm" onClick={() => void logout()}><LogOut size={12} /> Sign out</Button></div>
        </CardContent>
      </Card>

      {tab === 'privacy' ? <Card className="border-[#ff5a5f]/15 bg-[#ff5a5f]/[0.025]">
        <CardHeader><div><CardTitle>Delete account</CardTitle><CardDescription>Revokes sessions, removes social data, and anonymizes your identity.</CardDescription></div><Trash2 size={16} className="text-[#ff8a8d]" /></CardHeader>
        <CardContent className="pt-3"><Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}><Trash2 size={13} /> Delete my account</Button></CardContent>
      </Card> : null}

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent title="Delete your account?" description="This cannot be undone. Active conversations will lose your membership and your public identity will become Deleted User.">
          <DeleteAccountConfirmation onClose={() => setDeleteOpen(false)} onDeleted={() => { void clearSessionCache(user.id); setDeleteOpen(false); setSession(null); queryClient.clear(); toast.success('Account deleted. A confirmation receipt is sent when email delivery is configured.') }} />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ProfilePanel() {
  const session = useAppStore((state) => state.session)!
  const updateProfile = useAppStore((state) => state.updateProfile)
  const uploadAvatar = useAppStore((state) => state.uploadAvatar)
  const user = session.user
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [displayName, setDisplayName] = useState(user.displayName)
  const [bio, setBio] = useState(user.bio)
  const [customStatus, setCustomStatus] = useState(user.customStatus)
  const [status, setStatus] = useState<PresenceStatus>(user.status)
  const [roles, setRoles] = useState<Role[]>(user.preferredRoles)
  const [favorites, setFavorites] = useState<string[]>(user.favoriteChampions)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviting, setInviting] = useState(false)

  const invite = async () => {
    setInviting(true)
    try {
      const result = await window.riftpilot.auth.createRegistrationInvite(inviteEmail)
      setInviteEmail('')
      toast.success(result.emailSent ? 'Invitation sent.' : 'Invitation created, but email delivery is not configured.')
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setInviting(false) }
  }

  const save = async () => {
    setSaving(true)
    setSaved(false)
    try {
      await updateProfile({ displayName, bio, customStatus, status, preferredRoles: roles, favoriteChampions: favorites })
      setSaved(true)
      window.setTimeout(() => setSaved(false), 1800)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div><CardTitle>Profile</CardTitle><CardDescription>Shown to friends and in shared spaces.</CardDescription></div>
          <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploadingAvatar} className="group relative rounded-full disabled:opacity-60" title="Upload a new avatar">
            <Avatar name={user.displayName} color={user.avatar} avatarUrl={user.avatarUrl} size="xl" status={user.status} />
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-[9px] font-semibold text-white opacity-0 transition group-hover:opacity-100">{uploadingAvatar ? '…' : 'Change'}</span>
          </button>
          <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            if (file.size > 5_000_000) { toast.error('Choose an image under 5 MB.'); return }
            if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast.error('Use a PNG, JPEG, or WebP image.'); return }
            setUploadingAvatar(true)
            try {
              const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file) })
              await uploadAvatar({ data, contentType: file.type as 'image/png' | 'image/jpeg' | 'image/webp' })
            } catch (error) { toast.error(getErrorMessage(error)) } finally { setUploadingAvatar(false) }
          }} />
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="grid grid-cols-2 gap-3 max-lg:grid-cols-1">
            <Field label="Display name"><Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={40} /></Field>
            <Field label="Handle"><Input value={`@${user.username}`} readOnly disabled /></Field>
          </div>
          <Field label="Bio"><Textarea value={bio} onChange={(event) => setBio(event.target.value)} maxLength={280} rows={3} /></Field>
          <div className="grid grid-cols-2 gap-3 max-lg:grid-cols-1">
            <Field label="Presence"><Select value={status} onChange={(event) => setStatus(event.target.value as PresenceStatus)}>{STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}</Select></Field>
            <Field label="Custom status"><Input value={customStatus} onChange={(event) => setCustomStatus(event.target.value)} maxLength={80} placeholder="Looking for a duo" /></Field>
          </div>
          <div>
            <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9ba3b8]">Preferred roles</div>
            <div className="flex flex-wrap gap-2">{ROLES.map((role) => <button key={role} onClick={() => setRoles((current) => current.includes(role) ? current.filter((value) => value !== role) : [...current, role])} className={cn('rounded-lg border px-3 py-1.5 text-[10px] font-semibold transition', roles.includes(role) ? 'border-[#ff5a5f]/30 bg-[#ff5a5f]/10 text-[#ffb1a8]' : 'border-white/[0.07] text-[#858da4] hover:text-white')}>{roleLabel(role)}</button>)}</div>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#9ba3b8]">Favorite champions</span><span className="text-[9px] text-[#68718a]">{favorites.length}/8</span></div>
            <div className="flex flex-wrap gap-2">
              {favorites.map((id) => { const champion = championById.get(id); return <button key={id} onClick={() => setFavorites((current) => current.filter((value) => value !== id))} className="flex items-center gap-1.5 rounded-lg border border-[#ffc94a]/20 bg-[#ffc94a]/[0.06] px-2 py-1 text-[10px] text-[#ffd979]">{champion?.name ?? id}<span className="text-[#7d869d]">×</span></button> })}
              {favorites.length < 8 ? <select value="" onChange={(event) => { if (event.target.value) setFavorites((current) => [...current, event.target.value]) }} className="h-7 rounded-lg border border-white/[0.07] bg-black/20 px-2 text-[10px] text-[#9ba3b8]"><option value="">Add champion…</option>{champions.filter((champion) => !favorites.includes(champion.id)).map((champion) => <option key={champion.id} value={champion.id}>{champion.name}</option>)}</select> : null}
            </div>
          </div>
          <div className="flex justify-end"><Button variant="primary" onClick={() => void save()} disabled={saving}>{saving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : <Save size={14} />} {saved ? 'Saved' : 'Save'}</Button></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Invite a new account</CardTitle><CardDescription>Send a one-time registration code to an email address.</CardDescription></div><UserPlus size={16} className="text-[#57e2c2]" /></CardHeader>
        <CardContent className="flex flex-wrap items-end gap-2 pt-3">
          <div className="min-w-[220px] flex-1"><Field label="Email address"><Input value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="friend@example.com" type="email" /></Field></div>
          <Button variant="primary" size="sm" disabled={inviting || !inviteEmail.trim()} onClick={() => void invite()}>{inviting ? <Loader2 size={12} className="animate-spin" /> : <UserPlus size={12} />} Send invite</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Google sign-in</CardTitle><CardDescription>Managed by Google. No password is stored.</CardDescription></div><Globe2 size={16} className="text-[#57e2c2]" /></CardHeader>
        <CardContent className="space-y-2 pt-3">
          <ReadRow label="Email" value={user.email ?? 'Not available'} />
          <ReadRow label="Handle" value={`@${user.username}`} />
          <ReadRow label="Member since" value={new Date(user.createdAt).toLocaleDateString()} />
          
        </CardContent>
      </Card>
    </div>
  )
}

function AppearancePanel() {
  const session = useAppStore((state) => state.session)!
  const updateProfile = useAppStore((state) => state.updateProfile)
  const [preferences, setPreferences] = useState<UserPreferences>(session.user.preferences)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const set = (patch: Partial<UserPreferences>) => { setSaved(false); setPreferences((current) => ({ ...current, ...patch })) }
  const save = async () => {
    setSaving(true)
    try { await updateProfile({ preferences }); setSaved(true); window.setTimeout(() => setSaved(false), 1800) } catch (error) { toast.error(getErrorMessage(error)) } finally { setSaving(false) }
  }
  return (
    <Card>
      <CardHeader><div><CardTitle>Appearance</CardTitle><CardDescription>Display and motion settings.</CardDescription></div><Monitor size={16} className="text-[#ff8a8d]" /></CardHeader>
      <CardContent className="space-y-4 pt-4">
        <SettingRow title="Compact density" description="Reduce vertical spacing in lists and cards."><Switch checked={preferences.density === 'compact'} onCheckedChange={(checked) => set({ density: checked ? 'compact' : 'comfortable' })} /></SettingRow>
        <SettingRow title="Reduce motion" description="Disable page and card animations."><Switch checked={preferences.reduceMotion} onCheckedChange={(value) => set({ reduceMotion: value })} /></SettingRow>
        <SettingRow title="Show activity" description="Let friends see when you are active."><Switch checked={preferences.showRiotActivity} onCheckedChange={(value) => set({ showRiotActivity: value })} /></SettingRow>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Accent"><Select value={preferences.theme} onChange={(event) => set({ theme: event.target.value as UserPreferences['theme'] })}><option value="rift-arcade">Coral signal</option><option value="rift-dark">Midnight</option></Select></Field>
        </div>
        <div className="flex justify-end"><Button variant="primary" onClick={() => void save()} disabled={saving}>{saving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : <Save size={14} />} {saved ? 'Saved' : 'Save'}</Button></div>
      </CardContent>
    </Card>
  )
}

function NotificationsPanel() {
  const session = useAppStore((state) => state.session)!
  const updateProfile = useAppStore((state) => state.updateProfile)
  const [preferences, setPreferences] = useState<UserPreferences>(session.user.preferences)
  const [permission, setPermission] = useState<NotificationPermission>(() => 'Notification' in window ? Notification.permission : 'denied')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const set = (patch: Partial<UserPreferences>) => { setSaved(false); setPreferences((current) => ({ ...current, ...patch })) }
  const requestNotificationAccess = async () => {
    if (!('Notification' in window)) return
    setPermission(await Notification.requestPermission())
  }
  const save = async () => {
    setSaving(true)
    try {
      if (preferences.desktopNotifications && 'Notification' in window && Notification.permission === 'default') setPermission(await Notification.requestPermission())
      await updateProfile({ preferences })
      setSaved(true)
      window.setTimeout(() => setSaved(false), 1800)
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setSaving(false) }
  }
  return (
    <Card>
      <CardHeader><div><CardTitle>Notifications</CardTitle><CardDescription>Choose which events interrupt you.</CardDescription></div><Bell size={16} className="text-[#ffc94a]" /></CardHeader>
      <CardContent className="space-y-4 pt-4">
        <SettingRow title="Desktop notifications" description="Show a message alert when the conversation is not open."><Switch checked={preferences.desktopNotifications} onCheckedChange={(value) => set({ desktopNotifications: value })} /></SettingRow>
        {preferences.desktopNotifications && permission !== 'granted' ? <div className="notification-permission"><span>{permission === 'denied' ? 'System notifications are blocked. Allow RiftPilot in system settings.' : 'System notifications need permission.'}</span><Button variant="secondary" size="sm" onClick={() => void requestNotificationAccess()}>{permission === 'denied' ? 'Retry' : 'Enable'}</Button></div> : null}
        <SettingRow title="Notification sound" description="Play for incoming messages and friend requests. Calls use a separate ring cue."><div className="flex items-center gap-2"><Button variant="ghost" size="sm" onClick={() => void playNotificationCue(0.5).then((played) => { if (!played) toast.error('The system blocked audio. Click Preview again after interacting with the app.') })} aria-label="Preview notification sound"><Volume2 size={12} /> Preview</Button><Switch checked={preferences.notificationSound} onCheckedChange={(value) => set({ notificationSound: value })} /></div></SettingRow>
        <SettingRow title="Mentions" description="Alert when someone mentions your handle."><Switch checked={preferences.mentionsOnly} onCheckedChange={(value) => set({ mentionsOnly: value })} /></SettingRow>
        <div className="flex justify-end"><Button variant="primary" onClick={() => void save()} disabled={saving}>{saving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : <Save size={14} />} {saved ? 'Saved' : 'Save'}</Button></div>
      </CardContent>
    </Card>
  )
}

function PrivacyPanel() {
  const session = useAppStore((state) => state.session)!
  const updateProfile = useAppStore((state) => state.updateProfile)
  const logout = useAppStore((state) => state.logout)
  const [privacy, setPrivacy] = useState(session.user.privacy)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [cacheOpen, setCacheOpen] = useState(false)
  const [cacheBusy, setCacheBusy] = useState(false)
  const { data: sessions } = useQuery<SessionInfo[]>({ queryKey: ['sessions'], queryFn: () => window.riftpilot.auth.sessions() })
  const { data: cacheAvailable } = useQuery<boolean>({ queryKey: ['cache-availability'], queryFn: () => window.riftpilot.cache.available() })
  const queryClient = useQueryClient()
  const set = (patch: Partial<typeof privacy>) => { setSaved(false); setPrivacy((current) => ({ ...current, ...patch })) }
  const save = async () => {
    setSaving(true)
    try { await updateProfile({ privacy }); setSaved(true); window.setTimeout(() => setSaved(false), 1800) } catch (error) { toast.error(getErrorMessage(error)) } finally { setSaving(false) }
  }
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><div><CardTitle>Privacy</CardTitle><CardDescription>Control what other people can see.</CardDescription></div><Shield size={16} className="text-[#57e2c2]" /></CardHeader>
        <CardContent className="space-y-4 pt-4">
          <SettingRow title="Public profile" description="Show your name, handle, and profile in search."><Switch checked={privacy.publicProfile} onCheckedChange={(value) => set({ publicProfile: value })} /></SettingRow>
          <SettingRow title="Show presence" description="Let friends see your presence."><Switch checked={privacy.showPresence} onCheckedChange={(value) => set({ showPresence: value })} /></SettingRow>
          <SettingRow title="Allow friend requests" description="Let people send friend requests."><Switch checked={privacy.allowFriendRequests} onCheckedChange={(value) => set({ allowFriendRequests: value })} /></SettingRow>
          <div className="flex justify-end"><Button variant="primary" onClick={() => void save()} disabled={saving}>{saving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : <Save size={14} />} {saved ? 'Saved' : 'Save'}</Button></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>Local cache</CardTitle><CardDescription>{cacheAvailable === false ? 'Cache is off because OS encryption is unavailable.' : 'Cached conversation summaries and profiles, encrypted on this device. Never includes tokens or settings.'}</CardDescription></div><Trash2 size={15} className="text-[#ff8a8d]" /></CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-3">
          <p className="text-[10px] leading-relaxed text-[#7d869d]">Clears local chat/profile cache only. Server messages, account data, and sign-in remain intact.</p>
          <Button variant="secondary" size="sm" onClick={() => setCacheOpen(true)}><Trash2 size={12} /> Clear local cache</Button>
        </CardContent>
      </Card>

      <Dialog open={cacheOpen} onOpenChange={setCacheOpen}>
        <DialogContent title="Clear local cache?" description="This removes cached conversations and profiles from this device. It does not delete server messages, account data, settings, or your session.">
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-[10px] leading-relaxed text-[#858da4]">
            The app will reload current data from the server after clearing.
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setCacheOpen(false)} disabled={cacheBusy}>Cancel</Button>
            <Button variant="danger" disabled={cacheBusy} onClick={async () => { setCacheBusy(true); try { await clearSessionCache(session.user.id); setCacheOpen(false); toast.success('Local cache cleared. Server data is unchanged.') } catch (error) { toast.error(getErrorMessage(error)) } finally { setCacheBusy(false) } }}>{cacheBusy ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} {cacheBusy ? 'Clearing…' : 'Clear cache'}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader><div><CardTitle>Sessions</CardTitle><CardDescription>Devices signed in to this account.</CardDescription></div><Button variant="danger" size="sm" onClick={() => void logout(true)}><LogOut size={12} /> Sign out everywhere</Button></CardHeader>
        <CardContent className="space-y-2 pt-3">
          {(sessions ?? []).map((item) => (
            <div key={item.id} className="flex items-center gap-3 rounded-xl border border-white/[0.055] bg-white/[0.018] p-3">
              <Monitor size={15} className="text-[#7d869d]" />
              <div className="min-w-0 flex-1"><div className="flex items-center gap-2 text-[11px] font-semibold text-white">{item.deviceName}{item.current ? <Badge tone="teal">This device</Badge> : null}</div><div className="mt-0.5 text-[9px] text-[#7d869d]">{item.userAgent || 'Unknown client'} · last used {relativeTime(item.lastUsedAt)} · expires {relativeTime(item.expiresAt)}</div></div>
              {!item.current ? <Button variant="ghost" size="sm" onClick={async () => { try { await window.riftpilot.auth.revokeSession(item.id) } catch (error) { toast.error(getErrorMessage(error)) } }}>Revoke</Button> : <Button variant="ghost" size="sm" onClick={() => void logout(false)}>Sign out this device</Button>}
            </div>
          ))}
          {!sessions?.length ? <div className="text-[10px] text-[#7d869d]">No active sessions returned.</div> : null}
        </CardContent>
      </Card>
    </div>
  )
}

function DeleteAccountConfirmation({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => void }) {
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-3">
      <p className="text-[10px] leading-relaxed text-[#858da4]">Your sessions are revoked and social data is removed. If email delivery is configured, a one-time receipt is sent to your verified account email after deletion succeeds.</p>
      <Input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Type DELETE to confirm" />
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" disabled={confirmation !== 'DELETE' || busy} onClick={async () => { setBusy(true); try { await window.riftpilot.auth.deleteAccount(); onDeleted() } catch (error) { toast.error(getErrorMessage(error)); setBusy(false) } }}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Delete permanently</Button></div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-[#9ba3b8]">{label}</span>{children}</label>
}

function ReadRow({ label, value }: { label: string; value: string }) {
  return <div className="read-row flex items-center justify-between gap-3 border-b border-white/[0.05] px-1 py-2.5 text-[10px]"><span className="text-[#7d869d]">{label}</span><span className="max-w-[70%] truncate font-medium text-[#9ba3b8]">{value}</span></div>
}

function SettingRow({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <div className="setting-row"><div><div className="text-[11px] font-semibold text-white">{title}</div><div className="mt-0.5 text-[10px] leading-relaxed text-[#7d869d]">{description}</div></div>{children}</div>
}

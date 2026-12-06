import { Check } from 'lucide-react'
import { BrandMark } from '../rift/BrandMark'
import { RiftBellIcon, RiftClientIcon, RiftCommunityIcon, RiftFriendsIcon, RiftHomeIcon, RiftMessageIcon, RiftSearchIcon, RiftSettingsIcon } from '../rift/RiftIcons'
import { useLocation, useNavigate } from 'react-router-dom'
import { Tooltip } from '../ui/Tooltip'
import { cn } from '../../lib/utils'
import { useAppStore } from '../../store/app-store'
import { useUnreadCount } from '../../lib/use-unread'
import { Avatar } from '../ui/Avatar'
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '../ui/Dropdown'
import { getErrorMessage } from '../../lib/utils'
import { toast } from 'sonner'

const primary = [
  { label: 'Home', path: '/', icon: RiftHomeIcon },
  { label: 'Friends', path: '/friends', icon: RiftFriendsIcon },
  { label: 'Direct Messages', path: '/messages', icon: RiftMessageIcon },
  { label: 'Communities', path: '/communities', icon: RiftCommunityIcon },
]

const utility = [{ label: 'Client', path: '/client', icon: RiftClientIcon }] as unknown as typeof primary

const statuses = [
  { id: 'online', label: 'Online', color: 'bg-teal' },
  { id: 'idle', label: 'Idle', color: 'bg-gold' },
  { id: 'dnd', label: 'Do not disturb', color: 'bg-rose' },
  { id: 'offline', label: 'Offline', color: 'bg-ghost' },
] as const

export function NavRail() {
  const location = useLocation()
  const navigate = useNavigate()
  const session = useAppStore((state) => state.session)
  const unread = useUnreadCount()
  const updateProfile = useAppStore((state) => state.updateProfile)
  const setStatus = async (status: (typeof statuses)[number]['id']) => { try { await updateProfile({ status }) } catch (error) { toast.error(getErrorMessage(error)) } }

  const isActive = (path: string) => (path === '/' ? location.pathname === '/' : location.pathname.startsWith(path))

  const renderItem = (item: (typeof primary)[number]) => {
    const Icon = item.icon
    const active = isActive(item.path)
    return (
      <Tooltip key={item.path} content={item.label} side="right">
        <button
          onClick={() => navigate(item.path)}
          aria-label={item.label}
          className={cn(
            'group relative flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-200',
            active
              ? 'bg-[#ff5a5f]/10 text-[#ffd8d6] shadow-[inset_0_0_0_1px_rgba(255,90,95,0.18)]'
              : 'text-ghost hover:bg-white/[0.055] hover:text-white',
          )}
        >
          {active ? <span className="absolute -left-[13px] h-5 w-[3px] rounded-r-full bg-[#ff5a5f]" /> : null}
          <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
          {item.path === '/messages' && unread ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-[3px] bg-[#ff5a5f] px-1 text-[8px] font-bold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          ) : null}
        </button>
      </Tooltip>
    )
  }

  return (
    <aside className="nav-rail relative z-30 flex w-[68px] shrink-0 flex-col items-center border-r border-white/[0.055] bg-[#080d1b]/95 px-3 pb-3 pt-3">
      <BrandMark size={32} className="nav-brand" />
      <div className="my-3 h-px w-7 bg-white/[0.07]" />
      <div className="flex flex-col items-center gap-1.5">{primary.map(renderItem)}</div>
      <div className="my-3 flex items-center gap-1">
        <span className="h-px w-5 bg-white/[0.06]" />
        <span className="text-[8px] font-bold uppercase tracking-widest text-ghost/50">Local</span>
        <span className="h-px w-5 bg-white/[0.06]" />
      </div>
      <div className="flex flex-col items-center gap-1.5">{utility.map(renderItem)}</div>
      <div className="flex-1" />
      <div className="mb-2 flex flex-col items-center gap-1.5">
        <Tooltip content="Search" side="right">
          <button
            onClick={() => useAppStore.getState().setCommandOpen(true)}
            aria-label="Search commands"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-ghost transition hover:bg-white/[0.055] hover:text-white"
          >
            <RiftSearchIcon size={18} />
          </button>
        </Tooltip>
        <Tooltip content="Settings" side="right">
          <button
            onClick={() => navigate('/settings')}
            aria-label="Settings"
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-xl transition',
              location.pathname.startsWith('/settings')
                ? 'bg-white/[0.08] text-white'
                : 'text-ghost hover:bg-white/[0.055] hover:text-white',
            )}
          >
            <RiftSettingsIcon size={18} />
          </button>
        </Tooltip>
      </div>
      <Dropdown>
        <DropdownTrigger asChild>
          <button className="relative mt-1 rounded-[8px] transition hover:scale-[1.04]" aria-label="Set profile status">
            <Avatar name={session?.user.displayName ?? 'Player'} color={session?.user.avatar} avatarUrl={session?.user.avatarUrl} size="md" status={session?.user.status} showHoverCard={false} />
          </button>
        </DropdownTrigger>
        <DropdownContent align="start" className="w-52">
          <DropdownLabel>Set status</DropdownLabel>
          {statuses.map((status) => <DropdownItem key={status.id} onSelect={() => void setStatus(status.id)}><span className={`h-2 w-2 rounded-[2px] ${status.color}`} /><span className="flex-1">{status.label}</span>{session?.user.status === status.id ? <Check size={12} className="text-teal" /> : null}</DropdownItem>)}
          <DropdownSeparator />
          <DropdownItem onSelect={() => navigate('/settings')}><RiftSettingsIcon size={14} /> Profile settings</DropdownItem>
        </DropdownContent>
      </Dropdown>
    </aside>
  )
}

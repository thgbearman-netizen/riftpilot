import { Check, ChevronUp, LogOut, Settings2, SlidersHorizontal, UserRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Avatar } from '../ui/Avatar'
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '../ui/Dropdown'
import { useAppStore } from '../../store/app-store'
import { getErrorMessage } from '../../lib/utils'

const statuses = [
  { id: 'online', label: 'Online', color: 'bg-teal' },
  { id: 'idle', label: 'Idle', color: 'bg-gold' },
  { id: 'dnd', label: 'Do not disturb', color: 'bg-rose' },
  { id: 'offline', label: 'Offline', color: 'bg-ghost' },
] as const

export function UserDock() {
  const session = useAppStore((state) => state.session)
  const updateProfile = useAppStore((state) => state.updateProfile)
  const logout = useAppStore((state) => state.logout)
  const navigate = useNavigate()
  if (!session) return null
  const user = session.user

  const setStatus = async (status: (typeof statuses)[number]['id']) => {
    try {
      await updateProfile({ status })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <div className="border-t border-white/[0.06] bg-[#0b0b11]/80 p-2.5">
      <div className="flex items-center gap-2 rounded-xl border border-transparent bg-white/[0.025] px-2 py-2 transition hover:border-white/[0.08]">
        <Dropdown>
          <DropdownTrigger asChild>
            <button aria-label="Set presence" className="rounded-[8px] transition hover:scale-[1.04]"><Avatar name={user.displayName} color={user.avatar} avatarUrl={user.avatarUrl} size="sm" status={user.status} showHoverCard={false} /></button>
          </DropdownTrigger>
          <DropdownContent>
            <DropdownLabel>Set status</DropdownLabel>
            {statuses.map((status) => <DropdownItem key={status.id} onSelect={() => void setStatus(status.id)}><span className={`h-2 w-2 rounded-[2px] ${status.color}`} /><span className="flex-1">{status.label}</span>{user.status === status.id ? <Check size={12} className="text-teal" /> : null}</DropdownItem>)}
          </DropdownContent>
        </Dropdown>
        <button onClick={() => navigate('/settings')} className="min-w-0 flex-1 text-left">
          <div className="truncate text-xs font-bold text-white">{user.displayName}</div>
          <div className="truncate text-[10px] text-ghost">
            {user.customStatus || (user.riotId ? user.riotId : `@${user.username}`)}
          </div>
        </button>
        <Dropdown>
          <DropdownTrigger asChild>
            <button
              className="flex h-7 w-7 items-center justify-center rounded-lg text-ghost transition hover:bg-white/[0.06] hover:text-white"
              aria-label="User menu"
            >
              <ChevronUp size={14} />
            </button>
          </DropdownTrigger>
          <DropdownContent>
            <DropdownItem onSelect={() => navigate('/settings')}>
              <Settings2 size={14} /> Account settings
            </DropdownItem>
            <DropdownItem onSelect={() => navigate('/settings?tab=privacy')}>
              <SlidersHorizontal size={14} /> Privacy controls
            </DropdownItem>
            <DropdownItem onSelect={() => navigate('/settings/diagnostics')}>
              <UserRound size={14} /> Connection diagnostics
            </DropdownItem>
            <DropdownSeparator />
            <DropdownItem
              danger
              onSelect={async () => {
                await logout()
                navigate('/')
              }}
            >
              <LogOut size={14} /> Sign out
            </DropdownItem>
          </DropdownContent>
        </Dropdown>
      </div>
    </div>
  )
}

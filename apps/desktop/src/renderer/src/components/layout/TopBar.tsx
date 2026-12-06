import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { RiftSearchIcon } from '../rift/RiftIcons'
import { Wordmark } from '../rift/BrandMark'
import { useAppStore } from '../../store/app-store'
import { Button } from '../ui/Button'
import { Tooltip } from '../ui/Tooltip'
import { Badge } from '../ui/Badge'
import { NotificationCenter } from '../social/NotificationCenter'

const PAGES: Record<string, { title: string; eyebrow?: string; description?: string }> = {
  '/': { title: 'Home', eyebrow: 'Home deck', description: 'Your friends, communities, and recent matches.' },
  '/friends': { title: 'Friends', eyebrow: 'Social', description: 'Friends and requests.' },
  '/messages': { title: 'Direct Messages', eyebrow: 'Social', description: 'Private conversations.' },
  '/communities': { title: 'Communities', eyebrow: 'Social', description: 'Your communities and channels.' },
  '/client': { title: 'Client', eyebrow: 'Local', description: 'Live client and autopilot.' },
  '/settings': { title: 'Settings', eyebrow: 'Account', description: 'Profile, notifications, privacy, and sessions.' },
  '/matches': { title: 'Match History', eyebrow: 'Review', description: 'Your cached matches.' },
  '/analyst': { title: 'Match Review', eyebrow: 'Review', description: 'Your last ten matches.' },
  '/champions': { title: 'Champion Pool', eyebrow: 'Review', description: 'Your champion record.' },
  '/loadouts': { title: 'Runes & Builds', eyebrow: 'Prepare', description: 'Runes and item builds.' },
  '/champion-select': { title: 'Draft Room', eyebrow: 'Prepare', description: 'Draft notes and picks.' },
  '/riot': { title: 'Riot Overview', eyebrow: 'Identity', description: 'Linked account and match data.' },
  '/settings/diagnostics': { title: 'Diagnostics', eyebrow: 'Settings', description: 'Connection and process status.' },
}

export function TopBar() {
  const location = useLocation()
  const sidebarCollapsed = useAppStore((state) => state.sidebarCollapsed)
  const setSidebarCollapsed = useAppStore((state) => state.setSidebarCollapsed)
  const bridge = useAppStore((state) => state.bridge)
  const session = useAppStore((state) => state.session)
  const connectionLabel = bridge?.api.sseConnected ? 'Live' : 'Reconnecting'

  const pageKey = location.pathname.startsWith('/messages/')
    ? '/messages'
    : location.pathname.startsWith('/communities/')
      ? '/communities'
      : location.pathname
  const page = PAGES[pageKey] ?? PAGES['/']!

  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between border-b border-white/[0.05] bg-[#080d1b]/86 px-4 backdrop-blur-xl">
      <div className="flex min-w-0 items-center gap-3">
        <Tooltip content={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}>
          <Button variant="ghost" size="icon-sm" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} aria-label="Toggle sidebar">
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </Button>
        </Tooltip>
        <div className="h-5 w-px bg-white/[0.07]" />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-ghost/80">{page.eyebrow}</span>
            <ChevronRight size={9} className="text-ghost/50" />
            <Wordmark compact className="w-[108px]" />
          </div>
          <div className="flex items-center gap-2">
            <h1 data-testid="page-title" className="truncate font-display text-[16px] font-extrabold tracking-[-0.03em] text-white">{page.title}</h1>
            {bridge && !bridge.api.sseConnected && session ? <Badge tone="gold">Reconnecting</Badge> : null}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <Button variant="ghost" size="icon" onClick={() => useAppStore.getState().setCommandOpen(true)} className="border border-white/[0.06]" aria-label="Open command search" title="Search (⌘K)"><RiftSearchIcon size={17} /></Button>
        <div className={bridge?.api.sseConnected ? 'topbar-signal live' : 'topbar-signal'} title={connectionLabel}><span />{connectionLabel}</div>
        <NotificationCenter />
      </div>
    </header>
  )
}

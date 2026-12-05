import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  ArrowUpDown,
  Compass,
  CornerDownLeft,
  Radio,
  Copy,
  Gamepad2,
  Hash,
  Home,
  MessageCircle,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ClipboardCheck,
  Swords,
  Trophy,
  Users,
  Wand2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent } from '../ui/Dialog'
import { useAppStore } from '../../store/app-store'
import { cn } from '../../lib/utils'

interface CommandItem {
  id: string
  label: string
  hint: string
  icon: React.ComponentType<{ size?: number }>
  group: string
  run: () => void | Promise<void>
}

export function CommandPalette() {
  const open = useAppStore((state) => state.commandOpen)
  const setOpen = useAppStore((state) => state.setCommandOpen)
  const session = useAppStore((state) => state.session)
  const setRealtime = useAppStore((state) => state.setRealtime)
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const { data: conversations } = useQuery({ queryKey: ['palette-conversations'], queryFn: () => window.riftpilot.social.allConversations(), enabled: open && Boolean(session) })
  const { data: friends } = useQuery({ queryKey: ['palette-friends'], queryFn: () => window.riftpilot.social.friends(), enabled: open && Boolean(session) })

  useEffect(() => {
    if (!open) return
    setSearch('')
    setIndex(0)
  }, [open])

  const go = (path: string) => {
    navigate(path)
    setOpen(false)
  }

  const commands = useMemo<CommandItem[]>(() => {
    const nav: CommandItem[] = [
      { id: 'home', label: 'Home', hint: 'Home deck', icon: Home, group: 'Navigate', run: () => go('/') },
      { id: 'friends', label: 'Friends', hint: 'People and requests', icon: Users, group: 'Navigate', run: () => go('/friends') },
      { id: 'messages', label: 'Direct Messages', hint: 'Open conversations', icon: MessageCircle, group: 'Navigate', run: () => go('/messages') },
      { id: 'communities', label: 'Communities', hint: 'Channels and discovery', icon: Compass, group: 'Navigate', run: () => go('/communities') },
      { id: 'riot', label: 'Riot Overview', hint: 'Linked identity and matches', icon: Shield, group: 'Navigate', run: () => go('/riot') },
      { id: 'draft', label: 'Draft Room', hint: 'Draft notes and picks', icon: Swords, group: 'Navigate', run: () => go('/champion-select') },
      { id: 'pool', label: 'Champion Pool', hint: 'Your champions', icon: Gamepad2, group: 'Navigate', run: () => go('/champions') },
      { id: 'loadouts', label: 'Runes & Builds', hint: 'Prepare a loadout', icon: Wand2, group: 'Navigate', run: () => go('/loadouts') },
      { id: 'matches', label: 'Match History', hint: 'Cached official matches', icon: Trophy, group: 'Navigate', run: () => go('/matches') },
      { id: 'analyst', label: 'Match review', hint: 'Last ten matches', icon: ClipboardCheck, group: 'Navigate', run: () => go('/analyst') },
      { id: 'settings', label: 'Settings', hint: 'Account and integrations', icon: Settings, group: 'Navigate', run: () => go('/settings') },
      { id: 'diagnostics', label: 'Diagnostics', hint: 'Server, SSE, and process health', icon: Activity, group: 'Navigate', run: () => go('/settings/diagnostics') },
    ]
    const conversationCommands: CommandItem[] = (conversations ?? []).slice(0, 10).map((conversation) => ({
      id: `conversation-${conversation.id}`,
      label: conversation.participantName,
      hint: conversation.lastMessage || (conversation.kind === 'channel' ? 'Community channel' : 'Direct message'),
      icon: conversation.kind === 'channel' ? Hash : MessageCircle,
      group: 'Conversations',
      run: () => {
        if (conversation.kind === 'channel' && conversation.communityId && conversation.channelId) go(`/communities/${conversation.communityId}/${conversation.channelId}`)
        else go(`/messages/${conversation.id}`)
      },
    }))
    const peopleCommands: CommandItem[] = (friends ?? []).slice(0, 8).map((friend) => ({
      id: `person-${friend.id}`,
      label: friend.displayName,
      hint: `@${friend.gameName} · ${friend.status}`,
      icon: Users,
      group: 'People',
      run: async () => {
        const conversation = await window.riftpilot.social.directConversation(friend.id)
        await window.riftpilot.social.markRead(conversation.id).catch(() => undefined)
        go(`/messages/${conversation.id}`)
      },
    }))
    const actions: CommandItem[] = []
    if (session) {
      actions.push({
        id: 'reconnect',
        label: 'Reconnect realtime stream',
        hint: 'Refresh SSE and presence',
        icon: RefreshCw,
        group: 'Actions',
        run: async () => {
          await window.riftpilot.realtime.reconnect()
          setRealtime(await window.riftpilot.realtime.status())
          setOpen(false)
        },
      })
      actions.push({
        id: 'copy-diag',
        label: 'Copy sanitized diagnostics',
        hint: 'No tokens or credentials',
        icon: Copy,
        group: 'Actions',
        run: async () => {
          await window.riftpilot.bridge.copyDiagnostics()
          setOpen(false)
        },
      })
    }
    return [...conversationCommands, ...peopleCommands, ...nav, ...actions]
  }, [conversations, friends, session, setOpen, setRealtime])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return commands
    return commands.filter((command) => `${command.label} ${command.hint} ${command.group}`.toLowerCase().includes(query))
  }, [commands, search])

  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, filtered.length - 1)))
  }, [filtered.length])

  useEffect(() => {
    if (!open) return
    const timeout = setTimeout(() => inputRef.current?.focus(), 30)
    return () => clearTimeout(timeout)
  }, [open])

  const execute = async (command: CommandItem | undefined) => {
    if (!command) return
    try {
      await command.run()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Command failed')
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title="Quick control" hideClose className="rift-command max-w-2xl p-0">
        <div className="rift-command-head">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="rift-command-mark" aria-hidden="true"><i /></span>
            <div className="min-w-0 flex-1">
              <div className="text-[9px] font-bold uppercase tracking-[.16em] text-[#ff8a8d]">Rift command</div>
              <input
                ref={inputRef}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') { event.preventDefault(); setIndex((current) => Math.min(filtered.length - 1, current + 1)) }
                  else if (event.key === 'ArrowUp') { event.preventDefault(); setIndex((current) => Math.max(0, current - 1)) }
                  else if (event.key === 'Enter') { event.preventDefault(); void execute(filtered[index]) }
                }}
                placeholder="Search pages, conversations, or actions"
                aria-label="Search commands"
                className="mt-1 h-7 w-full bg-transparent text-[15px] font-medium text-white outline-none placeholder:text-[#647086]"
              />
            </div>
          </div>
          <kbd className="rift-kbd">ESC</kbd>
        </div>
        <div className="flex items-center justify-between border-b border-white/[.06] px-4 py-2 text-[8px] font-bold uppercase tracking-[.13em] text-[#5f6c83]"><span>{filtered.length} {filtered.length === 1 ? 'command' : 'commands'}</span><span className="flex items-center gap-1"><ArrowUpDown size={10} /> navigate <span className="mx-1">·</span> <CornerDownLeft size={10} /> open</span></div>
        <div className="max-h-[390px] overflow-y-auto scrollbar-thin p-2">
          {filtered.length ? ['Conversations', 'People', 'Navigate', 'Actions'].map((group) => {
            const groupItems = filtered.filter((command) => command.group === group)
            if (!groupItems.length) return null
            return (
              <div key={group} className="mb-2 last:mb-0">
                <div className="flex items-center gap-2 px-2 pb-1 pt-2 text-[8px] font-bold uppercase tracking-[.16em] text-[#657187]"><span>{group}</span><span className="h-px flex-1 bg-white/[.05]" /></div>
                {groupItems.map((command) => {
                  const globalIndex = filtered.indexOf(command)
                  const Icon = command.icon
                  return (
                    <button key={command.id} onMouseEnter={() => setIndex(globalIndex)} onClick={() => void execute(command)} className={cn('rift-command-row', globalIndex === index && 'is-active')}>
                      <span className="rift-command-icon"><Icon size={14} /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-semibold text-white">{command.label}</span><span className="block truncate text-[9px] text-[#7d899e]">{command.hint}</span></span>
                      <span className="rift-command-group">{command.group}</span>
                      {globalIndex === index ? <CornerDownLeft size={12} className="text-[#ff9b9d]" /> : null}
                    </button>
                  )
                })}
              </div>
            )
          }) : <div className="flex flex-col items-center justify-center px-6 py-12 text-center"><Search size={20} className="text-[#5d6a80]" /><div className="mt-3 text-[12px] font-semibold text-white">Nothing matches “{search}”</div><div className="mt-1 text-[10px] text-[#768398]">Try a page name or an action.</div></div>}
        </div>
        <div className="flex items-center justify-between border-t border-white/[.06] px-4 py-2.5 text-[8px] text-[#5f6c83]"><span className="flex items-center gap-1.5"><Radio size={10} className="text-[#57e2c2]" /> Live workspace</span><span>Search covers this workspace</span></div>
      </DialogContent>
    </Dialog>
  )
}

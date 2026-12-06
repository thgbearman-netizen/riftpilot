import { useEffect, useRef, useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, LogOut, RefreshCw, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from './store/app-store'
import { AuthPage } from './pages/AuthPage'
import { AppShell } from './components/layout/AppShell'
import { Button } from './components/ui/Button'
import { LiveNotifications } from './components/social/LiveNotifications'
import { InviteHandler } from './components/social/InviteHandler'
import { BrandMark, Wordmark } from './components/rift/BrandMark'
import { HomePage } from './pages/HomePage'
import { FriendsPage } from './pages/FriendsPage'
import { MessagesPage } from './pages/MessagesPage'
import { CommunitiesPage } from './pages/CommunitiesPage'
import { ControllerPage } from './pages/ControllerPage'
import { SettingsPage } from './pages/SettingsPage'
import { DiagnosticsPage } from './pages/DiagnosticsPage'
import { InvitePage } from './pages/InvitePage'

function BootScreen({ error, retry }: { error?: string | null; retry: () => void }) {
  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden bg-[#080d1b]">
      <div className="absolute left-1/4 top-1/4 h-80 w-80 rounded-full bg-[#ff5a5f]/20 blur-[120px]" />
      <div className="absolute bottom-0 right-1/4 h-96 w-96 rounded-full bg-[#5ad2ff]/10 blur-[140px]" />
      <div className="relative flex flex-col items-center text-center">
        <div className="relative mb-6">
          <div className="absolute inset-0 animate-ping rounded-2xl bg-[#ff5a5f]/15" />
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-white/10 bg-[#131a2e]">
            <BrandMark size={38} />
          </div>
        </div>
        <Wordmark compact />
        {error ? (
          <div className="mt-8 max-w-sm">
            <p className="text-sm leading-relaxed text-[#ff9d9f]">{error}</p>
            <Button variant="secondary" size="sm" className="mt-4" onClick={retry}>
              <RefreshCw size={14} /> Retry startup
            </Button>
          </div>
        ) : (
          <div className="mt-8 flex items-center gap-2 text-xs text-[#858da4]">
            <Loader2 size={14} className="animate-spin" /> Connecting
          </div>
        )}
      </div>
    </div>
  )
}

function DataGate() {
  const gameDataError = useAppStore((state) => state.gameDataError)
  const loadGameData = useAppStore((state) => state.loadGameData)
  const logout = useAppStore((state) => state.logout)
  const [retrying, setRetrying] = useState(false)
  return (
    <div className="flex h-full items-center justify-center bg-[#080d1b] p-8">
      <div className="w-full max-w-md rounded-3xl border-2 border-white/[0.08] bg-[#11182a] p-7 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#ff5a5f]/20 bg-[#ff5a5f]/10">
          <WifiOff size={24} className="text-[#ff8a8d]" />
        </div>
        <h1 className="mt-5 font-display text-xl font-black text-white">Game data is unavailable</h1>
        <p className="mt-2 text-sm leading-relaxed text-[#949cb2]">
          {gameDataError ?? 'The backend could not deliver live Data Dragon data.'}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Button
            variant="primary"
            onClick={async () => {
              setRetrying(true)
              try {
                await loadGameData()
              } catch {
                // The store keeps the detailed error.
              } finally {
                setRetrying(false)
              }
            }}
            disabled={retrying}
          >
            {retrying ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Retry data sync
          </Button>
          <Button variant="ghost" onClick={() => void logout()}><LogOut size={14} /> Sign out</Button>
        </div>
      </div>
    </div>
  )
}

export function App() {
  const loading = useAppStore((state) => state.loading)
  const bootError = useAppStore((state) => state.bootError)
  const session = useAppStore((state) => state.session)
  const gameDataLoaded = useAppStore((state) => state.gameDataLoaded)
  const boot = useAppStore((state) => state.boot)
  const setBridge = useAppStore((state) => state.setBridge)
  const setRealtime = useAppStore((state) => state.setRealtime)
  const setSession = useAppStore((state) => state.setSession)
  const started = useRef(false)
  const queryClient = useQueryClient()

  useEffect(() => {
    if (started.current) return
    started.current = true
    void boot()
  }, [boot])

  useEffect(() => {
    if (!window.riftpilot?.bridge) return
    const unsubscribe = window.riftpilot.bridge.subscribe((state) => setBridge(state))
    return unsubscribe
  }, [setBridge])

  useEffect(() => {
    if (!window.riftpilot?.realtime) return
    const unsubscribeStatus = window.riftpilot.realtime.subscribeStatus((status) => setRealtime(status))
    const unsubscribeEvents = window.riftpilot.realtime.subscribe((event) => {
      const envelope = event as { type?: string; payload?: { conversationId?: string } }
      if (!envelope.type) return
      if (envelope.type.startsWith('message.')) {
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
        if (envelope.payload?.conversationId) void queryClient.invalidateQueries({ queryKey: ['messages', envelope.payload.conversationId] })
        void queryClient.invalidateQueries({ queryKey: ['dms'] })
        void queryClient.invalidateQueries({ queryKey: ['unread-count'] })
        void queryClient.invalidateQueries({ queryKey: ['all-conversations'] })
      } else if (envelope.type === 'presence.updated') {
        void queryClient.invalidateQueries({ queryKey: ['friends'] })
        void queryClient.invalidateQueries({ queryKey: ['dms'] })
        void queryClient.invalidateQueries({ queryKey: ['community-members'] })
      } else if (envelope.type.startsWith('friend.')) {
        void queryClient.invalidateQueries({ queryKey: ['friends'] })
        void queryClient.invalidateQueries({ queryKey: ['friend-requests'] })
        void queryClient.invalidateQueries({ queryKey: ['outgoing-requests'] })
        void queryClient.invalidateQueries({ queryKey: ['dms'] })
      } else if (envelope.type.startsWith('conversation.')) {
        void queryClient.invalidateQueries({ queryKey: ['dms'] })
        void queryClient.invalidateQueries({ queryKey: ['unread-count'] })
        void queryClient.invalidateQueries({ queryKey: ['all-conversations'] })
      } else if (envelope.type.startsWith('community.')) {
        void queryClient.invalidateQueries({ queryKey: ['communities'] })
        void queryClient.invalidateQueries({ queryKey: ['community-members'] })
      }
    })
    return () => {
      unsubscribeStatus()
      unsubscribeEvents()
    }
  }, [queryClient, setRealtime])

  useEffect(() => {
    if (!window.riftpilot?.auth) return
    const userId = session?.user.id
    return window.riftpilot.auth.onExpired(() => {
      if (userId) {
        localStorage.removeItem(`riftpilot.cache.v2.${userId}`)
        void window.riftpilot.cache.clear(userId).catch(() => undefined)
      }
      queryClient.clear()
      setSession(null)
      toast.error('Your session ended. Sign in with Google to continue.')
    })
  }, [queryClient, session?.user.id, setSession])

  if (loading) return <BootScreen error={bootError} retry={() => void boot()} />
  if (!session) return <AuthPage />

  return (
    <HashRouter>
      <LiveNotifications />
      <InviteHandler />
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="friends" element={<FriendsPage />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="messages/:conversationId" element={<MessagesPage />} />
          <Route path="communities" element={<CommunitiesPage />} />
          <Route path="communities/:communityId/:channelId" element={<CommunitiesPage />} />
          <Route path="client" element={<ControllerPage />} />
          <Route path="controller" element={<Navigate to="/client" replace />} />
          <Route path="invite/:token" element={<InvitePage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="settings/diagnostics" element={<DiagnosticsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}

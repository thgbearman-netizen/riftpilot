import { create } from 'zustand'
import type {
  AppInfo,
  AuthSession,
  BridgeState,
  UpdateProfileInput,
  UserProfile,
} from '@shared/types'
import type { BackendBootstrap, GameDataBootstrap, RealtimeStatus, ServerConfig } from '@shared/server-api'
import { setChampionData } from '@shared/champions'
import { getErrorMessage } from '../lib/utils'

type PendingRegistration = { id: string; email: string; expiresAt: string }
const PENDING_KEY = 'riftpilot:pending-registration'

function loadPendingRegistration(): PendingRegistration | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PendingRegistration
    if (!parsed.id || !parsed.email || !parsed.expiresAt || new Date(parsed.expiresAt).getTime() <= Date.now()) {
      localStorage.removeItem(PENDING_KEY)
      return null
    }
    return parsed
  } catch {
    localStorage.removeItem(PENDING_KEY)
    return null
  }
}

function savePendingRegistration(pending: PendingRegistration | null): void {
  if (!pending) localStorage.removeItem(PENDING_KEY)
  else localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
}

interface AppState {
  appInfo: AppInfo | null
  server: ServerConfig | null
  gameData: GameDataBootstrap | null
  session: AuthSession | null
  bridge: BridgeState | null
  realtime: RealtimeStatus | null
  loading: boolean
  signingIn: boolean
  pendingRegistration: PendingRegistration | null
  gameDataLoaded: boolean
  gameDataError: string | null
  bootError: string | null
  sidebarCollapsed: boolean
  commandOpen: boolean
  boot: () => Promise<void>
  googleSignIn: () => Promise<void>
  verifyRegistration: (pendingId: string, code: string) => Promise<void>
  cancelRegistration: () => void
  resendRegistration: (pendingId: string) => Promise<{ expiresAt: string; emailSent: boolean }>
  logout: (allDevices?: boolean) => Promise<void>
  refreshSession: () => Promise<void>
  refreshBackend: () => Promise<void>
  refreshBridge: () => Promise<void>
  loadGameData: () => Promise<void>
  setBridge: (bridge: BridgeState) => void
  setRealtime: (status: RealtimeStatus) => void
  setSession: (session: AuthSession | null) => void
  switchAccount: (accountId: string) => Promise<void>
  updateProfile: (input: UpdateProfileInput) => Promise<UserProfile>
  uploadAvatar: (input: { data: string; contentType: 'image/png' | 'image/jpeg' | 'image/webp' }) => Promise<UserProfile>
  applyProfile: (user: UserProfile) => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setCommandOpen: (open: boolean) => void
  clearBootError: () => void
}

function sessionFromBootstrap(data: BackendBootstrap): AuthSession {
  const current = data.sessions.find((session) => session.current) ?? data.sessions[0]
  return {
    user: data.user,
    riotAccounts: data.riotAccounts,
    activeRiotAccountId: data.activeRiotAccountId,
    expiresAt: current?.expiresAt ?? new Date(Date.now() + 86_400_000).toISOString(),
  }
}

const storedSidebar = localStorage.getItem('riftpilot:sidebar-collapsed') === '1'

export const useAppStore = create<AppState>((set, get) => ({
  appInfo: null,
  server: null,
  gameData: null,
  session: null,
  bridge: null,
  realtime: null,
  loading: true,
  signingIn: false,
  pendingRegistration: loadPendingRegistration(),
  gameDataLoaded: false,
  gameDataError: null,
  bootError: null,
  sidebarCollapsed: storedSidebar,
  commandOpen: false,

  loadGameData: async () => {
    try {
      const data = await window.riftpilot.gameData.bootstrap()
      setChampionData(data)
      set({ gameData: data, gameDataLoaded: true, gameDataError: null })
    } catch (error) {
      set({ gameDataLoaded: false, gameDataError: getErrorMessage(error) })
      throw error
    }
  },

  boot: async () => {
    set({ loading: true, bootError: null })
    try {
      const [appInfo, bootstrap] = await Promise.all([
        window.riftpilot.app.info(),
        window.riftpilot.app.bootstrap(),
      ])
      if (bootstrap.session) savePendingRegistration(null)
      set({
        appInfo,
        server: bootstrap.server,
        session: bootstrap.session,
        bridge: bootstrap.bridge,
        loading: false,
        bootError: null,
        pendingRegistration: bootstrap.session ? null : loadPendingRegistration(),
      })
      try {
        await get().loadGameData()
      } catch {
        // Authentication and diagnostics still work; protected pages show the data error.
      }
      if (bootstrap.session && !get().gameDataLoaded) {
        set({ bootError: get().gameDataError })
      }
    } catch (error) {
      set({ loading: false, bootError: getErrorMessage(error) })
    }
  },

  googleSignIn: async () => {
    set({ signingIn: true, bootError: null })
    try {
      const result = await window.riftpilot.auth.googleSignIn()
      if ('pending' in result) {
        savePendingRegistration(result.pending)
        set({ pendingRegistration: result.pending, signingIn: false })
        return
      }
      const [bridge, server] = await Promise.all([
        window.riftpilot.bridge.state(),
        window.riftpilot.app.serverConfig().catch(() => null),
      ])
      savePendingRegistration(null)
      set({ session: result, bridge, server, signingIn: false, pendingRegistration: null })
      if (!get().gameDataLoaded) await get().loadGameData()
    } catch (error) {
      set({ signingIn: false })
      throw error
    }
  },

  verifyRegistration: async (pendingId, code) => {
    set({ signingIn: true, bootError: null })
    try {
      const session = await window.riftpilot.auth.verifyRegistration(pendingId, code)
      const [bridge, server] = await Promise.all([window.riftpilot.bridge.state(), window.riftpilot.app.serverConfig().catch(() => null)])
      savePendingRegistration(null)
      set({ session, bridge, server, signingIn: false, pendingRegistration: null })
      if (!get().gameDataLoaded) await get().loadGameData()
    } catch (error) { set({ signingIn: false }); throw error }
  },

  resendRegistration: async (pendingId) => {
    return window.riftpilot.auth.resendRegistration(pendingId)
  },

  cancelRegistration: () => {
    savePendingRegistration(null)
    set({ pendingRegistration: null, signingIn: false })
  },

  logout: async (allDevices) => {
    const current = get().session
    await window.riftpilot.auth.logout(allDevices)
    if (current) {
      localStorage.removeItem(`riftpilot.cache.v2.${current.user.id}`)
      await window.riftpilot.cache.clear(current.user.id).catch(() => undefined)
    }
    savePendingRegistration(null)
    const bridge = await window.riftpilot.bridge.state()
    set({ session: null, bridge, realtime: null, pendingRegistration: null })
  },

  refreshSession: async () => {
    const session = await window.riftpilot.auth.restore()
    if (!session) {
      set({ session: null })
      return
    }
    set({ session })
    await get().refreshBridge()
  },

  refreshBackend: async () => {
    const data = await window.riftpilot.auth.backendBootstrap()
    set({ session: sessionFromBootstrap(data) })
  },

  refreshBridge: async () => {
    const bridge = await window.riftpilot.bridge.state()
    set({ bridge })
  },

  setBridge: (bridge) => set({ bridge }),
  setRealtime: (status) => set({ realtime: status }),
  setSession: (session) => set({ session }),

  switchAccount: async (accountId) => {
    await window.riftpilot.riot.setActive(accountId)
    await get().refreshBackend()
    await get().refreshBridge()
  },

  updateProfile: async (input) => {
    const user = await window.riftpilot.auth.updateProfile(input)
    const current = get().session
    if (current) set({ session: { ...current, user } })
    return user
  },

  uploadAvatar: async (input) => {
    const user = await window.riftpilot.auth.uploadAvatar(input)
    const current = get().session
    if (current) set({ session: { ...current, user } })
    return user
  },

  applyProfile: (user) => {
    const current = get().session
    if (current) set({ session: { ...current, user } })
  },

  setSidebarCollapsed: (collapsed) => {
    localStorage.setItem('riftpilot:sidebar-collapsed', collapsed ? '1' : '0')
    set({ sidebarCollapsed: collapsed })
  },

  setCommandOpen: (open) => set({ commandOpen: open }),
  clearBootError: () => set({ bootError: null }),
}))

export function useActiveAccount() {
  return useAppStore((state) => {
    const session = state.session
    if (!session) return null
    return session.riotAccounts.find((account) => account.id === session.activeRiotAccountId) ?? session.riotAccounts[0] ?? null
  })
}

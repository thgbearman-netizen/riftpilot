import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadDesktopConfig } from '../src/main/config.ts'
import { ServerClient } from '../src/main/server/client.ts'
import { LocalBridge } from '../src/main/bridge/index.ts'
import { updateProfileSchema } from '../src/main/ipc/schemas.ts'

function tokenStore() {
  let token: string | null = null
  return {
    saveRefreshToken(value: string) {
      token = value
    },
    loadRefreshToken() {
      return token
    },
    clear() {
      token = null
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.RIFTPILOT_API_URL
})

describe('desktop configuration', () => {
  it('accepts a loopback HTTP backend', () => {
    process.env.RIFTPILOT_API_URL = 'http://127.0.0.1:8787'
    expect(loadDesktopConfig().apiBaseUrl).toBe('http://127.0.0.1:8787')
  })

  it('rejects insecure remote backends', () => {
    process.env.RIFTPILOT_API_URL = 'http://example.com'
    expect(() => loadDesktopConfig()).toThrow(/HTTPS/)
  })

  it('rejects malformed URLs', () => {
    process.env.RIFTPILOT_API_URL = 'not a url'
    expect(() => loadDesktopConfig()).toThrow(/valid URL/)
  })
})

describe('desktop profile schema', () => {
  it('preserves notification preferences through IPC validation', () => {
    const parsed = updateProfileSchema.parse({
      preferences: {
        desktopNotifications: true,
        notificationSound: false,
        mentionsOnly: true,
        reduceMotion: true,
      },
    })
    expect(parsed.preferences).toMatchObject({
      desktopNotifications: true,
      notificationSound: false,
      mentionsOnly: true,
      reduceMotion: true,
    })
  })
})

describe('backend client', () => {
  it('reports health from the backend', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200, headers: { 'content-type': 'application/json' } })))
    const client = new ServerClient('http://127.0.0.1:8787', tokenStore() as never, 'test', () => undefined)
    await expect(client.health()).resolves.toMatchObject({ ok: true, error: null })
  })

  it('requires a session for authenticated requests', async () => {
    const client = new ServerClient('http://127.0.0.1:8787', tokenStore() as never, 'test', () => undefined)
    await expect(client.request('/v1/riot/accounts')).rejects.toMatchObject({ status: 401, code: 'not_authenticated' })
  })

  it('revokes the server session when only a refresh token is available', async () => {
    const tokens = { loadRefreshToken: () => 'refresh-token', saveRefreshToken: vi.fn(), clear: vi.fn() }
    const calls: Array<{ url: string; auth: string | null }> = []
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, auth: new Headers(init?.headers).get('authorization') })
      if (url.endsWith('/v1/auth/refresh')) {
        return new Response(JSON.stringify({ accessToken: 'fresh-access', refreshToken: 'fresh-refresh', expiresIn: 900 }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response(null, { status: 204 })
    }))
    const client = new ServerClient('http://127.0.0.1:8787', tokens as never, 'test', () => undefined)
    await client.clearSession(true)
    expect(calls.map((call) => new URL(call.url).pathname)).toEqual(['/v1/auth/refresh', '/v1/auth/logout'])
    expect(calls[1]?.auth).toBe('Bearer fresh-access')
    expect(tokens.clear).toHaveBeenCalled()
  })

  it('keeps the stored refresh token through a transient backend failure', async () => {
    const tokens = { value: 'refresh-token', loadRefreshToken() { return this.value }, saveRefreshToken: vi.fn(), clear: vi.fn() }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'temporarily unavailable' }), { status: 503, headers: { 'content-type': 'application/json' } })))
    const client = new ServerClient('http://127.0.0.1:8787', tokens as never, 'test', () => undefined)
    await expect(client.restore()).resolves.toBe(false)
    expect(tokens.clear).not.toHaveBeenCalled()
  })

  it('stores the refresh token after a desktop code exchange', async () => {
    const tokens = tokenStore()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresIn: 900,
      session: { id: 'session-1', deviceName: 'test', userAgent: '', createdAt: new Date().toISOString(), lastUsedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 900000).toISOString(), current: true },
      user: { id: 'user-1', username: 'pilot', displayName: 'Pilot', email: null, avatar: 'violet', avatarUrl: null, banner: '', bio: '', status: 'online', customStatus: '', riotId: null, favoriteChampions: [], preferredRoles: [], privacy: { publicProfile: false, showPresence: true, showRiotRank: true, allowFriendRequests: true }, preferences: { density: 'comfortable', reduceMotion: false, showRiotActivity: true, shareMatchHistory: false, theme: 'rift-dark' }, createdAt: new Date().toISOString() },
    }), { status: 200, headers: { 'content-type': 'application/json' } })))
    const client = new ServerClient('http://127.0.0.1:8787', tokens as never, 'test', () => undefined)
    await client.exchangeDesktopCode('one-time-code')
    expect(tokens.loadRefreshToken('http://127.0.0.1:8787')).toBe('refresh-token')
  })
})

describe('local bridge diagnostics', () => {
  it('reports API mode without inferring a Riot session from processes', async () => {
    const server = {
      baseUrl: 'http://127.0.0.1:8787',
      hasSession: true,
      currentServerConfig: { riotEnabled: false },
      health: async () => ({ ok: true, latencyMs: 11, error: null }),
    }
    const realtime = {
      status: () => ({ connected: true, lastEventId: 4, lastEventAt: new Date().toISOString(), reconnects: 1, error: null }),
    }
    const detector = { detect: async () => ({ riotClientDetected: false, leagueClientDetected: false, checkedAt: new Date().toISOString(), platform: 'darwin' as const, processes: [], installHints: [] }) }
    const bridge = new LocalBridge(server as never, realtime as never, '0.2.0', () => undefined, detector as never)
    const state = await bridge.refresh()
    expect(state.mode).toBe('API')
    expect(state.connected).toBe(true)
    expect(state.api.latencyMs).toBe(11)
    expect(state.adapters.find((adapter) => adapter.id === 'league-client-local')?.state).toBe('not_detected')
    const diagnostics = bridge.diagnosticsText()
    expect(diagnostics).toContain('RiftPilot sanitized diagnostics')
    expect(diagnostics).toContain('Local match session')
    expect(diagnostics).not.toContain('lockfile')
    expect(diagnostics).not.toContain('access-token')
  })

  it('surfaces backend failure as an offline bridge', async () => {
    const server = {
      baseUrl: 'http://127.0.0.1:8787',
      hasSession: false,
      currentServerConfig: null,
      health: async () => ({ ok: false, latencyMs: 0, error: 'Backend unreachable' }),
    }
    const realtime = {
      status: () => ({ connected: false, lastEventId: 0, lastEventAt: null, reconnects: 0, error: 'offline' }),
    }
    const bridge = new LocalBridge(server as never, realtime as never, '0.2.0', () => undefined)
    const state = await bridge.refresh()
    expect(state.mode).toBe('OFFLINE')
    expect(state.connected).toBe(false)
    expect(state.lastError).toContain('Backend unreachable')
    expect(bridge.getEvents(10).some((event) => event.type === 'SYNC_FAILED')).toBe(true)
  })
})

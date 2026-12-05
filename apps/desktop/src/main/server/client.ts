import { EventEmitter } from 'node:events'
import type { AuthResult, GoogleAuthResult } from '@riftpilot/shared'
import type { ServerConfig } from '@riftpilot/shared'
import type { TokenStore } from './token-store.ts'

export class BackendError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'BackendError'
    this.status = status
    this.code = code
    this.details = details
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  auth?: boolean
  retry?: boolean
  timeoutMs?: number
}

export interface ServerHealth {
  ok: boolean
  latencyMs: number
  error: string | null
}

export class ServerClient {
  readonly events = new EventEmitter()
  private accessToken: string | null = null
  private accessExpiresAt = 0
  private refreshToken: string | null = null
  private refreshPromise: Promise<void> | null = null
  private refreshTimer: NodeJS.Timeout | null = null
  private serverConfig: ServerConfig | null = null

  constructor(
    readonly baseUrl: string,
    private readonly tokens: TokenStore,
    private readonly deviceName: string,
    private readonly log: (level: 'info' | 'warn' | 'error', message: string) => void,
  ) {}

  get hasSession(): boolean {
    return Boolean(this.refreshToken)
  }

  hasStoredSession(): boolean {
    return Boolean(this.tokens.loadRefreshToken(this.baseUrl))
  }

  get currentServerConfig(): ServerConfig | null {
    return this.serverConfig
  }

  apply(config: ServerConfig): void {
    this.serverConfig = config
  }

  async serverConfigOrFetch(force = false): Promise<ServerConfig> {
    if (this.serverConfig && !force) return this.serverConfig
    const config = await this.request<ServerConfig>('/v1/server-config', { auth: false, retry: false })
    this.serverConfig = config
    return config
  }

  private clearRefreshTimer(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    this.refreshTimer = null
  }

  private scheduleRefresh(expiresInSeconds: number): void {
    this.clearRefreshTimer()
    const delayMs = Math.max(30_000, (Math.max(60, expiresInSeconds) - 60) * 1000)
    this.refreshTimer = setTimeout(() => {
      void this.refresh().catch((error) => {
        this.log('warn', `Proactive session refresh failed: ${error instanceof Error ? error.message : String(error)}`)
      })
    }, delayMs)
    this.refreshTimer.unref?.()
  }

  private applyAuth(result: AuthResult | { accessToken: string; refreshToken: string; expiresIn: number }): void {
    this.accessToken = result.accessToken
    this.accessExpiresAt = Date.now() + result.expiresIn * 1000
    this.refreshToken = result.refreshToken
    this.tokens.saveRefreshToken(result.refreshToken, this.baseUrl)
    this.scheduleRefresh(result.expiresIn)
    this.events.emit('refreshed', { expiresIn: result.expiresIn })
  }

  async restore(): Promise<boolean> {
    const stored = this.tokens.loadRefreshToken(this.baseUrl)
    if (!stored) return false
    this.refreshToken = stored
    try {
      await this.refresh()
      return true
    } catch (error) {
      if (error instanceof BackendError && (error.status === 401 || error.status === 403)) {
        this.accessToken = null
        this.refreshToken = null
        this.clearRefreshTimer()
        this.tokens.clear()
      }
      return false
    }
  }

  async refresh(): Promise<void> {
    if (this.refreshPromise) return this.refreshPromise
    const token = this.refreshToken ?? this.tokens.loadRefreshToken(this.baseUrl)
    if (!token) throw new BackendError(401, 'no_refresh_token', 'No saved session.')
    this.refreshPromise = (async () => {
      try {
        const response = await this.request<{ accessToken: string; refreshToken: string; expiresIn: number }>(
          '/v1/auth/refresh',
          { method: 'POST', body: { refreshToken: token, deviceName: this.deviceName }, auth: false, retry: false },
        )
        this.applyAuth(response)
      } catch (error) {
        const authenticatedFailure = error instanceof BackendError && (error.status === 401 || error.status === 403)
        if (authenticatedFailure) {
          this.accessToken = null
          this.refreshToken = null
          this.clearRefreshTimer()
          this.tokens.clear()
          this.events.emit('auth-expired', error)
        }
        throw error
      } finally {
        this.refreshPromise = null
      }
    })()
    return this.refreshPromise
  }

  async accessTokenForRequest(): Promise<string | null> {
    if (this.accessToken && this.accessExpiresAt - Date.now() > 30_000) return this.accessToken
    if (this.refreshToken) {
      await this.refresh()
      return this.accessToken
    }
    return null
  }

  acceptAuth(result: AuthResult): void {
    this.applyAuth(result)
  }

  async exchangeDesktopCode(code: string): Promise<GoogleAuthResult> {
    const result = await this.request<GoogleAuthResult>('/v1/auth/desktop/exchange', {
      method: 'POST',
      body: { code, deviceName: this.deviceName },
      auth: false,
      retry: false,
    })
    if ('accessToken' in result) this.applyAuth(result)
    return result
  }

  async clearSession(notifyServer = false, allDevices = false): Promise<void> {
    if (notifyServer) {
      this.refreshToken ??= this.tokens.loadRefreshToken(this.baseUrl)
      try {
        // request() refreshes when only the refresh token is present, so sign-out
        // still revokes the server session instead of leaving it valid remotely.
        await this.request('/v1/auth/logout', {
          method: 'POST',
          body: { allDevices },
          auth: true,
          retry: true,
        })
      } catch {
        // Local credential removal is authoritative even if the server is unreachable.
      }
    }
    this.accessToken = null
    this.refreshToken = null
    this.accessExpiresAt = 0
    this.clearRefreshTimer()
    this.tokens.clear()
    this.events.emit('signed-out')
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const method = options.method ?? 'GET'
    const auth = options.auth !== false
    const retry = options.retry !== false
    if (auth && !this.accessToken && this.refreshToken) await this.refresh()
    const token = auth ? this.accessToken : null
    if (auth && !token) throw new BackendError(401, 'not_authenticated', 'Sign in to continue.')
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 20_000)
    try {
      const response = await fetch(new URL(path, this.baseUrl), {
        method,
        headers: {
          accept: 'application/json',
          ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          'user-agent': 'RiftPilotDesktop/0.2',
        },
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
        signal: controller.signal,
      })
      if (response.status === 401 && auth && retry) {
        await this.refresh()
        return this.request<T>(path, { ...options, retry: false })
      }
      const contentType = response.headers.get('content-type') ?? ''
      const payload = response.status === 204
        ? null
        : contentType.includes('application/json')
          ? await response.json()
          : await response.text()
      if (!response.ok) {
        const errorPayload = payload as { error?: string; code?: string; details?: unknown } | null
        throw new BackendError(
          response.status,
          errorPayload?.code ?? 'backend_error',
          errorPayload?.error ?? `Backend returned HTTP ${response.status}.`,
          errorPayload?.details,
        )
      }
      return payload as T
    } catch (error) {
      if (error instanceof BackendError) throw error
      if (error instanceof Error && error.name === 'AbortError') {
        throw new BackendError(504, 'backend_timeout', 'The RiftPilot backend did not respond in time.')
      }
      throw new BackendError(503, 'backend_unreachable', 'The RiftPilot backend is unreachable. Start the API and try again.')
    } finally {
      clearTimeout(timeout)
    }
  }

  async health(): Promise<ServerHealth> {
    const started = Date.now()
    try {
      const response = await this.request<{ status: string }>('/health', { auth: false, retry: false, timeoutMs: 4000 })
      return { ok: response.status === 'ok', latencyMs: Date.now() - started, error: response.status === 'ok' ? null : 'Degraded' }
    } catch (error) {
      return { ok: false, latencyMs: Date.now() - started, error: error instanceof Error ? error.message : 'Backend unreachable' }
    }
  }
}

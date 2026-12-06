import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import type {
  AdapterHealth,
  BridgeState,
  DiagnosticEvent,
  ProcessSnapshot,
} from '@riftpilot/shared'
import type { ServerClient } from '../server/client.ts'
import type { RealtimeClient } from '../server/realtime.ts'
import { ProcessDetector } from './process-detector.ts'
import { RiotUpdateMonitor } from './riot-update.ts'

const EMPTY_PROCESS = (): ProcessSnapshot => ({
  riotClientDetected: false,
  leagueClientDetected: false,
  checkedAt: new Date().toISOString(),
  platform: process.platform,
  processes: [],
  installHints: [],
})

export class LocalBridge {
  private readonly events = new EventEmitter()
  private processSnapshot: ProcessSnapshot = EMPTY_PROCESS()
  private readonly updateMonitor = new RiotUpdateMonitor()
  private updateSnapshot = this.updateMonitor.read()
  private health = { ok: false, latencyMs: 0, error: 'Not checked yet' as string | null }
  private lastSyncAt: string | null = null
  private lastError: string | null = null
  private eventsLog: DiagnosticEvent[] = []
  private timer: NodeJS.Timeout | null = null
  private refreshing = false
  private readonly recent = new Map<string, number>()

  constructor(
    private readonly server: ServerClient,
    private readonly realtime: RealtimeClient,
    private readonly appVersion: string,
    private readonly log: (level: 'info' | 'warn' | 'error', message: string) => void,
    private readonly detector: ProcessDetector = new ProcessDetector(),
  ) {}

  private adapters(): AdapterHealth[] {
    const sse = this.realtime.status()
    return [
      {
        id: 'backend-api',
        name: 'RiftPilot API',
        state: this.health.ok ? 'healthy' : 'error',
        detail: this.health.ok ? `${this.health.latencyMs}ms round trip` : this.health.error ?? 'Unreachable',
        requiresApproval: false,
      },
      {
        id: 'sse-stream',
        name: 'Realtime SSE',
        state: this.server.hasSession ? (sse.connected ? 'healthy' : sse.error ? 'error' : 'available') : 'not_configured',
        detail: this.server.hasSession ? (sse.connected ? 'Event stream connected' : sse.error ?? 'Connecting') : 'Sign in to open the event stream',
        requiresApproval: false,
      },
      {
        id: 'riot-client-process',
        name: 'Local Riot process detector',
        state: this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected ? 'healthy' : 'not_detected',
        detail: this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected
          ? 'A Riot or League process is visible.'
          : 'No Riot or League process detected.',
        requiresApproval: false,
      },
      {
        id: 'official-riot-api',
        name: 'Official Riot API',
        state: this.server.currentServerConfig?.riotEnabled ? 'available' : 'not_configured',
        detail: this.server.currentServerConfig?.riotEnabled
          ? 'Server-side Riot API key configured. Account ownership is unverified without Riot Sign-On.'
          : 'No Riot developer key configured on the backend.',
        requiresApproval: true,
      },
      {
        id: 'data-dragon',
        name: 'Data Dragon',
        state: this.health.ok ? 'available' : 'error',
        detail: this.health.ok ? 'Live static data is served by the backend cache.' : 'Backend unreachable.',
        requiresApproval: false,
      },
      {
        id: 'league-client-local',
        name: 'Local match session',
        state: this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected ? 'available' : 'not_detected',
        detail: this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected ? 'Riot Client is running. No live match session is attached.' : 'No local session.',
        requiresApproval: false,
      },
    ]
  }

  state(): BridgeState {
    const sse = this.realtime.status()
    const signedIn = this.server.hasSession
    return {
      mode: this.health.ok ? 'API' : 'OFFLINE',
      connected: this.health.ok && signedIn,
      api: {
        reachable: this.health.ok,
        latencyMs: this.health.ok ? this.health.latencyMs : null,
        sseConnected: sse.connected,
        serverUrl: this.server.baseUrl,
        error: this.health.error ?? sse.error,
      },
      process: { ...this.processSnapshot, processes: [...this.processSnapshot.processes], installHints: [...this.processSnapshot.installHints] },
      update: { ...this.updateSnapshot },
      adapters: this.adapters(),
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError ?? this.health.error ?? sse.error,
      updatedAt: new Date().toISOString(),
    }
  }

  getEvents(limit = 200): DiagnosticEvent[] {
    return this.eventsLog.slice(0, Math.max(1, Math.min(300, limit))).map((event) => ({ ...event }))
  }

  subscribe(listener: (state: BridgeState) => void): () => void {
    this.events.on('state', listener)
    return () => this.events.off('state', listener)
  }

  private broadcast(): void {
    this.events.emit('state', this.state())
  }

  private addEvent(type: string, level: DiagnosticEvent['level'], message: string): void {
    const key = `${type}:${message}`
    const now = Date.now()
    if ((this.recent.get(key) ?? 0) > now - 5000) return
    this.recent.set(key, now)
    const event: DiagnosticEvent = {
      id: randomUUID(),
      type,
      timestamp: new Date(now).toISOString(),
      level,
      message,
    }
    this.eventsLog.unshift(event)
    this.eventsLog = this.eventsLog.slice(0, 300)
    if (level === 'error') this.lastError = message
    this.broadcast()
  }

  async refresh(): Promise<BridgeState> {
    if (this.refreshing) return this.state()
    this.refreshing = true
    try {
      const [processSnapshot, health] = await Promise.all([
        this.detector.detect(),
        this.server.health(),
      ])
      const processWasVisible = this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected
      const processNowVisible = processSnapshot.riotClientDetected || processSnapshot.leagueClientDetected
      this.processSnapshot = processSnapshot
      this.health = health
      if (health.ok) {
        this.lastError = null
      } else {
        this.lastError = health.error
      }
      if (processNowVisible && !processWasVisible) {
        this.addEvent('CLIENT_PROCESS_DETECTED', 'info', 'A local Riot process was detected. No session was inferred.')
      } else if (!processNowVisible && processWasVisible) {
        this.addEvent('CLIENT_DISCONNECTED', 'info', 'Local Riot process is no longer detected.')
      }
      if (!health.ok) this.addEvent('SYNC_FAILED', 'warning', `Backend health check failed: ${health.error}`)
      this.broadcast()
      return this.state()
    } finally {
      this.refreshing = false
    }
  }

  noteSync(): void {
    this.lastSyncAt = new Date().toISOString()
    this.addEvent('SYNC_OK', 'success', 'Riot data sync completed.')
    this.broadcast()
  }

  noteError(message: string): void {
    this.addEvent('SYNC_FAILED', 'error', message)
  }

  diagnosticsText(): string {
    const state = this.state()
    const sse = this.realtime.status()
    return [
      'RiftPilot sanitized diagnostics',
      '==============================',
      `Generated: ${new Date().toISOString()}`,
      `App version: ${this.appVersion}`,
      `Backend: ${state.api.serverUrl}`,
      `Backend reachable: ${state.api.reachable ? 'yes' : 'no'}`,
      `Backend latency: ${state.api.latencyMs ?? 'unavailable'}ms`,
      `SSE connected: ${state.api.sseConnected ? 'yes' : 'no'}`,
      `SSE last event id: ${sse.lastEventId}`,
      `SSE reconnects: ${sse.reconnects}`,
      `Riot API configured: ${this.server.currentServerConfig?.riotEnabled ? 'yes' : 'no'}`,
      `Riot process detected: ${state.process.riotClientDetected ? 'yes' : 'no'}`,
      `League process detected: ${state.process.leagueClientDetected ? 'yes' : 'no'}`,
      `Process check: ${state.process.checkedAt}`,
      '',
      'Adapters',
      '--------',
      ...state.adapters.map((adapter) => `${adapter.name}: ${adapter.state} — ${adapter.detail}`),
      '',
      'Recent events',
      '-------------',
      ...this.getEvents(100).map((event) => `${event.timestamp} ${event.level.toUpperCase()} ${event.type} ${event.message}`),
      '',
      'Redaction: no access tokens, refresh tokens, cookies, API keys, or raw client responses are included.',
    ].join('\n')
  }

  start(): void {
    if (this.timer) return
    void this.refresh()
    this.timer = setInterval(() => {
      void this.refresh().catch((error) => this.log('warn', `Bridge refresh failed: ${error instanceof Error ? error.message : String(error)}`))
    }, 15_000)
    this.timer.unref?.()
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.events.removeAllListeners()
  }
}

import { EventEmitter } from 'node:events'
import type { RealtimeStatus } from '@riftpilot/shared'
import type { ServerClient } from './client.ts'
import type { TokenStore } from './token-store.ts'

interface ParsedSse {
  id: number | null
  event: string
  data: unknown
}

export class RealtimeClient {
  readonly events = new EventEmitter()
  private running = false
  private abortController: AbortController | null = null
  private lastEventId: number
  private lastEventAt: string | null = null
  private reconnects = 0
  private error: string | null = null
  private reconnectImmediately = false
  private gateway: WebSocket | null = null
  private gatewayReady = false
  private gatewaySessionId: string | null = null
  private gatewayHeartbeat: NodeJS.Timeout | null = null
  private readonly onRefresh = () => {
    if (!this.running) return
    this.reconnectImmediately = true
    this.abortController?.abort()
  }
  private readonly onSignedOut = () => {
    this.stop()
  }

  constructor(
    private readonly server: ServerClient,
    private readonly tokens: TokenStore,
    private readonly log: (level: 'info' | 'warn' | 'error', message: string) => void,
  ) {
    this.lastEventId = tokens.loadCursor()
    this.server.events.on('refreshed', this.onRefresh)
    this.server.events.on('signed-out', this.onSignedOut)
    this.server.events.on('auth-expired', this.onSignedOut)
  }

  status(): RealtimeStatus {
    return {
      connected: this.running && (this.gatewayReady || Boolean(this.abortController)) && this.error === null,
      lastEventId: this.lastEventId,
      lastEventAt: this.lastEventAt,
      reconnects: this.reconnects,
      error: this.error,
    }
  }

  subscribeStatus(listener: (status: RealtimeStatus) => void): () => void {
    this.events.on('status', listener)
    return () => this.events.off('status', listener)
  }

  subscribeEvents(listener: (event: unknown) => void): () => void {
    this.events.on('event', listener)
    return () => this.events.off('event', listener)
  }

  private emitStatus(): void {
    this.events.emit('status', this.status())
  }

  start(): void {
    if (this.running) return
    if (!this.server.hasSession) return
    this.running = true
    this.error = null
    this.emitStatus()
    void this.loop()
  }

  stop(): void {
    this.running = false
    this.gatewayReady = false
    this.gatewayHeartbeat && clearInterval(this.gatewayHeartbeat)
    this.gatewayHeartbeat = null
    this.gateway?.close()
    this.gateway = null
    this.abortController?.abort()
    this.abortController = null
    this.error = null
    this.tokens.saveCursor(this.lastEventId)
    this.emitStatus()
  }

  async reconnect(): Promise<void> {
    this.reconnectImmediately = true
    this.gateway?.close()
    this.abortController?.abort()
    if (!this.running) this.start()
    this.emitStatus()
  }

  async restart(): Promise<void> {
    this.reconnectImmediately = true
    this.gateway?.close()
    this.abortController?.abort()
    if (!this.running && this.server.hasSession) this.start()
  }

  private async loop(): Promise<void> {
    try {
      await this.gatewayLoop()
    } catch (error) {
      if (!this.running) return
      this.error = error instanceof Error ? error.message : 'Gateway disconnected.'
      this.log('warn', `Gateway unavailable; falling back to SSE: ${this.error}`)
    }
    if (this.running) await this.sseLoop()
  }

  private async gatewayLoop(): Promise<void> {
    const Ctor = (globalThis as unknown as { WebSocket?: typeof WebSocket }).WebSocket
    if (!Ctor) throw new Error('WebSocket is unavailable in this Electron runtime.')
    const token = await this.server.accessTokenForRequest()
    if (!token) throw new Error('No authenticated session for gateway events.')
    const url = new URL('/gateway', this.server.baseUrl)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new Ctor(url.toString())
    this.gateway = socket
    this.gatewayReady = false
    let heartbeatMs = 30_000
    let readyResolve: (() => void) | null = null
    let readyReject: ((error: Error) => void) | null = null
    let closeResolve: (() => void) | null = null
    const readyPromise = new Promise<void>((resolve, reject) => { readyResolve = resolve; readyReject = reject })
    const closedPromise = new Promise<void>((resolve) => { closeResolve = resolve })

    const clearHeartbeat = () => { if (this.gatewayHeartbeat) clearInterval(this.gatewayHeartbeat); this.gatewayHeartbeat = null }
    const fail = (error: Error) => { readyReject?.(error); closeResolve?.() }
    socket.addEventListener('message', (message) => {
      let parsed: { op?: number; t?: string; s?: number | null; d?: Record<string, unknown> }
      try { parsed = JSON.parse(String(message.data)) as typeof parsed } catch { return }
      if (parsed.t === 'HELLO') {
        heartbeatMs = Number((parsed.d as { heartbeat_interval?: number })?.heartbeat_interval ?? 30_000)
        return
      }
      if (parsed.t === 'READY') {
        this.gatewaySessionId = typeof parsed.d?.sessionId === 'string' ? parsed.d.sessionId : this.gatewaySessionId
        this.gatewayReady = true
        this.error = null
        this.emitStatus()
        readyResolve?.()
        clearHeartbeat()
        this.gatewayHeartbeat = setInterval(() => {
          if (this.gatewayReady) socket.send(JSON.stringify({ op: 1 }))
        }, heartbeatMs)
        this.gatewayHeartbeat.unref?.()
        return
      }
      if (parsed.t === 'INVALID_SESSION') { fail(new Error('Gateway session expired.')); return }
      if (parsed.op !== 0 || !parsed.t) return
      const id = typeof parsed.s === 'number' ? parsed.s : null
      if (id !== null) { this.lastEventId = Math.max(this.lastEventId, id); this.lastEventAt = new Date().toISOString(); this.tokens.saveCursor(this.lastEventId) }
      this.events.emit('event', { id, type: parsed.t, payload: parsed.d ?? {}, createdAt: new Date().toISOString() })
    })
    socket.addEventListener('error', () => fail(new Error('Gateway connection failed.')))
    socket.addEventListener('close', () => { clearHeartbeat(); this.gatewayReady = false; closeResolve?.() })
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true })
      socket.addEventListener('error', () => reject(new Error('Gateway connection failed.')), { once: true })
    })
    const resume = this.gatewaySessionId && this.lastEventId > 0
    socket.send(JSON.stringify({ op: resume ? 3 : 2, d: resume ? { token, session_id: this.gatewaySessionId, seq: this.lastEventId } : { token } }))
    await Promise.race([
      readyPromise,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Gateway READY timed out.')), 8000)),
    ])
    this.reconnects = resume ? this.reconnects : this.reconnects
    await closedPromise
    if (this.running) throw new Error('Gateway closed.')
  }

  private async sseLoop(): Promise<void> {

    let backoff = 1000
    while (this.running) {
      let response: Response | null = null
      try {
        const token = await this.server.accessTokenForRequest()
        if (!token) throw new Error('No authenticated session for realtime events.')
        const controller = new AbortController()
        this.abortController = controller
        const headers: Record<string, string> = {
          authorization: `Bearer ${token}`,
          accept: 'text/event-stream',
          'cache-control': 'no-cache',
        }
        if (this.lastEventId > 0) headers['last-event-id'] = String(this.lastEventId)
        response = await fetch(new URL('/v1/events', this.server.baseUrl), {
          headers,
          signal: controller.signal,
        })
        if (response.status === 401) {
          await this.server.refresh()
          continue
        }
        if (!response.ok || !response.body) {
          throw new Error(`Realtime stream returned HTTP ${response.status}.`)
        }
        this.error = null
        backoff = 1000
        this.reconnectImmediately = false
        this.emitStatus()
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        while (this.running) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
          let boundary = buffer.indexOf('\n\n')
          while (boundary >= 0) {
            const block = buffer.slice(0, boundary)
            buffer = buffer.slice(boundary + 2)
            const parsed = this.parseBlock(block)
            if (parsed) {
              if (parsed.id !== null) {
                this.lastEventId = Math.max(this.lastEventId, parsed.id)
                this.lastEventAt = new Date().toISOString()
                this.tokens.saveCursor(this.lastEventId)
              }
              if (parsed.event !== 'ready') this.events.emit('event', parsed.data)
            }
            boundary = buffer.indexOf('\n\n')
          }
        }
      } catch (error) {
        if (!this.running) break
        if (error instanceof Error && error.name === 'AbortError') {
          if (this.reconnectImmediately) {
            this.reconnectImmediately = false
            continue
          }
        }
        this.error = error instanceof Error ? error.message : 'Realtime stream disconnected.'
        this.reconnects += 1
        this.log('warn', `Realtime SSE disconnected: ${this.error}`)
        this.emitStatus()
      } finally {
        this.abortController = null
        response = null
      }
      if (!this.running) break
      const jitter = Math.floor(Math.random() * 400)
      await new Promise((resolve) => setTimeout(resolve, (this.reconnectImmediately ? 0 : backoff) + jitter))
      this.reconnectImmediately = false
      backoff = Math.min(30_000, Math.round(backoff * 1.7))
    }
    this.emitStatus()
  }

  private parseBlock(block: string): ParsedSse | null {
    const lines = block.split('\n')
    let id: number | null = null
    let event = 'message'
    const dataLines: string[] = []
    for (const line of lines) {
      if (!line || line.startsWith(':')) continue
      const colon = line.indexOf(':')
      const field = colon === -1 ? line : line.slice(0, colon)
      const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '')
      if (field === 'id') {
        const parsed = Number(value)
        if (Number.isFinite(parsed) && parsed > 0) id = parsed
      } else if (field === 'event') {
        event = value
      } else if (field === 'data') {
        dataLines.push(value)
      }
    }
    if (!dataLines.length) return null
    try {
      return { id, event, data: JSON.parse(dataLines.join('\n')) }
    } catch {
      return null
    }
  }

  dispose(): void {
    this.stop()
    this.server.events.off('refreshed', this.onRefresh)
    this.server.events.off('signed-out', this.onSignedOut)
    this.server.events.off('auth-expired', this.onSignedOut)
    this.events.removeAllListeners()
  }
}

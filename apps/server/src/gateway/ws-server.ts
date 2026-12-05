import { createHash } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Socket } from 'node:net'
import type { FastifyInstance } from 'fastify'
import type { AuthService } from '../modules/auth/service.ts'
import type { RealtimeService } from '../lib/realtime.ts'
import type { RedisService } from '../lib/redis.ts'
import type { AppConfig } from '../config.ts'
import type { SseEventEnvelope } from '@riftpilot/shared'

const MAX_FRAME = 64 * 1024
const HEARTBEAT_MS = 30_000
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

interface ClientFrame { opcode: number; payload: Buffer }

function acceptKey(key: string): string {
  return createHash('sha1').update(key + GUID).digest('base64')
}

function encodeFrame(opcode: number, payload: Buffer): Buffer {
  const length = payload.length
  const header = length < 126 ? Buffer.alloc(2) : length < 65536 ? Buffer.alloc(4) : Buffer.alloc(10)
  header[0] = 0x80 | opcode
  if (length < 126) header[1] = length
  else if (length < 65536) { header[1] = 126; header.writeUInt16BE(length, 2) }
  else { header[1] = 127; header.writeBigUInt64BE(BigInt(length), 2) }
  return Buffer.concat([header, payload])
}

function decodeFrame(data: Buffer): ClientFrame | null {
  if (data.length < 2) return null
  const opcode = data[0]! & 0x0f
  const masked = (data[1]! & 0x80) !== 0
  let length = data[1]! & 0x7f
  let offset = 2
  if (length === 126) {
    if (data.length < 4) return null
    length = data.readUInt16BE(2); offset = 4
  } else if (length === 127) {
    if (data.length < 10) return null
    length = Number(data.readBigUInt64BE(2)); offset = 10
  }
  if (length > MAX_FRAME) return { opcode: 0x8, payload: Buffer.from([0x03, 0xef]) }
  const maskOffset = offset
  if (masked) offset += 4
  if (data.length < offset + length) return null
  const mask = masked ? data.subarray(maskOffset, maskOffset + 4) : null
  const payload = Buffer.from(data.subarray(offset, offset + length))
  if (mask) for (let index = 0; index < payload.length; index += 1) payload[index] = payload[index]! ^ mask[index % 4]!
  return { opcode, payload }
}

class GatewayConnection {
  private buffer = Buffer.alloc(0)
  private authenticated = false
  private userId: string | null = null
  private sessionId: string | null = null
  private seq = 0
  private aliveAt = Date.now()
  private replaying = true
  private buffered: SseEventEnvelope[] = []
  private unsubscribe: (() => void) | null = null
  private presenceId: string | null = null
  private heartbeat: NodeJS.Timeout | null = null
  private closed = false
  onClosed: (() => void) | null = null

  constructor(
    private readonly socket: Socket,
    private readonly auth: AuthService,
    private readonly realtime: RealtimeService,
    private readonly redis: RedisService,
  ) {}

  start(): void {
    this.socket.setNoDelay?.(true)
    this.send(10, 'HELLO', { heartbeat_interval: HEARTBEAT_MS })
    this.socket.on('data', (chunk: Buffer) => void this.onData(chunk))
    this.socket.on('error', () => this.close())
    this.socket.on('close', () => this.close())
    this.heartbeat = setInterval(() => void this.onHeartbeat(), HEARTBEAT_MS)
    this.heartbeat.unref?.()
  }

  private async onData(chunk: Buffer): Promise<void> {
    this.buffer = Buffer.concat([this.buffer, chunk])
    while (this.buffer.length >= 2) {
      const lengthByte = this.buffer[1]!
      let length = lengthByte & 0x7f
      let header = 2
      if (length === 126) { if (this.buffer.length < 4) return; length = this.buffer.readUInt16BE(2); header = 4 }
      else if (length === 127) { if (this.buffer.length < 10) return; length = Number(this.buffer.readBigUInt64BE(2)); header = 10 }
      const masked = (lengthByte & 0x80) !== 0
      const frameLength = header + (masked ? 4 : 0) + length
      if (this.buffer.length < frameLength) return
      const frame = decodeFrame(this.buffer.subarray(0, frameLength))
      this.buffer = this.buffer.subarray(frameLength)
      if (!frame) return
      if (frame.opcode === 0x8) { this.close(); return }
      if (frame.opcode === 0x9) { this.socket.write(encodeFrame(0xA, frame.payload)); continue }
      if (frame.opcode === 0xA) { this.aliveAt = Date.now(); continue }
      if (frame.opcode !== 0x1) continue
      if (frame.payload.length > MAX_FRAME) { this.close(1009); return }
      let payload: Record<string, unknown>
      try { payload = JSON.parse(frame.payload.toString('utf8')) as Record<string, unknown> } catch { this.close(4002); return }
      await this.onMessage(payload)
    }
  }

  private async onMessage(payload: Record<string, unknown>): Promise<void> {
    const op = Number(payload.op)
    if (op === 1) { this.aliveAt = Date.now(); this.send(11, 'HEARTBEAT_ACK', {}); return }
    if (op === 2) { await this.identify(payload); return }
    if (op === 3) { await this.resume(payload); return }
    if (op === 12 || op === 13 || op === 14) { this.aliveAt = Date.now(); return }
  }

  private async identify(payload: Record<string, unknown>): Promise<void> {
    if (this.authenticated) { this.close(4005); return }
    const data = payload.d as { token?: unknown } | undefined
    const token = typeof data?.token === 'string' ? data.token : ''
    try {
      const context = await this.auth.authenticate(token)
      this.userId = context.userId
      this.sessionId = context.sessionId
      this.authenticated = true
      this.presenceId = (await this.realtime.startPresence(context.userId, 'RiftPilot Gateway')).connectionId
      this.unsubscribe = this.realtime.subscribeUser(context.userId, (event) => this.dispatch(event as SseEventEnvelope))
      this.send(0, 'READY', {
        user: { id: context.user.id, displayName: context.user.displayName, handle: context.user.handle, avatarUrl: context.user.avatarUrl, status: context.user.status },
        sessionId: context.sessionId,
        seq: this.seq,
      })
      this.replaying = false
      this.buffered.sort((a, b) => a.id - b.id).forEach((event) => this.dispatch(event))
      this.buffered = []
    } catch {
      this.close(4001)
    }
  }

  private async resume(payload: Record<string, unknown>): Promise<void> {
    if (this.authenticated) { this.close(4005); return }
    const data = payload.d as { token?: unknown; session_id?: unknown; seq?: unknown } | undefined
    const token = typeof data?.token === 'string' ? data.token : ''
    const sessionId = typeof data?.session_id === 'string' ? data.session_id : ''
    const seq = Number(data?.seq)
    try {
      const context = await this.auth.authenticate(token)
      if (!sessionId || context.sessionId !== sessionId || !Number.isFinite(seq) || seq < 0) throw new Error('invalid resume')
      if (!(await this.auth.sessionActive(context.userId, context.sessionId))) throw new Error('session inactive')
      this.userId = context.userId
      this.sessionId = context.sessionId
      this.authenticated = true
      this.seq = seq
      this.presenceId = (await this.realtime.startPresence(context.userId, 'RiftPilot Gateway')).connectionId
      const cached = await this.redis.readUserEvents(context.userId, '0-0', 1000)
      const replay = cached.map((item) => item.event as SseEventEnvelope).filter((event) => event.id > seq)
      const oldest = cached[0]?.event as SseEventEnvelope | undefined
      if (seq > 0 && oldest && seq < oldest.id - 1) throw new Error('resume cursor is outside the retained stream')
      this.unsubscribe = this.realtime.subscribeUser(context.userId, (event) => this.dispatch(event as SseEventEnvelope))
      this.send(0, 'READY', { user: { id: context.user.id, displayName: context.user.displayName, handle: context.user.handle, avatarUrl: context.user.avatarUrl, status: context.user.status }, sessionId: context.sessionId, seq })
      for (const event of replay) this.dispatch(event)
      this.replaying = false
    } catch {
      this.send(9, 'INVALID_SESSION', {})
      this.close(4001)
    }
  }

  private dispatch(event: SseEventEnvelope): void {
    if (!this.authenticated) { this.buffered.push(event); return }
    if (event.id <= this.seq) return
    this.seq = event.id
    this.send(0, event.type, (event.payload ?? {}) as Record<string, unknown>, event.id)
  }

  private async onHeartbeat(): Promise<void> {
    if (this.closed) return
    if (Date.now() - this.aliveAt > HEARTBEAT_MS * 2) { this.close(4000); return }
    if (!this.userId || !this.sessionId) return
    try { if (!(await this.auth.sessionActive(this.userId, this.sessionId))) this.close(4001) } catch { this.close(4001) }
  }

  private send(op: number, t: string, d: Record<string, unknown>, s: number | null = null): void {
    if (this.closed) return
    try { this.socket.write(encodeFrame(0x1, Buffer.from(JSON.stringify({ op, t, s, d }), 'utf8'))) } catch { this.close() }
  }

  close(code = 1000): void {
    if (this.closed) return
    this.closed = true
    if (this.heartbeat) clearInterval(this.heartbeat)
    this.unsubscribe?.()
    if (this.userId && this.presenceId) void this.realtime.stopPresence(this.userId, this.presenceId).catch(() => undefined)
    try { this.socket.write(encodeFrame(0x8, Buffer.from([code >> 8, code & 0xff]))) } catch { /* already closed */ }
    try { this.socket.end() } catch { /* already closed */ }
    this.onClosed?.()
  }
}

export function registerGateway(app: FastifyInstance, auth: AuthService, realtime: RealtimeService, redis: RedisService, config: AppConfig): void {
  void config
  const onUpgrade = (request: IncomingMessage, socket: Socket): void => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname !== '/gateway') return
    const key = request.headers['sec-websocket-key']
    const version = request.headers['sec-websocket-version']
    if (typeof key !== 'string' || version !== '13' || request.headers.upgrade?.toLowerCase() !== 'websocket') {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')
      return
    }
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`,
    )
    const connection = new GatewayConnection(socket, auth, realtime, redis)
    connections.add(connection)
    connection.onClosed = () => connections.delete(connection)
    connection.start()
  }
  const connections = new Set<GatewayConnection>()
  app.server.on('upgrade', onUpgrade)
  app.addHook('onClose', async () => {
    app.server.off('upgrade', onUpgrade)
    for (const connection of connections) connection.close()
  })
}

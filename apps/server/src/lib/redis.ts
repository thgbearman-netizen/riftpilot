import { EventEmitter } from 'node:events'
import Redis from 'ioredis'
import { serviceUnavailable } from './errors.ts'

const SSE_PATTERN = 'rp:sse:user:*'

export class RedisService {
  readonly client: Redis
  readonly subscriber: Redis
  private readonly emitter = new EventEmitter()

  constructor(url: string, log?: { error: (obj: unknown, message: string) => void }) {
    this.client = new Redis(url, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
      retryStrategy: (times) => Math.min(times * 200, 5000),
    })
    this.subscriber = new Redis(url, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
      retryStrategy: (times) => Math.min(times * 200, 5000),
    })
    this.client.on('error', (error) => log?.error(error, 'redis command client error'))
    this.subscriber.on('error', (error) => log?.error(error, 'redis subscriber error'))
    this.emitter.setMaxListeners(1000)
    this.subscriber.psubscribe(SSE_PATTERN).catch((error) => log?.error(error, 'redis sse psubscribe failed'))
    this.subscriber.on('pmessage', (_pattern, channel, message) => {
      if (!channel.startsWith('rp:sse:user:')) return
      const userId = channel.slice('rp:sse:user:'.length)
      try {
        this.emitter.emit(`user:${userId}`, JSON.parse(message))
      } catch {
        // A malformed event is never delivered to subscribers.
      }
    })
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.client.ping()) === 'PONG'
    } catch {
      return false
    }
  }

  async publishUser(userId: string, event: unknown): Promise<void> {
    await this.client.publish(`rp:sse:user:${userId}`, JSON.stringify(event))
  }

  async appendUserEvent(userId: string, event: unknown): Promise<string | null> {
    const id = await this.client.call('XADD', `rp:events:${userId}`, 'MAXLEN', '~', '10000', '*', 'event', JSON.stringify(event))
    return typeof id === 'string' ? id : null
  }

  async readUserEvents(userId: string, after = '0-0', count = 500): Promise<Array<{ id: string; event: unknown }>> {
    const rows = await this.client.call('XRANGE', `rp:events:${userId}`, after === '0-0' ? '-' : `(${after}`, '+', 'COUNT', String(Math.min(1000, Math.max(1, count)))) as unknown
    if (!Array.isArray(rows)) return []
    return rows.flatMap((row) => {
      if (!Array.isArray(row) || row.length < 2) return []
      const [id, fields] = row as [string, string[]]
      const index = fields.indexOf('event')
      if (index < 0 || !fields[index + 1]) return []
      try {
        return [{ id, event: JSON.parse(fields[index + 1]!) }]
      } catch {
        return []
      }
    })
  }

  subscribeUser(userId: string, handler: (event: unknown) => void): () => void {
    const key = `user:${userId}`
    this.emitter.on(key, handler)
    return () => this.emitter.off(key, handler)
  }

  async consume(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number; retryAfter: number }> {
    try {
      const redisKey = `rp:rate:${key}`
      const script = `
        local current = redis.call('INCR', KEYS[1])
        if current == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
        local ttl = redis.call('TTL', KEYS[1])
        return { current, ttl }
      `
      const result = (await this.client.eval(script, 1, redisKey, String(windowSeconds))) as [number, number]
      const count = Number(result[0])
      const ttl = Number(result[1])
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        retryAfter: ttl > 0 ? ttl : windowSeconds,
      }
    } catch {
      throw serviceUnavailable('Rate limiting is temporarily unavailable.', 'rate_limiter_unavailable')
    }
  }

  async health(): Promise<{ ok: boolean; latencyMs: number }> {
    const started = Date.now()
    try {
      await this.client.ping()
      return { ok: true, latencyMs: Date.now() - started }
    } catch {
      return { ok: false, latencyMs: Date.now() - started }
    }
  }

  async close(): Promise<void> {
    this.emitter.removeAllListeners()
    this.subscriber.disconnect()
    this.client.disconnect()
  }
}

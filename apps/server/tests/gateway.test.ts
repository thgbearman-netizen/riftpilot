import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { TestContext } from './helpers.ts'
import { api, closeTestContext, createTestContext, login, makeFriends, resetDatabase } from './helpers.ts'

let context: TestContext

beforeAll(async () => { context = await createTestContext() })
afterAll(async () => closeTestContext(context))
beforeEach(async () => resetDatabase(context))

type GatewayEvent = { op: number; t: string; s: number | null; d: Record<string, unknown> }

function waitFor(ws: WebSocket, predicate: (event: GatewayEvent) => boolean, timeout = 5000): Promise<GatewayEvent> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { ws.removeEventListener('message', onMessage); reject(new Error('gateway timeout')) }, timeout)
    const onMessage = (event: MessageEvent) => {
      const parsed = JSON.parse(String(event.data)) as GatewayEvent
      if (!predicate(parsed)) return
      clearTimeout(timer); ws.removeEventListener('message', onMessage); resolve(parsed)
    }
    ws.addEventListener('message', onMessage)
  })
}

async function connect(): Promise<WebSocket> {
  const address = context.app.server.address()
  if (!address || typeof address === 'string') throw new Error('server address missing')
  const url = new URL(context.baseUrl)
  url.protocol = 'ws:'
  url.port = String(address.port)
  url.pathname = '/gateway'
  const ws = new WebSocket(url.toString())
  await new Promise<void>((resolve, reject) => { ws.addEventListener('open', () => resolve(), { once: true }); ws.addEventListener('error', () => reject(new Error('gateway connect failed')), { once: true }) })
  await waitFor(ws, (event) => event.t === 'HELLO')
  return ws
}

async function setup() {
  const a = await login(context, { sub: 'gateway-a', email: 'gateway-a@example.com', name: 'Gateway Alpha' })
  const b = await login(context, { sub: 'gateway-b', email: 'gateway-b@example.com', name: 'Gateway Beta' })
  const friendship = await makeFriends(context, { token: a.accessToken, id: a.user.id }, { token: b.accessToken, id: b.user.id })
  const sessions = await api(context, 'GET', '/v1/auth/sessions', a.accessToken)
  return { a, b, friendship, sessionId: sessions.json()[0].id as string }
}

describe('websocket gateway', () => {
  it('identifies, dispatches a committed message, and resumes after reconnect', async () => {
    const { a, b, friendship, sessionId } = await setup()
    const ws = await connect()
    const readyPromise = waitFor(ws, (event) => event.t === 'READY')
    ws.send(JSON.stringify({ op: 2, d: { token: a.accessToken } }))
    const ready = await readyPromise
    expect(ready.d.sessionId).toBe(sessionId)

    const firstPromise = waitFor(ws, (event) => event.t === 'message.created')
    await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, b.accessToken, { body: 'gateway first', clientNonce: 'gateway-first' })
    const first = await firstPromise
    expect(JSON.stringify(first.d)).toContain('gateway first')
    const seq = first.s ?? 0
    ws.close()

    await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, b.accessToken, { body: 'gateway second', clientNonce: 'gateway-second' })
    const resumed = await connect()
    const resumedReadyPromise = waitFor(resumed, (event) => event.t === 'READY')
    const replayPromise = waitFor(resumed, (event) => event.t === 'message.created')
    resumed.send(JSON.stringify({ op: 3, d: { token: a.accessToken, session_id: sessionId, seq } }))
    const resumedReady = await resumedReadyPromise
    expect(resumedReady.t).toBe('READY')
    const replay = await replayPromise
    expect(JSON.stringify(replay.d)).toContain('gateway second')
    resumed.close()
  })

  it('returns INVALID_SESSION for a mismatched resume session', async () => {
    const { a } = await setup()
    const ws = await connect()
    const invalidPromise = waitFor(ws, (event) => event.t === 'INVALID_SESSION')
    ws.send(JSON.stringify({ op: 3, d: { token: a.accessToken, session_id: randomUUID(), seq: 0 } }))
    const invalid = await invalidPromise
    expect(invalid.op).toBe(9)
    ws.close()
  })
})

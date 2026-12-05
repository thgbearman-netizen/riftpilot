import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TextDecoder } from 'node:util'
import type { TestContext } from './helpers.ts'
import { api, closeTestContext, createTestContext, login, makeFriends, resetDatabase } from './helpers.ts'

let context: TestContext

beforeAll(async () => {
  context = await createTestContext()
})
afterAll(async () => closeTestContext(context))
beforeEach(async () => resetDatabase(context))

async function readReaderUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  decoder: TextDecoder,
  state: { buffer: string },
  predicate: (chunk: string) => boolean,
  timeoutMs = 6000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const result = await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('SSE read timeout')), Math.max(1, deadline - Date.now()))),
    ])
    if (result.done) break
    state.buffer += decoder.decode(result.value, { stream: true })
    if (predicate(state.buffer)) return state.buffer
  }
  throw new Error(`SSE predicate not met. Buffer: ${state.buffer.slice(0, 1000)}`)
}


describe('authenticated SSE', () => {
  it('streams new messages and supports replay through event ids', async () => {
    const a = await login(context, { sub: 'sse-a', email: 'ssea@example.com', name: 'Streamer A' })
    const b = await login(context, { sub: 'sse-b', email: 'sseb@example.com', name: 'Streamer B' })
    const friendship = await makeFriends(context, { token: a.accessToken, id: a.user.id }, { token: b.accessToken, id: b.user.id })

    const controller = new AbortController()
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
    try {
      const response = await fetch(`${context.baseUrl}/v1/events`, {
        headers: { authorization: `Bearer ${b.accessToken}` },
        signal: controller.signal,
      })
      expect(response.status).toBe(200)
      reader = response.body!.getReader()
      const decoder = new TextDecoder()
      const state = { buffer: '' }
      await readReaderUntil(reader, decoder, state, (chunk) => chunk.includes('event: ready'))

      const sent = await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, a.accessToken, {
        body: 'Live SSE message',
        clientNonce: 'sse-live-1',
      })
      expect(sent.statusCode).toBe(201)
      const eventBuffer = await readReaderUntil(
        reader,
        decoder,
        state,
        (chunk) => chunk.includes('event: message.created') && chunk.includes('Live SSE message'),
      )
      expect(eventBuffer).toContain('event: message.created')
      expect(eventBuffer).toContain('"id":')
      const redisEvents = await context.redis.readUserEvents(b.user.id)
      expect(JSON.stringify(redisEvents)).toContain('Live SSE message')
    } finally {
      await reader?.cancel().catch(() => undefined)
      controller.abort()
    }

    const replayController = new AbortController()
    let replayReader: ReadableStreamDefaultReader<Uint8Array> | null = null
    try {
      const replayResponse = await fetch(`${context.baseUrl}/v1/events`, {
        headers: { authorization: `Bearer ${b.accessToken}`, 'last-event-id': '0' },
        signal: replayController.signal,
      })
      replayReader = replayResponse.body!.getReader()
      const replayState = { buffer: '' }
      const replay = await readReaderUntil(
        replayReader,
        new TextDecoder(),
        replayState,
        (chunk) => chunk.includes('Live SSE message'),
      )
      expect(replay).toContain('event: message.created')
    } finally {
      await replayReader?.cancel().catch(() => undefined)
      replayController.abort()
    }
  })

  it('resumes from a persisted cursor without replaying the previous event', async () => {
    const a = await login(context, { sub: 'sse-c', email: 'ssec@example.com', name: 'Streamer C' })
    const b = await login(context, { sub: 'sse-d', email: 'ssed@example.com', name: 'Streamer D' })
    const friendship = await makeFriends(context, { token: a.accessToken, id: a.user.id }, { token: b.accessToken, id: b.user.id })

    const firstController = new AbortController()
    const firstResponse = await fetch(`${context.baseUrl}/v1/events`, { headers: { authorization: `Bearer ${b.accessToken}` }, signal: firstController.signal })
    const firstReader = firstResponse.body!.getReader()
    const firstState = { buffer: '' }
    await readReaderUntil(firstReader, new TextDecoder(), firstState, (chunk) => chunk.includes('event: ready'))
    await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, a.accessToken, { body: 'Cursor event one', clientNonce: 'sse-cursor-1' })
    const first = await readReaderUntil(firstReader, new TextDecoder(), firstState, (chunk) => chunk.includes('Cursor event one'))
    const cursor = Number([...first.matchAll(/id: (\d+)/g)].at(-1)?.[1] ?? 0)
    expect(cursor).toBeGreaterThan(0)
    await firstReader.cancel().catch(() => undefined)
    firstController.abort()

    await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, a.accessToken, { body: 'Cursor event two', clientNonce: 'sse-cursor-2' })
    const secondController = new AbortController()
    const secondResponse = await fetch(`${context.baseUrl}/v1/events`, { headers: { authorization: `Bearer ${b.accessToken}`, 'last-event-id': String(cursor) }, signal: secondController.signal })
    const secondReader = secondResponse.body!.getReader()
    const second = await readReaderUntil(secondReader, new TextDecoder(), { buffer: '' }, (chunk) => chunk.includes('Cursor event two'))
    expect(second).toContain('Cursor event two')
    expect(second).not.toContain('Cursor event one')
    await secondReader.cancel().catch(() => undefined)
    secondController.abort()
  })

  it('rejects unauthenticated event streams', async () => {
    const response = await fetch(`${context.baseUrl}/v1/events`)
    expect(response.status).toBe(401)
  })
})

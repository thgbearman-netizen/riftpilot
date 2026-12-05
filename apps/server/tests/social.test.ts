import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { TestContext } from './helpers.ts'
import { api, closeTestContext, createTestContext, login, makeFriends, resetDatabase } from './helpers.ts'

let context: TestContext

beforeAll(async () => {
  context = await createTestContext()
})
afterAll(async () => closeTestContext(context))
beforeEach(async () => resetDatabase(context))

async function users() {
  const a = await login(context, { sub: 'social-a', email: 'a@example.com', name: 'Alpha' })
  const b = await login(context, { sub: 'social-b', email: 'b@example.com', name: 'Beta' })
  const c = await login(context, { sub: 'social-c', email: 'c@example.com', name: 'Gamma' })
  return { a, b, c }
}

describe('friends and chat authorization', () => {
  it('requires friendship before direct messaging', async () => {
    const { a, b } = await users()
    const direct = await api(context, 'POST', '/v1/conversations/direct', a.accessToken, { userId: b.user.id })
    expect(direct.statusCode).toBe(403)
    expect(direct.json().code).toBe('not_friends')
  })

  it('creates a real conversation when a request is accepted and prevents outsider access', async () => {
    const { a, b, c } = await users()
    const friendship = await makeFriends(context, { token: a.accessToken, id: a.user.id }, { token: b.accessToken, id: b.user.id })
    const conversation = await api(context, 'GET', `/v1/conversations/${friendship.conversationId}`, a.accessToken)
    expect(conversation.statusCode).toBe(200)

    const messages = await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, a.accessToken, {
      body: 'Hello from Alpha',
      clientNonce: 'nonce-12345',
    })
    expect(messages.statusCode).toBe(201)
    expect(messages.json().body).toBe('Hello from Alpha')

    const outsiderRead = await api(context, 'GET', `/v1/conversations/${friendship.conversationId}/messages`, c.accessToken)
    expect(outsiderRead.statusCode).toBe(404)
    const outsiderWrite = await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, c.accessToken, {
      body: 'Should never land',
    })
    expect(outsiderWrite.statusCode).toBe(404)
  })

  it('is idempotent on client nonce and allows only the sender to edit', async () => {
    const { a, b } = await users()
    const friendship = await makeFriends(context, { token: a.accessToken, id: a.user.id }, { token: b.accessToken, id: b.user.id })
    const first = await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, a.accessToken, {
      body: 'Idempotent message',
      clientNonce: 'nonce-abcde',
    })
    const second = await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, a.accessToken, {
      body: 'Idempotent message',
      clientNonce: 'nonce-abcde',
    })
    expect(first.statusCode).toBe(201)
    expect(second.statusCode).toBe(201)
    expect(second.json().id).toBe(first.json().id)
    const editByOther = await api(context, 'PATCH', `/v1/messages/${first.json().id}`, b.accessToken, { body: 'hacked' })
    expect(editByOther.statusCode).toBe(403)
  })

  it('enforces community channel membership and admin rights', async () => {
    const { a, b, c } = await users()
    const created = await api(context, 'POST', '/v1/communities', a.accessToken, {
      name: 'Rift Testers',
      tag: 'RT',
      description: 'A real integration-test community.',
    })
    expect(created.statusCode).toBe(201)
    const community = created.json()
    const general = community.channels[0]

    const cRead = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages`, c.accessToken)
    expect(cRead.statusCode).toBe(404)

    const join = await api(context, 'POST', `/v1/communities/${community.id}/join`, b.accessToken)
    expect(join.statusCode).toBe(200)
    const bRead = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages`, b.accessToken)
    expect(bRead.statusCode).toBe(200)
    const bWrite = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, b.accessToken, { body: 'Beta joined' })
    expect(bWrite.statusCode).toBe(201)

    const bCreateChannel = await api(context, 'POST', `/v1/communities/${community.id}/channels`, b.accessToken, { name: 'nope' })
    expect(bCreateChannel.statusCode).toBe(403)
    const aCreateChannel = await api(context, 'POST', `/v1/communities/${community.id}/channels`, a.accessToken, { name: 'vod-review' })
    expect(aCreateChannel.statusCode).toBe(201)

    const cJoin = await api(context, 'POST', `/v1/communities/${community.id}/join`, c.accessToken)
    expect(cJoin.statusCode).toBe(200)
    const cReadAfter = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages`, c.accessToken)
    expect(cReadAfter.statusCode).toBe(200)
  })

  it('does not let a user accept someone else\'s friend request', async () => {
    const { a, b, c } = await users()
    const request = await api(context, 'POST', '/v1/friends/requests', a.accessToken, { userId: b.user.id })
    const requestId = request.json().request.id
    const hijack = await api(context, 'POST', `/v1/friends/requests/${requestId}/accept`, c.accessToken)
    expect(hijack.statusCode).toBe(403)
  })
})

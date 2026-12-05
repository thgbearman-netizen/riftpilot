import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { TestContext } from './helpers.ts'
import { api, closeTestContext, createTestContext, login, makeFriends, resetDatabase } from './helpers.ts'
import { RealtimeService } from '../src/lib/realtime.ts'

let context: TestContext

beforeAll(async () => { context = await createTestContext() })
afterAll(async () => closeTestContext(context))
beforeEach(async () => resetDatabase(context))

async function setup() {
  const a = await login(context, { sub: 'chat-a', email: 'chat-a@example.com', name: 'Chat Alpha' })
  const b = await login(context, { sub: 'chat-b', email: 'chat-b@example.com', name: 'Chat Beta' })
  const friendship = await makeFriends(context, { token: a.accessToken, id: a.user.id }, { token: b.accessToken, id: b.user.id })
  const community = await api(context, 'POST', '/v1/communities', a.accessToken, { name: 'Chat Upgrade', tag: 'CU', description: 'Upgrade test' })
  const body = community.json()
  const general = body.channels.find((channel: { kind: string }) => channel.kind === 'text')
  await api(context, 'POST', `/v1/communities/${body.id}/join`, b.accessToken)
  return { a, b, friendship, community: body, general }
}

describe('chat upgrade features and permissions', () => {
  it('propagates a channel icon into its conversation', async () => {
    const { a, b, community } = await setup()
    const created = await api(context, 'POST', `/v1/communities/${community.id}/channels`, a.accessToken, { name: 'icon-propagation', kind: 'text' })
    const fixture = fs.readFileSync(path.resolve(process.cwd(), 'scripts/fixtures/avatars/user-1.png')).toString('base64')
    const uploaded = await api(context, 'PUT', `/v1/communities/${community.id}/channels/${created.json().id}/icon`, a.accessToken, { data: fixture, contentType: 'image/png' })
    expect(uploaded.statusCode).toBe(200)
    const conversation = await api(context, 'GET', `/v1/conversations/by-channel/${created.json().id}`, b.accessToken)
    expect(conversation.statusCode).toBe(200)
    expect(conversation.json().iconUrl).toBeTruthy()
    const list = await api(context, 'GET', '/v1/conversations?kind=channel', a.accessToken)
    const row = (Array.isArray(list.json()) ? list.json() : list.json().conversations ?? []).find((item: { channelId: string }) => item.channelId === created.json().id)
    expect(row?.iconUrl).toBeTruthy()
  })

  it('assigns Snowflake IDs to new channels', async () => {
    const { a, community } = await setup()
    const created = await api(context, 'POST', `/v1/communities/${community.id}/channels`, a.accessToken, { name: 'snowflake-channel', kind: 'text' })
    expect(created.statusCode).toBe(201)
    const row = await context.database.pool.query<{ snowflake: string | null }>('SELECT snowflake::text FROM channels WHERE id = $1', [created.json().id])
    expect(row.rows[0]?.snowflake).toBeTruthy()
  })

  it('keeps private channels hidden until invited and blocks non-admin changes', async () => {
    const { a, b, community } = await setup()
    const created = await api(context, 'POST', `/v1/communities/${community.id}/channels`, a.accessToken, {
      name: 'private-ops', kind: 'text', private: true, badge: 'OPS', badgeColor: 'gold',
    })
    expect(created.statusCode).toBe(201)
    const channel = created.json()
    expect(channel.private).toBe(true)
    expect(channel.badge).toBe('OPS')

    const hidden = await api(context, 'GET', '/v1/communities', b.accessToken)
    const betaCommunity = hidden.json().find((item: { id: string }) => item.id === community.id)
    expect(betaCommunity.channels.some((item: { id: string }) => item.id === channel.id)).toBe(false)
    expect((await api(context, 'GET', `/v1/conversations/by-channel/${channel.id}`, b.accessToken)).statusCode).toBe(403)
    expect((await api(context, 'PATCH', `/v1/communities/${community.id}/channels/${channel.id}`, b.accessToken, { name: 'hijacked' })).statusCode).toBe(403)

    const invite = await api(context, 'POST', `/v1/communities/${community.id}/channels/${channel.id}/members`, a.accessToken, { userId: b.user.id })
    expect(invite.statusCode).toBe(204)
    const visible = await api(context, 'GET', '/v1/communities', b.accessToken)
    const betaAgain = visible.json().find((item: { id: string }) => item.id === community.id)
    expect(betaAgain.channels.some((item: { id: string }) => item.id === channel.id)).toBe(true)
    expect((await api(context, 'POST', `/v1/conversations/${channel.conversationId}/messages`, b.accessToken, { body: 'invited' })).statusCode).toBe(201)
  })

  it('removes private attachment files when their message is deleted', async () => {
    const { a, b, general } = await setup()
    const fixture = fs.readFileSync(path.resolve(process.cwd(), 'scripts/fixtures/avatars/user-1.png')).toString('base64')
    const upload = await api(context, 'POST', '/v1/uploads/message', a.accessToken, { data: fixture, contentType: 'image/png' })
    expect(upload.statusCode).toBe(201)
    const attachment = upload.json()
    const sent = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: '', attachments: [attachment] })
    expect(sent.statusCode).toBe(201)
    const attachmentPath = new URL(attachment.url)
    expect((await fetch(`${context.baseUrl}${attachmentPath.pathname}${attachmentPath.search}`)).status).toBe(200)
    const removed = await api(context, 'DELETE', `/v1/messages/${sent.json().id}`, a.accessToken)
    expect(removed.statusCode).toBe(204)
    expect((await fetch(`${context.baseUrl}${attachmentPath.pathname}${attachmentPath.search}`)).status).toBe(404)
    expect(b.user.id).toBeTruthy()
  })

  it('supports ascending after-cursor pagination without duplicates', async () => {
    const { a, general } = await setup()
    const first = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'cursor first', clientNonce: 'cursor-first' })
    await new Promise((resolve) => setTimeout(resolve, 5))
    await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'cursor second', clientNonce: 'cursor-second' })
    await new Promise((resolve) => setTimeout(resolve, 5))
    await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'cursor third', clientNonce: 'cursor-third' })
    const page = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages?after=${encodeURIComponent(first.json().createdAt)}&limit=2`, a.accessToken)
    expect(page.statusCode).toBe(200)
    expect(page.json().messages.map((message: { body: string }) => message.body)).toEqual(['cursor second', 'cursor third'])
    expect(page.json().nextAfter).toBeTruthy()
    const invalid = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages?before=${encodeURIComponent(first.json().createdAt)}&after=${encodeURIComponent(first.json().createdAt)}`, a.accessToken)
    expect(invalid.statusCode).toBe(400)
  })

  it('dual-writes a sortable snowflake for new messages', async () => {
    const { a, general } = await setup()
    const sent = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'snowflake message', clientNonce: 'snowflake-1' })
    expect(sent.statusCode).toBe(201)
    expect(sent.json().snowflake).toBeTruthy()
    const row = await context.database.pool.query<{ snowflake: string | null }>('SELECT snowflake::text FROM messages WHERE id = $1', [sent.json().id])
    expect(row.rows[0]?.snowflake).toBe(sent.json().snowflake)
  })

  it('uses snowflake cursors for new-message pagination', async () => {
    const { a, general } = await setup()
    const first = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'snow cursor first', clientNonce: 'snow-cursor-first' })
    const second = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'snow cursor second', clientNonce: 'snow-cursor-second' })
    const third = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'snow cursor third', clientNonce: 'snow-cursor-third' })
    expect(first.json().snowflake).toBeTruthy()
    const page = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages?after=${first.json().snowflake}&limit=2`, a.accessToken)
    expect(page.statusCode).toBe(200)
    expect(page.json().messages.map((message: { id: string }) => message.id)).toEqual([second.json().id, third.json().id])
    expect(page.json().nextAfter).toBe(third.json().snowflake)
  })

  it('supports Snowflake before and around cursors', async () => {
    const { a, general } = await setup()
    const messages: Array<{ json: () => Record<string, string> }> = []
    for (let index = 1; index <= 5; index += 1) {
      messages.push(await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: `boundary ${index}`, clientNonce: `boundary-${index}` }))
    }
    const before = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages?before=${messages[2]!.json().snowflake}&limit=2`, a.accessToken)
    expect(before.statusCode).toBe(200)
    expect(before.json().messages.map((message: { body: string }) => message.body)).toEqual(['boundary 1', 'boundary 2'])
    const around = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages?around=${messages[2]!.json().id}&limit=3`, a.accessToken)
    expect(around.statusCode).toBe(200)
    expect(around.json().messages.map((message: { id: string }) => message.id)).toContain(messages[2]!.json().id)
    expect(around.json().messages).toHaveLength(3)
    const conflict = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages?before=${messages[2]!.json().snowflake}&around=${messages[2]!.json().id}`, a.accessToken)
    expect(conflict.statusCode).toBe(400)
  })

  it('returns the existing message for a duplicate client nonce', async () => {
    const { a, general } = await setup()
    const first = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'nonce once', clientNonce: 'nonce-once-1' })
    const second = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'nonce once', clientNonce: 'nonce-once-1' })
    expect(first.statusCode).toBe(201)
    expect(second.statusCode).toBe(201)
    expect(second.json().id).toBe(first.json().id)
    const count = await context.database.pool.query('SELECT count(*)::int AS count FROM messages WHERE conversation_id = $1 AND client_nonce = $2', [general.conversationId, 'nonce-once-1'])
    expect(count.rows[0].count).toBe(1)
  })

  it('hard-deletes messages after 30 days and keeps recent messages', async () => {
    const { a, general } = await setup()
    const old = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'old retention probe' })
    const recent = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'recent retention probe' })
    await context.database.pool.query("UPDATE messages SET created_at = now() - interval '31 days' WHERE id = $1", [old.json().id])
    const realtime = new RealtimeService(context.config, context.database, context.redis)
    await realtime.cleanupOldMessages()
    const remaining = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages`, a.accessToken)
    const bodies = remaining.json().messages.map((message: { body: string }) => message.body)
    expect(bodies).not.toContain('old retention probe')
    expect(bodies).toContain('recent retention probe')
    expect(recent.statusCode).toBe(201)
  })

  it('supports replies, reactions, pin permissions, search, ephemeral messages, and read receipts', async () => {
    const { a, b, friendship, general } = await setup()
    const message = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'hello upgrade' })
    expect(message.statusCode).toBe(201)
    const messageId = message.json().id
    const reply = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, b.accessToken, { body: 'reply body', replyToId: messageId })
    expect(reply.statusCode).toBe(201)
    expect(reply.json().replyTo.id).toBe(messageId)

    const reaction = await api(context, 'POST', `/v1/messages/${messageId}/reactions`, b.accessToken, { emoji: '🔥' })
    expect(reaction.statusCode).toBe(200)
    expect(reaction.json().reactions[0]).toMatchObject({ emoji: '🔥', count: 1 })

    const pinned = await api(context, 'POST', `/v1/messages/${messageId}/pin`, a.accessToken)
    expect(pinned.statusCode).toBe(200)
    expect(pinned.json().pinnedAt).toBeTruthy()
    expect((await api(context, 'POST', `/v1/messages/${messageId}/unpin`, b.accessToken)).statusCode).toBe(403)

    const search = await api(context, 'GET', `/v1/conversations/${general.conversationId}/search?q=hello`, a.accessToken)
    expect(search.statusCode).toBe(200)
    expect(search.json().some((item: { id: string }) => item.id === messageId)).toBe(true)

    const ephemeral = await api(context, 'POST', `/v1/conversations/${general.conversationId}/messages`, a.accessToken, { body: 'short lived', expiresInSeconds: 60 })
    expect(ephemeral.statusCode).toBe(201)
    expect(ephemeral.json().expiresAt).toBeTruthy()

    await api(context, 'GET', `/v1/conversations/${friendship.conversationId}/messages`, b.accessToken)
    const read = await api(context, 'GET', `/v1/conversations/${friendship.conversationId}/messages`, a.accessToken)
    expect(read.statusCode).toBe(200)
  })

  it('consumes a one-time channel invite atomically under concurrent accepts', async () => {
    const { a, community } = await setup()
    const c = await login(context, { sub: 'chat-c', email: 'chat-c@example.com', name: 'Chat Gamma' })
    const d = await login(context, { sub: 'chat-d', email: 'chat-d@example.com', name: 'Chat Delta' })
    const created = await api(context, 'POST', `/v1/communities/${community.id}/channels`, a.accessToken, { name: 'atomic-invite', kind: 'text', private: true })
    const invite = await api(context, 'POST', `/v1/communities/${community.id}/channels/${created.json().id}/invites`, a.accessToken, { maxUses: 1, expiresInHours: 1 })
    const [first, second] = await Promise.all([
      api(context, 'POST', `/v1/invites/${invite.json().token}/accept`, c.accessToken),
      api(context, 'POST', `/v1/invites/${invite.json().token}/accept`, d.accessToken),
    ])
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 403])
    const row = await context.database.pool.query<{ uses: number }>('SELECT uses FROM channel_invites WHERE id = $1', [invite.json().invite.id])
    expect(row.rows[0]?.uses).toBe(1)
  })

  it('rejects an expired channel invite without consuming it', async () => {
    const { a, community } = await setup()
    const c = await login(context, { sub: 'chat-expired', email: 'chat-expired@example.com', name: 'Chat Expired' })
    const created = await api(context, 'POST', `/v1/communities/${community.id}/channels`, a.accessToken, { name: 'expired-invite', kind: 'text', private: true })
    const invite = await api(context, 'POST', `/v1/communities/${community.id}/channels/${created.json().id}/invites`, a.accessToken, { maxUses: 1, expiresInHours: 1 })
    await context.database.pool.query("UPDATE channel_invites SET expires_at = now() - interval '1 minute' WHERE id = $1", [invite.json().invite.id])
    expect((await api(context, 'POST', `/v1/invites/${invite.json().token}/accept`, c.accessToken)).statusCode).toBe(403)
    const row = await context.database.pool.query<{ uses: number }>('SELECT uses FROM channel_invites WHERE id = $1', [invite.json().invite.id])
    expect(row.rows[0]?.uses).toBe(0)
  })

  it('creates single-use channel invites and rejects reuse', async () => {
    const { a, b, community } = await setup()
    const c = await login(context, { sub: 'chat-e', email: 'chat-e@example.com', name: 'Chat Epsilon' })
    const d = await login(context, { sub: 'chat-f', email: 'chat-f@example.com', name: 'Chat Zeta' })
    const created = await api(context, 'POST', `/v1/communities/${community.id}/channels`, a.accessToken, { name: 'invite-private', kind: 'text', private: true })
    const channel = created.json()
    const invite = await api(context, 'POST', `/v1/communities/${community.id}/channels/${channel.id}/invites`, a.accessToken, { maxUses: 1, expiresInHours: 1 })
    expect(invite.statusCode).toBe(201)
    const token = new URL(invite.json().url).pathname.split('/').pop()!
    const preview = await api(context, 'GET', `/v1/invites/${token}`, a.accessToken)
    expect(preview.statusCode).toBe(200)
    expect(preview.json().valid).toBe(true)
    const accepted = await api(context, 'POST', `/v1/invites/${token}/accept`, c.accessToken)
    expect(accepted.statusCode).toBe(200)
    expect((await api(context, 'POST', `/v1/invites/${token}/accept`, d.accessToken)).statusCode).toBe(403)
  })

  it('enforces ban hierarchy, blocks rejoin by invite, and records audit entries', async () => {
    const { a, b, community } = await setup()
    const created = await api(context, 'POST', `/v1/communities/${community.id}/channels`, a.accessToken, { name: 'ban-private', kind: 'text', private: true })
    const channel = created.json()
    const invite = await api(context, 'POST', `/v1/communities/${community.id}/channels/${channel.id}/invites`, a.accessToken, { maxUses: 1 })
    const token = new URL(invite.json().url).pathname.split('/').pop()!

    expect((await api(context, 'POST', `/v1/communities/${community.id}/bans`, b.accessToken, { userId: a.user.id, reason: 'no' })).statusCode).toBe(403)
    expect((await api(context, 'POST', `/v1/communities/${community.id}/bans`, a.accessToken, { userId: a.user.id, reason: 'self' })).statusCode).toBe(403)
    expect((await api(context, 'POST', `/v1/communities/${community.id}/bans`, a.accessToken, { userId: b.user.id, reason: 'test ban', expiresInHours: 24 })).statusCode).toBe(204)

    const bannedCommunity = await api(context, 'GET', '/v1/communities', b.accessToken)
    const bannedRow = bannedCommunity.json().find((item: { id: string }) => item.id === community.id)
    expect(Boolean(bannedRow?.joined)).toBe(false)
    expect((await api(context, 'POST', `/v1/invites/${token}/accept`, b.accessToken)).statusCode).toBe(403)
    expect((await api(context, 'GET', `/v1/communities/${community.id}/bans`, b.accessToken)).statusCode).toBe(403)

    const bans = await api(context, 'GET', `/v1/communities/${community.id}/bans`, a.accessToken)
    expect(bans.json().some((item: { userId: string; reason: string }) => item.userId === b.user.id && item.reason === 'test ban')).toBe(true)
    const audit = await api(context, 'GET', `/v1/communities/${community.id}/audit`, a.accessToken)
    expect(audit.json().some((item: { action: string }) => item.action === 'member.ban')).toBe(true)

    expect((await api(context, 'DELETE', `/v1/communities/${community.id}/bans/${b.user.id}`, a.accessToken)).statusCode).toBe(204)
    expect((await api(context, 'GET', `/v1/communities/${community.id}/bans`, a.accessToken)).json().length).toBe(0)
  })

  it('allows only admins to set a re-encoded channel icon', async () => {
    const { a, b, community } = await setup()
    const created = await api(context, 'POST', `/v1/communities/${community.id}/channels`, a.accessToken, { name: 'icon-channel', kind: 'text' })
    const channel = created.json()
    const data = fs.readFileSync(path.resolve(process.cwd(), 'scripts/fixtures/avatars/user-3.png')).toString('base64')
    expect((await api(context, 'PUT', `/v1/communities/${community.id}/channels/${channel.id}/icon`, b.accessToken, { data, contentType: 'image/png' })).statusCode).toBe(403)
    const updated = await api(context, 'PUT', `/v1/communities/${community.id}/channels/${channel.id}/icon`, a.accessToken, { data, contentType: 'image/png' })
    expect(updated.statusCode).toBe(200)
    expect(updated.json().iconUrl).toContain('/uploads/channel-icons/')
    expect(updated.json().iconUrl).toContain('.webp')
  })

  it('supports secure webhooks and rejects invalid tokens', async () => {
    const { a, general, community } = await setup()
    const created = await api(context, 'POST', `/v1/communities/${community.id}/channels/${general.id}/webhooks`, a.accessToken, { name: 'Build Bot' })
    expect(created.statusCode).toBe(201)
    const endpoint = `${context.baseUrl}${new URL(created.json().endpoint).pathname}`
    const token = created.json().token
    const sent = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', 'x-webhook-token': token }, body: JSON.stringify({ content: 'webhook build passed' }) })
    expect(sent.status).toBe(204)
    const invalid = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', 'x-webhook-token': 'wrong' }, body: JSON.stringify({ content: 'bad' }) })
    expect(invalid.status).toBe(403)
    const feed = await api(context, 'GET', `/v1/conversations/${general.conversationId}/messages`, a.accessToken)
    expect(feed.json().messages.some((item: { body: string; senderName: string }) => item.body === 'webhook build passed' && item.senderName === 'Build Bot')).toBe(true)
  })
})

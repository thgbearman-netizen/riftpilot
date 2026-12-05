import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Match } from '@riftpilot/shared'
import type { TestContext } from './helpers.ts'
import { api, closeTestContext, createTestContext, login, makeFriends, resetDatabase } from './helpers.ts'

let context: TestContext

beforeAll(async () => {
  context = await createTestContext()
})
afterAll(async () => closeTestContext(context))
beforeEach(async () => resetDatabase(context))

async function twoUsers() {
  const a = await login(context, { sub: 'features-a', email: 'features-a@example.com', name: 'Alpha Features' })
  const b = await login(context, { sub: 'features-b', email: 'features-b@example.com', name: 'Beta Features' })
  return { a, b }
}

describe('conversation separation, read state, uploads, presets, insights', () => {
  it('separates direct messages from community channels and updates unread state', async () => {
    const { a, b } = await twoUsers()
    const friendship = await makeFriends(context, { token: a.accessToken, id: a.user.id }, { token: b.accessToken, id: b.user.id })
    await api(context, 'POST', `/v1/conversations/${friendship.conversationId}/messages`, b.accessToken, {
      body: 'Unread direct message',
      clientNonce: 'features-nonce-1',
    })
    const unreadBefore = await api(context, 'GET', '/v1/conversations/unread-count', a.accessToken)
    expect(unreadBefore.json().count).toBe(1)
    const directList = await api(context, 'GET', '/v1/conversations?kind=direct', a.accessToken)
    expect(directList.statusCode).toBe(200)
    expect(directList.json().every((item: { kind: string }) => item.kind === 'direct')).toBe(true)

    const community = await api(context, 'POST', '/v1/communities', a.accessToken, {
      name: 'Channel Separation',
      tag: 'CS',
      description: 'Live channel test community',
    })
    const channel = community.json().channels[0]
    const channelList = await api(context, 'GET', '/v1/conversations?kind=channel', a.accessToken)
    expect(channelList.statusCode).toBe(200)
    expect(channelList.json().every((item: { kind: string }) => item.kind === 'channel')).toBe(true)
    expect(channelList.json().some((item: { id: string }) => item.id === channel.conversationId)).toBe(true)

    const read = await api(context, 'GET', `/v1/conversations/${friendship.conversationId}/messages`, a.accessToken)
    expect(read.statusCode).toBe(200)
    const unreadAfter = await api(context, 'GET', '/v1/conversations/unread-count', a.accessToken)
    expect(unreadAfter.json().count).toBe(0)
  })

  it('uploads a real avatar and serves it from the uploads route', async () => {
    const { a } = await twoUsers()
    const fixture = path.resolve(process.cwd(), 'scripts/fixtures/avatars/user-1.png')
    const base64 = fs.readFileSync(fixture).toString('base64')
    const uploaded = await api(context, 'PUT', '/v1/me/avatar', a.accessToken, { data: base64, contentType: 'image/png' })
    expect(uploaded.statusCode).toBe(200)
    const body = uploaded.json()
    expect(body.avatarUrl).toContain('/uploads/avatars/')
    const urlPath = new URL(body.avatarUrl).pathname
    const asset = await fetch(`${context.baseUrl}${urlPath}`)
    expect(asset.status).toBe(200)
    expect(asset.headers.get('content-type')).toContain('image/webp')
  })

  it('rejects SVG disguised as PNG and strips trailing markup during re-encode', async () => {
    const { a } = await twoUsers()
    const svg = Buffer.from('<svg><script>alert(1)</script></svg>')
    const disguised = await api(context, 'PUT', '/v1/me/avatar', a.accessToken, { data: svg.toString('base64'), contentType: 'image/png' })
    expect(disguised.statusCode).toBe(400)

    const fixture = fs.readFileSync(path.resolve(process.cwd(), 'scripts/fixtures/avatars/user-2.png'))
    const polyglot = Buffer.concat([fixture, Buffer.from('<script>alert(1)</script>')])
    const uploaded = await api(context, 'PUT', '/v1/me/avatar', a.accessToken, { data: polyglot.toString('base64'), contentType: 'image/png' })
    expect(uploaded.statusCode).toBe(200)
    const body = uploaded.json()
    expect(body.avatarUrl).toContain('.webp')
    const stored = await fetch(`${context.baseUrl}${new URL(body.avatarUrl).pathname}`)
    const bytes = Buffer.from(await stored.arrayBuffer())
    expect(stored.headers.get('content-type')).toContain('image/webp')
    expect(bytes.includes(Buffer.from('<script>'))).toBe(false)
  })

  it('supports rune preset create, list, update, ownership, and delete', async () => {
    const { a, b } = await twoUsers()
    const created = await api(context, 'POST', '/v1/presets', a.accessToken, {
      championId: 'Ahri',
      role: 'MID',
      name: 'Alpha Ahri',
      primaryTree: 'Domination',
      secondaryTree: 'Sorcery',
      primarySelections: ['Electrocute'],
      secondarySelections: ['Manaflow Band', 'Transcendence'],
      shards: ['Adaptive Force', 'Adaptive Force', 'Health Scaling'],
      summonerSpells: ['Flash', 'Ignite'],
    })
    expect(created.statusCode).toBe(201)
    const preset = created.json()
    const list = await api(context, 'GET', '/v1/presets', a.accessToken)
    expect(list.json()).toHaveLength(1)
    const foreignDelete = await api(context, 'DELETE', `/v1/presets/${preset.id}`, b.accessToken)
    expect(foreignDelete.statusCode).toBe(404)
    const updated = await api(context, 'POST', '/v1/presets', a.accessToken, {
      id: preset.id,
      championId: 'Ahri',
      role: 'MID',
      name: 'Alpha Ahri Updated',
      primaryTree: 'Domination',
      secondaryTree: 'Sorcery',
      primarySelections: ['Electrocute'],
      secondarySelections: ['Manaflow Band', 'Transcendence'],
      shards: ['Adaptive Force', 'Adaptive Force', 'Health Scaling'],
      summonerSpells: ['Flash', 'Teleport'],
    })
    expect(updated.statusCode).toBe(200)
    expect(updated.json().name).toBe('Alpha Ahri Updated')
    const deleted = await api(context, 'DELETE', `/v1/presets/${preset.id}`, a.accessToken)
    expect(deleted.statusCode).toBe(204)
  })

  it('aggregates champion insights from cached official match data only for the owner', async () => {
    const { a, b } = await twoUsers()
    const accountId = randomUUID()
    await context.database.pool.query(
      `INSERT INTO riot_accounts (id, user_id, puuid, game_name, tag_line, region, platform, regional_route, is_active)
       VALUES ($1, $2, 'insight-puuid', 'InsightPilot', 'NA1', 'NA', 'na1', 'americas', true)`,
      [accountId, a.user.id],
    )
    const payload = (win: boolean, index: number): Match => ({
      id: `insight-match-${index}`,
      riotAccountId: accountId,
      matchId: `NA1_INSIGHT_${index}`,
      championId: 'Ahri',
      championName: 'Ahri',
      role: 'MID',
      queue: 'RANKED_SOLO',
      win,
      kills: 8 + index,
      deaths: 3,
      assists: 10,
      cs: 220 + index,
      csPerMin: 7.2,
      gold: 13000,
      damage: 28000,
      damageShare: 30,
      visionScore: 24,
      gameDurationSeconds: 1800,
      playedAt: new Date(Date.now() - index * 3600000).toISOString(),
      patch: '16.23',
      summonerSpells: ['Flash', 'Ignite'],
      items: [6655, 3020, 3089, 3157, 4645, 3135],
      itemNames: [],
      runes: { primaryTree: 'Domination', secondaryTree: 'Sorcery', keystone: 'Electrocute', primarySelections: ['Electrocute', 'Sudden Impact', 'Eyeball Collection', 'Ultimate Hunter'], secondarySelections: ['Manaflow Band', 'Transcendence'] },
      participants: [],
      timeline: [],
      aiReview: { headline: '', summary: '', strengths: [], focusAreas: [], turningPoint: '' },
    })
    for (let index = 0; index < 2; index += 1) {
      await context.database.pool.query(
        `INSERT INTO riot_matches (account_id, match_id, payload, played_at, queue, champion_id, win)
         VALUES ($1, $2, $3, now() - ($4 || ' hours')::interval, 'RANKED_SOLO', 'Ahri', $5)`,
        [accountId, `NA1_INSIGHT_${index}`, JSON.stringify(payload(index === 0, index)), index, index === 0],
      )
    }
    const insightResponse = await api(context, 'GET', `/v1/riot/accounts/${accountId}/champions/Ahri/insights`, a.accessToken)
    expect(insightResponse.statusCode).toBe(200)
    const insight = insightResponse.json()
    expect(insight.games).toBe(2)
    expect(insight.wins).toBe(1)
    expect(insight.winRate).toBe(50)
    expect(insight.builds[0].games).toBe(2)
    expect(insight.runePages[0].keystone).toBe('Electrocute')
    expect(insight.spellPairs[0].spells).toEqual(['Flash', 'Ignite'])
    const outsider = await api(context, 'GET', `/v1/riot/accounts/${accountId}/champions/Ahri/insights`, b.accessToken)
    expect(outsider.statusCode).toBe(404)
  })
})

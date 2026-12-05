import fs from 'node:fs'
import path from 'node:path'
import { createDatabase } from '../src/db/client.ts'
import { migrateDatabase } from '../src/db/migrate.ts'
import { RedisService } from '../src/lib/redis.ts'
import { buildServer } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { randomUUID } from 'node:crypto'
import type { GoogleIdentityVerifier } from '../src/lib/google-auth.ts'
import type { Match, MatchParticipant, Role } from '@riftpilot/shared'

const databaseUrl = 'postgres://riftpilot:riftpilot_dev@127.0.0.1:55432/riftpilot_e2e'
const redisUrl = 'redis://127.0.0.1:56379/3'
const port = 8799

const fakeGoogle: GoogleIdentityVerifier = {
  async verify(idToken: string) {
    const [, sub, email, ...name] = idToken.split(':')
    if (!sub || !email) throw new Error('Invalid E2E Google token')
    return { sub, email, emailVerified: true, name: name.join(':') || sub, picture: null }
  },
}

await migrateDatabase(databaseUrl)
const config = loadConfig({
  nodeEnv: 'test',
  port,
  host: '127.0.0.1',
  databaseUrl,
  redisUrl,
  jwtSecret: 'e2e-riftpilot-secret-0123456789abcdef',
  googleClientId: 'e2e-client',
  googleClientSecret: 'e2e-secret',
  googleRedirectUri: `http://127.0.0.1:${port}/v1/auth/google/callback`,
  publicUrl: `http://127.0.0.1:${port}`,
  uploadsDir: path.resolve(process.cwd(), 'uploads-e2e'),
  riotApiKey: '',
  logLevel: 'warn',
  registrationActivationRequired: false,
})
const database = createDatabase(databaseUrl, { max: 10 })
const redis = new RedisService(redisUrl)
await database.pool.query('TRUNCATE users CASCADE')
await database.pool.query('TRUNCATE communities CASCADE')
await database.pool.query('TRUNCATE oauth_transactions')
await database.pool.query('TRUNCATE email_deliveries')
fs.rmSync(path.resolve(process.cwd(), 'uploads-e2e'), { recursive: true, force: true })
fs.mkdirSync(path.resolve(process.cwd(), 'uploads-e2e'), { recursive: true })
await redis.client.flushdb()
const { app } = await buildServer({ config, database, redis, googleVerifier: fakeGoogle, ownResources: false, prewarm: true, logger: false })
await app.listen({ port, host: '127.0.0.1' })
const base = `http://127.0.0.1:${port}`


function participant(name: string, championId: string, role: Role, team: 'blue' | 'red', kills: number, deaths: number, assists: number, isPlayer = false, championName = championId): MatchParticipant {
  return {
    puuid: `e2e-${name.toLowerCase()}-${team}`,
    displayName: name,
    championId,
    championName,
    team,
    role,
    level: 18,
    kills,
    deaths,
    assists,
    cs: role === 'SUPPORT' ? 32 : 222,
    gold: 13200,
    damage: 28000,
    damageTaken: 18000,
    visionScore: 24,
    wardsPlaced: 9,
    items: [6655, 3020, 3089, 3157, 4645, 3135],
    itemNames: [],
    summonerSpells: role === 'JUNGLE' ? ['Flash', 'Smite'] : ['Flash', 'Ignite'],
    runes: { primaryTree: 'Domination', secondaryTree: 'Sorcery', keystone: 'Electrocute' },
    isPlayer,
  }
}

function fixtureMatch(index: number, championId: string, accountId: string): Match {
  const win = index % 3 !== 0
  const role: Role = 'MID'
  const k = 8 + (index % 6), d = 2 + (index % 3), a = 8 + (index % 5)
  const playedAt = new Date(Date.now() - index * 3 * 3600_000).toISOString()
  const player = participant('E2E Alpha', championId, role, 'blue', k, d, a, true)
  player.puuid = 'e2e-alpha-puuid'
  const allies: MatchParticipant[] = [player, participant('E2E Beta', 'LeeSin', 'JUNGLE', 'blue', 5, 4, 11), participant('E2E Gamma', 'Jinx', 'ADC', 'blue', 7, 3, 8), participant('E2E Delta', 'Leona', 'SUPPORT', 'blue', 2, 5, 14), participant('Rift Ally', 'Malphite', 'TOP', 'blue', 4, 3, 9)]
  const enemies: MatchParticipant[] = [participant('Rift Enemy 1', 'Yasuo', 'MID', 'red', 6, 7, 3), participant('Rift Enemy 2', 'Vi', 'JUNGLE', 'red', 4, 6, 8), participant('Rift Enemy 3', 'Caitlyn', 'ADC', 'red', 8, 4, 4), participant('Rift Enemy 4', 'Nautilus', 'SUPPORT', 'red', 1, 8, 9), participant('Rift Enemy 5', 'Garen', 'TOP', 'red', 5, 5, 3)]
  return {
    id: `NA1_E2E_${1000 + index}`,
    riotAccountId: accountId,
    matchId: `NA1_E2E_${1000 + index}`,
    championId,
    championName: championId,
    role,
    queue: index === 7 ? 'RANKED_FLEX' : 'RANKED_SOLO',
    win,
    kills: k,
    deaths: d,
    assists: a,
    cs: 232,
    csPerMin: 7.4,
    gold: 13800,
    damage: 31000,
    damageShare: 31,
    visionScore: 26,
    gameDurationSeconds: 1800,
    playedAt,
    patch: '16.23',
    summonerSpells: ['Flash', 'Ignite'],
    items: [6655, 3020, 3089, 3157, 4645, 3135],
    itemNames: [],
    runes: { primaryTree: 'Domination', secondaryTree: 'Sorcery', keystone: 'Electrocute', primarySelections: ['Electrocute', 'Sudden Impact', 'Eyeball Collection', 'Ultimate Hunter'], secondarySelections: ['Manaflow Band', 'Transcendence'] },
    participants: [...allies, ...enemies],
    timeline: [
      { minute: 4, type: 'kill', team: 'blue', title: 'First blood', description: 'A mid-lane trade opens the map.', championName: championId },
      { minute: 16, type: 'objective', team: 'blue', title: 'Dragon secured', description: 'Lane priority converts into river control.' },
      { minute: 27, type: 'fight', team: win ? 'blue' : 'red', title: 'Decisive fight', description: win ? 'A clean front-to-back fight closes the game.' : 'The enemy team finds the pick and closes the map.' },
    ],
    aiReview: {
      headline: win ? 'Clean conversion from a lane lead' : 'The losing pattern is visible in the sample',
      summary: `Cached fixture review for ${championId}. ${win ? 'The lead was converted into objective control.' : 'The lane phase did not become map pressure.'}`,
      strengths: ['Consistent farm', 'Presence around objectives'],
      focusAreas: ['Reset before the next objective', 'Track the first enemy rotation'],
      turningPoint: 'Late objective fight.',
    },
  }
}

async function seedRiotFixture(userId: string) {
  const accountId = randomUUID()
  await database.pool.query(
    `INSERT INTO riot_accounts (id, user_id, puuid, game_name, tag_line, region, platform, regional_route, summoner_level, profile_icon_id, rank_tier, rank_division, league_points, wins, losses, verified, verification_method, is_active, last_synced_at)
     VALUES ($1, $2, 'e2e-alpha-puuid', 'SoloPilot', 'NA1', 'NA', 'na1', 'americas', 438, 4568, 'Diamond', 'II', 74, 142, 118, false, 'public-api', true, now())`,
    [accountId, userId],
  )
  const championRotation = ['Ahri', 'Orianna', 'Akali', 'Kaisa', 'Ahri', 'Viktor', 'Sylas', 'Ahri', 'Orianna', 'Akali']
  for (let index = 0; index < championRotation.length; index += 1) {
    const match = fixtureMatch(index, championRotation[index]!, accountId)
    await database.pool.query(
      `INSERT INTO riot_matches (account_id, match_id, payload, played_at, queue, champion_id, win)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [accountId, match.matchId, JSON.stringify(match), new Date(match.playedAt), match.queue, match.championId, match.win],
    )
  }
}

async function openPresenceStream(accessToken: string) {
  const controller = new AbortController()
  const response = await fetch(`${base}/v1/events`, { headers: { authorization: `Bearer ${accessToken}` }, signal: controller.signal })
  if (!response.ok || !response.body) throw new Error(`presence stream failed ${response.status}`)
  const reader = response.body.getReader()
  void (async () => { try { while (true) { const { done } = await reader.read(); if (done) break } } catch {} })()
  return controller
}

async function login(name: string, email: string) {
  const response = await fetch(`${base}/v1/auth/google`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken: `test:${email}:${email}:${name}`, deviceName: 'E2E Alpha Desktop' }),
  })
  if (!response.ok) throw new Error(`login failed ${response.status} ${await response.text()}`)
  return response.json() as Promise<{ accessToken: string; refreshToken: string; user: { id: string; displayName: string; username: string } }>
}

async function api(path: string, token: string, options: { method?: string; body?: unknown } = {}) {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers: { authorization: `Bearer ${token}`, ...(options.body ? { 'content-type': 'application/json' } : {}) },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  })
  if (!response.ok) throw new Error(`${options.method ?? 'GET'} ${path} failed ${response.status}: ${await response.text()}`)
  return response.status === 204 ? null : response.json()
}

const alpha = await login('E2E Alpha', 'alpha@e2e.riftpilot.test')
const beta = await login('E2E Beta', 'beta@e2e.riftpilot.test')
const gamma = await login('E2E Gamma', 'gamma@e2e.riftpilot.test')
const delta = await login('E2E Delta', 'delta@e2e.riftpilot.test')

async function uploadAvatar(user: { accessToken: string }, file: string) {
  const data = fs.readFileSync(file).toString('base64')
  await api('/v1/me/avatar', user.accessToken, { method: 'PUT', body: { data, contentType: 'image/png' } })
}

await uploadAvatar(alpha, path.resolve(process.cwd(), 'scripts/fixtures/avatars/user-1.png'))
await uploadAvatar(beta, path.resolve(process.cwd(), 'scripts/fixtures/avatars/user-2.png'))
await uploadAvatar(gamma, path.resolve(process.cwd(), 'scripts/fixtures/avatars/user-3.png'))
await uploadAvatar(delta, path.resolve(process.cwd(), 'scripts/fixtures/avatars/user-4.png'))
await seedRiotFixture(alpha.user.id)

for (const [user, status, customStatus] of [
  [alpha, 'online', 'Looking for a duo'],
  [beta, 'online', 'In draft, talk later'],
  [gamma, 'idle', 'Coffee and VODs'],
  [delta, 'dnd', 'Scrim block'],
] as const) {
  await api('/v1/me', user.accessToken, { method: 'PATCH', body: { status, customStatus, bio: `${user.user.displayName} on RiftPilot.` } })
}

async function makeFriend(a: typeof alpha, b: typeof beta) {
  const request = await api('/v1/friends/requests', a.accessToken, { method: 'POST', body: { userId: b.user.id } })
  const accepted = await api(`/v1/friends/requests/${request.request.id}/accept`, b.accessToken, { method: 'POST' })
  return accepted.conversationId as string
}

const alphaBetaConversation = await makeFriend(alpha, beta)
const alphaGammaConversation = await makeFriend(alpha, gamma)
await makeFriend(beta, gamma)
await api('/v1/friends/requests', delta.accessToken, { method: 'POST', body: { userId: alpha.user.id } })

await api(`/v1/conversations/${alphaBetaConversation}/messages`, beta.accessToken, { method: 'POST', body: { body: 'Welcome to the live RiftPilot backend. This is a real SSE message.', clientNonce: 'e2e-seed-message-1' } })
await api(`/v1/conversations/${alphaBetaConversation}/messages`, alpha.accessToken, { method: 'POST', body: { body: 'SSE is stable on this side too. Ready for the next game?', clientNonce: 'e2e-seed-message-2' } })
await api(`/v1/conversations/${alphaBetaConversation}/messages`, beta.accessToken, { method: 'POST', body: { body: 'Queue in five. I want to test the new draft room.', clientNonce: 'e2e-seed-message-3' } })
await api(`/v1/conversations/${alphaGammaConversation}/messages`, gamma.accessToken, { method: 'POST', body: { body: 'Your Ahri sample is looking clean this week. What changed?', clientNonce: 'e2e-seed-message-4' } })

const community = await api('/v1/communities', alpha.accessToken, { method: 'POST', body: { name: 'Arcade Testers', tag: 'ARC', description: 'A live E2E community with real backend channels.' } })
const general = community.channels.find((channel: { name: string }) => channel.name === 'general')
const lfg = community.channels.find((channel: { name: string }) => channel.name === 'looking-for-group')
for (const user of [beta, gamma, delta]) {
  await api(`/v1/communities/${community.id}/join`, user.accessToken, { method: 'POST' })
}
await api(`/v1/conversations/${general.conversationId}/messages`, alpha.accessToken, { method: 'POST', body: { body: 'The community channel is live.', clientNonce: 'e2e-seed-message-5' } })
await api(`/v1/conversations/${general.conversationId}/messages`, gamma.accessToken, { method: 'POST', body: { body: 'Four real test users are connected to this backend.', clientNonce: 'e2e-seed-message-6' } })
await api(`/v1/conversations/${lfg.conversationId}/messages`, delta.accessToken, { method: 'POST', body: { body: 'Looking for a support for flex tonight. Emerald-ish lobbies.', clientNonce: 'e2e-seed-message-7' } })

await openPresenceStream(beta.accessToken)
await openPresenceStream(gamma.accessToken)
await openPresenceStream(delta.accessToken)
for (const user of [beta, gamma, delta]) {
  await database.pool.query(
    `INSERT INTO presence_connections (id, user_id, expires_at, user_agent)
     VALUES ($1, $2, now() + interval '1 day', 'E2E presence harness')
     ON CONFLICT (id) DO NOTHING`,
    [randomUUID(), user.user.id],
  )
}

fs.writeFileSync('/tmp/riftpilot-e2e-session.json', JSON.stringify({
  alpha: { refreshToken: alpha.refreshToken, userId: alpha.user.id, displayName: alpha.user.displayName },
  beta: { userId: beta.user.id, displayName: beta.user.displayName, refreshToken: beta.refreshToken },
  gamma: { userId: gamma.user.id, displayName: gamma.user.displayName, refreshToken: gamma.refreshToken },
  delta: { userId: delta.user.id, displayName: delta.user.displayName, refreshToken: delta.refreshToken },
  conversationId: alphaBetaConversation,
  alphaGammaConversation,
  communityId: community.id,
  channelId: general.id,
  lfgChannelId: lfg.id,
  baseUrl: base,
}, null, 2))

console.log(`E2E_READY ${base} ${alpha.user.displayName} ${alphaBetaConversation}`)

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { TestContext } from './helpers.ts'
import { api, closeTestContext, createTestContext, login, resetDatabase } from './helpers.ts'

let context: TestContext

beforeAll(async () => {
  context = await createTestContext()
})
afterAll(async () => closeTestContext(context))
beforeEach(async () => resetDatabase(context))

describe('live static and official Riot integration boundaries', () => {
  it('loads live Data Dragon game data', async () => {
    const response = await context.app.inject({ method: 'GET', url: '/v1/game-data' })
    expect(response.statusCode).toBe(200)
    const data = response.json()
    expect(data.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(data.champions.length).toBeGreaterThan(100)
    expect(data.items.length).toBeGreaterThan(50)
    expect(data.runeStyles).toHaveLength(5)
    expect(data.champions.find((champion: { name: string }) => champion.name === 'Ahri')).toBeTruthy()
  }, 30_000)

  it('reports Riot as not configured without inventing account data', async () => {
    const user = await login(context, { sub: 'riot-a', email: 'riot-a@example.com' })
    const list = await api(context, 'GET', '/v1/riot/accounts', user.accessToken)
    expect(list.statusCode).toBe(200)
    expect(list.json()).toEqual({ accounts: [], activeAccountId: null, riotEnabled: false })
    const link = await api(context, 'POST', '/v1/riot/accounts/link', user.accessToken, {
      gameName: 'Faker',
      tagLine: 'KR1',
      region: 'KR',
    })
    expect(link.statusCode).toBe(503)
    expect(link.json().code).toBe('riot_not_configured')
  })

  it('requires authentication for private endpoints', async () => {
    const response = await context.app.inject({ method: 'GET', url: '/v1/conversations' })
    expect(response.statusCode).toBe(401)
  })
})

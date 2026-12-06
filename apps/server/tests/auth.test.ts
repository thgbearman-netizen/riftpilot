import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { TestContext } from './helpers.ts'
import { closeTestContext, createTestContext, login, resetDatabase } from './helpers.ts'

let context: TestContext

beforeAll(async () => {
  context = await createTestContext()
})
afterAll(async () => closeTestContext(context))
beforeEach(async () => resetDatabase(context))

describe('Google-only authentication', () => {
  it('creates a local account from a verified Google identity', async () => {
    const result = await login(context, { sub: 'google-1', email: 'one@example.com', name: 'Pilot One' })
    expect(result.user.displayName).toBe('Pilot One')
    expect(result.user.username).toBeTruthy()
    expect(result.accessToken).toBeTruthy()
    expect(result.refreshToken).toBeTruthy()
    expect(result.session.deviceName).toBe('Test harness')
    const me = await context.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${result.accessToken}` } })
    expect(me.statusCode).toBe(200)
    expect(me.json().email).toBe('one@example.com')
    const stored = await context.database.pool.query('SELECT account_status FROM users WHERE id = $1', [result.user.id])
    expect(stored.rows[0].account_status).toBe('active')
  })

  it('rejects unverified Google emails', async () => {
    const response = await context.app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      payload: { idToken: 'unverified:google-bad:bad@example.com' },
    })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('google_email_unverified')
  })

  it('deletes an account, revokes sessions, and rejects the old session', async () => {
    const created = await login(context, { sub: 'delete-me', email: 'delete-me@example.com', name: 'Delete Me' })
    const removed = await context.app.inject({ method: 'DELETE', url: '/v1/me', headers: { authorization: `Bearer ${created.accessToken}` } })
    expect(removed.statusCode).toBe(204)
    const oldSession = await context.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${created.accessToken}` } })
    expect(oldSession.statusCode).toBe(401)
    expect(oldSession.json().code).toBe('session_revoked')
    const refresh = await context.app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: created.refreshToken } })
    expect(refresh.statusCode).toBe(401)
  })

  it('rotates refresh tokens and detects reuse', async () => {
    const loginResult = await login(context, { sub: 'google-2', email: 'two@example.com' })
    const firstRefresh = await context.app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: loginResult.refreshToken },
    })
    expect(firstRefresh.statusCode).toBe(200)
    const firstBody = firstRefresh.json()
    expect(firstBody.refreshToken).not.toBe(loginResult.refreshToken)

    const reuse = await context.app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: loginResult.refreshToken },
    })
    expect(reuse.statusCode).toBe(401)
    expect(reuse.json().code).toBe('session_reuse_detected')

    const rotatedUse = await context.app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: firstBody.refreshToken },
    })
    expect(rotatedUse.statusCode).toBe(401)
  })

  it('lists and revokes active sessions', async () => {
    const result = await login(context, { sub: 'google-3', email: 'three@example.com' })
    const sessions = await context.app.inject({
      method: 'GET',
      url: '/v1/auth/sessions',
      headers: { authorization: `Bearer ${result.accessToken}` },
    })
    expect(sessions.statusCode).toBe(200)
    expect(sessions.json()).toHaveLength(1)
    const sessionId = sessions.json()[0].id
    const revoked = await context.app.inject({
      method: 'DELETE',
      url: `/v1/auth/sessions/${sessionId}`,
      headers: { authorization: `Bearer ${result.accessToken}` },
    })
    expect(revoked.statusCode).toBe(204)
    const after = await context.app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${result.accessToken}` },
    })
    expect(after.statusCode).toBe(401)
  })

  it('rate limits OAuth start and desktop exchange', async () => {
    const state = 'oauth-rate-state-0123456789'
    let startStatus = 0
    for (let index = 0; index < 31; index += 1) {
      const response = await context.app.inject({ method: 'GET', url: `/v1/auth/google/start?return_uri=${encodeURIComponent('http://127.0.0.1:5555/callback')}&state=${state}` })
      startStatus = response.statusCode
      if (startStatus === 429) break
    }
    expect(startStatus).toBe(429)

    let exchangeStatus = 0
    for (let index = 0; index < 31; index += 1) {
      const response = await context.app.inject({ method: 'POST', url: '/v1/auth/desktop/exchange', payload: { code: 'x'.repeat(24) } })
      exchangeStatus = response.statusCode
      if (exchangeStatus === 429) break
    }
    expect(exchangeStatus).toBe(429)
  })

  it('rate limits session-management reads', async () => {
    const created = await login(context, { sub: 'session-rate', email: 'session-rate@example.com', name: 'Session Rate' })
    let status = 0
    for (let index = 0; index < 121; index += 1) {
      const response = await context.app.inject({ method: 'GET', url: '/v1/auth/sessions', headers: { authorization: `Bearer ${created.accessToken}` } })
      status = response.statusCode
      if (status === 429) break
    }
    expect(status).toBe(429)
  })

  it('does not create plaintext passwords', async () => {
    const result = await login(context, { sub: 'google-4', email: 'four@example.com' })
    const row = await context.database.pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name ILIKE '%password%'",
    )
    expect(row.rows).toHaveLength(0)
    expect(result.user.email).toBeTruthy()
  })

describe('Authentication hardening', () => {
  it('links a verified Google account to an existing email case-insensitively', async () => {
    const first = await login(context, { sub: 'case-old', email: 'Case@Example.com' })
    await context.database.pool.query("UPDATE users SET email = 'Case@Example.com' WHERE id = $1", [first.user.id])
    const second = await login(context, { sub: 'case-new', email: 'case@example.com' })
    expect(second.user.id).toBe(first.user.id)
    const users = await context.database.pool.query('SELECT count(*)::int AS count FROM users WHERE lower(btrim(email)) = $1', ['case@example.com'])
    expect(users.rows[0].count).toBe(1)
  })

  it('blocks disabled users from protected routes and re-login', async () => {
    const session = await login(context, { sub: 'disabled-user', email: 'disabled@example.com' })
    await context.database.pool.query("UPDATE users SET account_status = 'disabled' WHERE id = $1", [session.user.id])
    const me = await context.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${session.accessToken}` } })
    expect(me.statusCode).toBe(403)
    const relogin = await context.app.inject({
      method: 'POST',
      url: '/v1/auth/google',
      payload: { idToken: 'test:disabled-user:disabled@example.com:Disabled' },
    })
    expect(relogin.statusCode).toBe(403)
  })

  it('revokes the server session on logout', async () => {
    const session = await login(context, { sub: 'logout-user', email: 'logout@example.com' })
    const logout = await context.app.inject({ method: 'POST', url: '/v1/auth/logout', headers: { authorization: `Bearer ${session.accessToken}` }, payload: {} })
    expect(logout.statusCode).toBe(204)
    const me = await context.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${session.accessToken}` } })
    expect(me.statusCode).toBe(401)
  })
})
})

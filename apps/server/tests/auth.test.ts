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

  it('requires a one-time registration invite for new accounts', async () => {
    const inviter = await login(context, { sub: 'inviter', email: 'inviter@example.com', name: 'Inviter' })
    const invite = await context.app.inject({ method: 'POST', url: '/v1/auth/registration-invites', headers: { authorization: `Bearer ${inviter.accessToken}` }, payload: { email: 'new-account@example.com' } })
    expect(invite.statusCode).toBe(201)
    const code = invite.json().code as string
    expect(code).toBeTruthy()
    context.config.registrationInviteRequired = true
    try {
      const registered = await context.app.inject({ method: 'POST', url: '/v1/auth/google', payload: { idToken: 'test:new-account@example.com:new-account@example.com:New Account', inviteCode: code } })
      expect(registered.statusCode).toBe(200)
      const reused = await context.app.inject({ method: 'POST', url: '/v1/auth/google', payload: { idToken: 'test:other-account@example.com:other-account@example.com:Other Account', inviteCode: code } })
      expect(reused.statusCode).toBe(403)
    } finally {
      context.config.registrationInviteRequired = false
    }
  })

  it('does not create plaintext passwords', async () => {
    const result = await login(context, { sub: 'google-4', email: 'four@example.com' })
    const row = await context.database.pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name ILIKE '%password%'",
    )
    expect(row.rows).toHaveLength(0)
    expect(result.user.email).toBeTruthy()
  })
})

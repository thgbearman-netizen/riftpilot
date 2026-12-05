import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import type { TestContext } from './helpers.ts'
import { closeTestContext, createTestContext, login, resetDatabase } from './helpers.ts'

let context: TestContext

beforeAll(async () => {
  context = await createTestContext()
})
afterAll(async () => closeTestContext(context))
beforeEach(async () => resetDatabase(context))

async function insertPending(input: {
  id?: string
  sub?: string
  email?: string
  code?: string
  expiresInMinutes?: number
  lastSentAt?: string
  sends?: number
  codeVersion?: number
} = {}): Promise<{ id: string; code: string }> {
  const id = input.id ?? randomUUID()
  const code = input.code ?? '123456'
  const version = input.codeVersion ?? 1
  const hash = version >= 2
    ? createHmac('sha256', context.config.activationCodePepper).update(code).digest('hex')
    : createHash('sha256').update(code).digest('hex')
  await context.database.pool.query(
    `INSERT INTO pending_registrations (id, google_sub, email, display_name, email_verified, code_hash, code_version, expires_at, last_sent_at, sends)
     VALUES ($1, $2, $3, 'Pending User', true, $4, $5, now() + ($6 || ' minutes')::interval, $7::timestamptz, $8)`,
    [id, input.sub ?? `sub-${id}`, input.email ?? `pending-${id}@example.com`, hash, version, String(input.expiresInMinutes ?? 10), input.lastSentAt ?? new Date().toISOString(), input.sends ?? 1],
  )
  return { id, code }
}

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

  it('verifies a pending registration and creates the session', async () => {
    context.config.registrationActivationRequired = true
    const pendingId = randomUUID()
    const code = '123456'
    const hash = createHash('sha256').update(code).digest('hex')
    await context.database.pool.query(
      `INSERT INTO pending_registrations (id, google_sub, email, display_name, email_verified, code_hash, expires_at)
       VALUES ($1, 'new-google-sub', 'new-account@example.com', 'New Account', true, $2, now() + interval '10 minutes')`,
      [pendingId, hash],
    )
    try {
      const verified = await context.app.inject({ method: 'POST', url: '/v1/auth/registration/verify', payload: { pendingId, code } })
      expect(verified.statusCode).toBe(200)
      expect(verified.json().user.email).toBe('new-account@example.com')
      expect(verified.json().accessToken).toBeTruthy()
    } finally {
      context.config.registrationActivationRequired = false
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

describe('Authentication hardening', () => {
  it('creates exactly one user when two verification requests race', async () => {
    context.config.registrationActivationRequired = true
    try {
      const pending = await insertPending({ email: 'race@example.com' })
      const [first, second] = await Promise.all([
        context.app.inject({ method: 'POST', url: '/v1/auth/registration/verify', payload: { pendingId: pending.id, code: pending.code } }),
        context.app.inject({ method: 'POST', url: '/v1/auth/registration/verify', payload: { pendingId: pending.id, code: pending.code } }),
      ])
      expect([first.statusCode, second.statusCode].sort()).toEqual([200, 401])
      const users = await context.database.pool.query('SELECT count(*)::int AS count FROM users WHERE email = $1', ['race@example.com'])
      expect(users.rows[0].count).toBe(1)
    } finally {
      context.config.registrationActivationRequired = false
    }
  })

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

  it('enforces attempt and expiry limits', async () => {
    const pending = await insertPending({ email: 'attempts@example.com' })
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const wrong = await context.app.inject({ method: 'POST', url: '/v1/auth/registration/verify', payload: { pendingId: pending.id, code: '000000' } })
      expect(wrong.statusCode).toBe(401)
    }
    const locked = await context.app.inject({ method: 'POST', url: '/v1/auth/registration/verify', payload: { pendingId: pending.id, code: pending.code } })
    expect(locked.statusCode).toBe(403)
    const expired = await insertPending({ email: 'expired@example.com', expiresInMinutes: -1 })
    const expiredResponse = await context.app.inject({ method: 'POST', url: '/v1/auth/registration/verify', payload: { pendingId: expired.id, code: expired.code } })
    expect(expiredResponse.statusCode).toBe(401)
    expect(expiredResponse.json().code).toBe('activation_expired')
  })

  it('enforces the resend cooldown inside the pending record', async () => {
    const pending = await insertPending({ email: 'cooldown@example.com', lastSentAt: new Date().toISOString() })
    const response = await context.app.inject({ method: 'POST', url: '/v1/auth/registration/resend', payload: { pendingId: pending.id } })
    expect(response.statusCode).toBe(429)
  })

  it('consumes a pending handoff exactly once under concurrency', async () => {
    const pending = await insertPending({ email: 'handoff@example.com' })
    const code = 'handoff-code-0123456789abcdef'
    await context.database.pool.query(
      "INSERT INTO pending_registration_handoffs (pending_id, code_hash, expires_at) VALUES ($1, $2, now() + interval '90 seconds')",
      [pending.id, createHash('sha256').update(code).digest('hex')],
    )
    const [first, second] = await Promise.all([
      context.app.inject({ method: 'POST', url: '/v1/auth/desktop/exchange', payload: { code } }),
      context.app.inject({ method: 'POST', url: '/v1/auth/desktop/exchange', payload: { code } }),
    ])
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 401])
  })

  it('accepts HMAC-versioned activation codes', async () => {
    context.config.registrationActivationRequired = true
    try {
      const pending = await insertPending({ email: 'hmac@example.com', codeVersion: 2 })
      const response = await context.app.inject({ method: 'POST', url: '/v1/auth/registration/verify', payload: { pendingId: pending.id, code: pending.code } })
      expect(response.statusCode).toBe(200)
    } finally {
      context.config.registrationActivationRequired = false
    }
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

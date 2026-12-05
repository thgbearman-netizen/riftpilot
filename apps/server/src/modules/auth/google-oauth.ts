import { createHash } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { AppConfig } from '../../config.ts'
import type { DatabaseHandle } from '../../db/client.ts'
import { oauthTransactions } from '../../db/schema.ts'
import { badRequest, serviceUnavailable, unauthorized } from '../../lib/errors.ts'
import { createOpaqueToken, sha256 } from '../../lib/crypto.ts'
import type { GoogleIdentityVerifier } from '../../lib/google-auth.ts'
import type { AuthService } from './service.ts'

const GOOGLE_AUTH_HOST = ['accounts', 'google', 'com'].join('.')
const GOOGLE_TOKEN_HOST = ['oauth2', 'googleapis', 'com'].join('.')
const SCHEME = 'https' + ':' + '/' + '/'

interface TokenResponse {
  id_token?: string
  access_token?: string
  error?: string
  error_description?: string
}

export interface OAuthRedirect {
  redirectUri: string
}

export class GoogleOAuthService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseHandle,
    private readonly google: GoogleIdentityVerifier,
    private readonly auth: AuthService,
  ) {}

  private assertConfigured(): void {
    if (!this.config.googleEnabled || !this.config.googleClientId || !this.config.googleClientSecret) {
      throw serviceUnavailable(
        'Google OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI on the server.',
        'google_not_configured',
      )
    }
  }

  validateReturnUri(returnUri: string): URL {
    let parsed: URL
    try {
      parsed = new URL(returnUri)
    } catch {
      throw badRequest('Invalid desktop return URI.', 'invalid_return_uri')
    }
    const loopback = parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') && parsed.pathname === '/callback'
    const appScheme = parsed.protocol === 'riftpilot:' && parsed.hostname === 'auth' && parsed.pathname === '/callback'
    if ((!loopback && !appScheme) || parsed.username || parsed.password) {
      throw badRequest('Desktop authentication must return to the RiftPilot app or a loopback callback.', 'invalid_return_uri')
    }
    return parsed
  }

  async start(returnUri: string, desktopState: string, inviteCode?: string): Promise<string> {
    this.assertConfigured()
    if (desktopState.length < 20 || desktopState.length > 200) throw badRequest('Invalid desktop state.', 'invalid_state')
    const parsed = this.validateReturnUri(returnUri)
    const browserState = createOpaqueToken(32)
    const codeVerifier = createOpaqueToken(48)
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
    const expiresAt = new Date(Date.now() + 10 * 60_000)
    await this.database.pool.query('DELETE FROM oauth_transactions WHERE expires_at < now() - interval \'1 hour\'')
    await this.database.db.insert(oauthTransactions).values({
      browserState,
      desktopState,
      returnUri: parsed.toString(),
      codeVerifier,
      registrationInviteHash: inviteCode ? sha256(inviteCode) : null,
      expiresAt,
    })
    const params = new URLSearchParams({
      client_id: this.config.googleClientId,
      redirect_uri: this.config.googleRedirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: browserState,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      access_type: 'online',
      prompt: 'select_account',
      include_granted_scopes: 'true',
    })
    return `${SCHEME}${GOOGLE_AUTH_HOST}/o/oauth2/v2/auth?${params.toString()}`
  }

  async callback(code: string, state: string, ip: string): Promise<OAuthRedirect> {
    this.assertConfigured()
    if (!code || !state) throw badRequest('Google did not return an authorization code.', 'missing_google_code')
    const transaction = (
      await this.database.db
        .select()
        .from(oauthTransactions)
        .where(and(eq(oauthTransactions.browserState, state), isNull(oauthTransactions.consumedAt)))
        .limit(1)
    )[0]
    if (!transaction || transaction.expiresAt.getTime() <= Date.now()) {
      throw unauthorized('Google sign-in transaction expired. Return to RiftPilot and try again.', 'oauth_transaction_expired')
    }
    const consumed = await this.database.pool.query(
      'UPDATE oauth_transactions SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL RETURNING id',
      [transaction.id],
    )
    if (!consumed.rowCount) throw unauthorized('This Google sign-in transaction was already used.', 'oauth_transaction_used')

    const body = new URLSearchParams({
      code,
      client_id: this.config.googleClientId,
      client_secret: this.config.googleClientSecret,
      redirect_uri: this.config.googleRedirectUri,
      grant_type: 'authorization_code',
      code_verifier: transaction.codeVerifier,
    })
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15_000)
    let token: TokenResponse
    try {
      const response = await fetch(`${SCHEME}${GOOGLE_TOKEN_HOST}/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body,
        signal: controller.signal,
      })
      token = (await response.json()) as TokenResponse
      if (!response.ok) {
        throw unauthorized(token.error_description || 'Google token exchange failed.', 'google_token_exchange_failed')
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw serviceUnavailable('Google token exchange timed out.', 'google_token_timeout')
      }
      throw error
    } finally {
      clearTimeout(timeout)
    }
    if (!token.id_token) throw unauthorized('Google did not return an identity token.', 'google_missing_id_token')
    const identity = await this.google.verify(token.id_token)
    const outcome = await this.auth.resolveGoogleOrPending(identity)
    const handoff = 'user' in outcome
      ? await this.auth.createDesktopHandoff(outcome.user.id, ip)
      : await this.auth.createPendingHandoff(outcome.pending.id, ip)
    const redirect = new URL(transaction.returnUri)
    redirect.searchParams.set('code', handoff.code)
    redirect.searchParams.set('state', transaction.desktopState)
    await this.database.pool.query('UPDATE oauth_transactions SET code_verifier = $1 WHERE id = $2', ['', transaction.id])
    return { redirectUri: redirect.toString() }
  }

  async exchange(code: string, meta: { ip: string; userAgent: string; deviceName?: string }) {
    return this.auth.exchangeDesktopOrPending(code, {
      ip: meta.ip,
      userAgent: meta.userAgent,
      ...(meta.deviceName ? { deviceName: meta.deviceName } : {}),
    })
  }
}

import { randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { shell } from 'electron'
import type { AuthResult } from '@riftpilot/shared'
import type { ServerClient } from './client.ts'

interface PendingSignIn {
  state: string
  resolve: (auth: AuthResult) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
  server: Server
}

function successPage(): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>RiftPilot signed in</title><style>body{margin:0;background:#070b14;color:#f4f1f7;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;display:grid;place-items:center;height:100vh}main{max-width:420px;padding:32px;text-align:center}h1{font-size:22px;margin:0 0 10px;color:#ff8a8d}p{color:#a7aec1;line-height:1.6;font-size:14px}a{color:#ff8a8d}</style></head><body><main><h1>You're signed in.</h1><p>RiftPilot is opening in the desktop app. This browser tab can be closed.</p><p><a href="riftpilot://auth/success">Open RiftPilot</a></p></main><script>setTimeout(function(){try{window.close()}catch(e){}},350)</script></body></html>`
}

function errorPage(message: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>RiftPilot sign-in</title><style>body{margin:0;background:#070b14;color:#f4f1f7;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;display:grid;place-items:center;height:100vh}main{max-width:420px;padding:32px;text-align:center}h1{font-size:22px;margin:0 0 10px;color:#ff8a8d}p{color:#a7aec1;line-height:1.6;font-size:14px}</style></head><body><main><h1>Sign-in could not complete.</h1><p>${message}</p></main></body></html>`
}

export class GoogleOAuthClient {
  private pending: PendingSignIn | null = null

  constructor(
    private readonly server: ServerClient,
    private readonly log: (level: 'info' | 'warn' | 'error', message: string) => void,
    private readonly onAuthenticated?: (auth: AuthResult) => void,
  ) {}

  async signIn(inviteCode?: string): Promise<AuthResult> {
    if (this.pending) throw new Error('Google sign-in is already in progress.')
    const config = await this.server.serverConfigOrFetch(true)
    if (!config.googleEnabled) {
      throw new Error(
        'Google sign-in is not configured on the RiftPilot backend. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI, then restart the API.',
      )
    }

    const state = randomBytes(32).toString('base64url')
    const loopback = createServer((request, response) => {
      void this.handleLoopback(request, response, state)
    })
    await new Promise<void>((resolve, reject) => {
      loopback.once('error', reject)
      loopback.listen(0, '127.0.0.1', () => resolve())
    })
    loopback.unref()
    const address = loopback.address()
    if (!address || typeof address === 'string') {
      loopback.close()
      throw new Error('Could not open the local Google sign-in callback.')
    }
    const returnUri = `http://127.0.0.1:${address.port}/callback`
    const startUrl = new URL('/v1/auth/google/start', this.server.baseUrl)
    startUrl.searchParams.set('return_uri', returnUri)
    startUrl.searchParams.set('state', state)
    if (inviteCode?.trim()) startUrl.searchParams.set('invite_code', inviteCode.trim())

    return new Promise<AuthResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        const pending = this.pending
        this.pending = null
        pending?.server.close()
        pending?.reject(new Error('Google sign-in timed out. Start it again from RiftPilot.'))
      }, 5 * 60_000)
      timer.unref?.()
      const pending: PendingSignIn = { state, resolve, reject, timer, server: loopback }
      this.pending = pending
      this.log('info', 'Opening Google sign-in in the system browser')
      void shell.openExternal(startUrl.toString()).catch((error: unknown) => {
        if (this.pending !== pending) return
        this.finish(pending, error instanceof Error ? error : new Error(String(error)))
      })
    })
  }

  /** Handles a code delivered through the OS deep link when that return path is used. */
  async handleCallback(rawUrl: string): Promise<boolean> {
    let parsed: URL
    try {
      parsed = new URL(rawUrl)
    } catch {
      return false
    }
    if (parsed.protocol !== 'riftpilot:' || parsed.hostname !== 'auth' || parsed.pathname !== '/callback') return false
    const pending = this.pending
    if (!pending) {
      this.log('warn', 'Ignored Google callback without a pending desktop sign-in.')
      return true
    }
    if (parsed.searchParams.get('state') !== pending.state) {
      // An unrelated or stale deep link must not cancel the current sign-in.
      this.log('warn', 'Ignored Google deep-link callback with a mismatched state.')
      return true
    }
    await this.complete(pending, parsed.searchParams.get('code'), parsed.searchParams.get('error'), parsed.searchParams.get('error_description'))
    return true
  }

  private async handleLoopback(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, expectedState: string): Promise<void> {
    const pending = this.pending
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (request.method !== 'GET' || url.pathname !== '/callback' || !pending || pending.state !== expectedState) {
      response.writeHead(400, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(errorPage('This sign-in link is no longer valid. Start again from RiftPilot.'))
      return
    }
    if (url.searchParams.get('state') !== expectedState) {
      response.writeHead(400, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(errorPage('The sign-in state did not match. Start again from RiftPilot.'))
      return
    }
    const error = url.searchParams.get('error')
    if (error) {
      response.writeHead(400, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(errorPage(url.searchParams.get('error_description') || 'Google cancelled the sign-in.'))
      await this.complete(pending, null, error, url.searchParams.get('error_description'))
      return
    }
    const code = url.searchParams.get('code')
    if (!code) {
      response.writeHead(400, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(errorPage('The backend did not return a sign-in code.'))
      await this.complete(pending, null, null, null)
      return
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    response.end(successPage())
    await this.complete(pending, code, null, null)
  }

  private async complete(pending: PendingSignIn, code: string | null, oauthError: string | null, description: string | null): Promise<void> {
    if (oauthError) {
      this.finish(pending, new Error(`Google sign-in failed: ${description || oauthError}`))
      return
    }
    if (!code) {
      this.finish(pending, new Error('The backend did not return a desktop handoff code.'))
      return
    }
    try {
      const auth = await this.server.exchangeDesktopCode(code)
      this.finish(pending, null, auth)
      this.onAuthenticated?.(auth)
    } catch (error) {
      this.finish(pending, error instanceof Error ? error : new Error(String(error)))
    }
  }

  private finish(pending: PendingSignIn, error: Error | null, auth?: AuthResult): void {
    if (this.pending === pending) this.pending = null
    clearTimeout(pending.timer)
    pending.server.close()
    if (error) pending.reject(error)
    else if (auth) pending.resolve(auth)
  }
}

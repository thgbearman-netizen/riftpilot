import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ openExternal: vi.fn() }))
vi.mock('electron', () => ({ shell: { openExternal: mocks.openExternal } }))

import { GoogleOAuthClient } from '../src/main/server/oauth.ts'

function fakeServer() {
  const auth = { accessToken: 'access', refreshToken: 'refresh', expiresIn: 900, session: {}, user: {} } as never
  return {
    baseUrl: 'http://127.0.0.1:8787',
    serverConfigOrFetch: vi.fn(async () => ({ googleEnabled: true })),
    exchangeDesktopCode: vi.fn(async () => auth),
    auth,
  }
}

async function startSignIn(server: ReturnType<typeof fakeServer>) {
  const client = new GoogleOAuthClient(server as never, () => undefined)
  const promise = client.signIn()
  await vi.waitFor(() => expect(mocks.openExternal).toHaveBeenCalled())
  const startUrl = new URL(mocks.openExternal.mock.calls.at(-1)![0] as string)
  const returnUri = new URL(startUrl.searchParams.get('return_uri')!)
  const state = startUrl.searchParams.get('state')!
  return { client, promise, returnUri, state }
}

beforeEach(() => mocks.openExternal.mockResolvedValue(undefined))
afterEach(() => mocks.openExternal.mockReset())

describe('desktop Google OAuth callback', () => {
  it('uses a loopback callback, accepts exactly one code, and rejects replay', async () => {
    const server = fakeServer()
    const { promise, returnUri, state } = await startSignIn(server)
    const callback = new URL(returnUri)
    callback.searchParams.set('code', 'one-use-code')
    callback.searchParams.set('state', state)
    const response = await fetch(callback)
    expect(response.status).toBe(200)
    await expect(promise).resolves.toBe(server.auth)
    expect(server.exchangeDesktopCode).toHaveBeenCalledTimes(1)

    await expect(fetch(callback)).rejects.toBeTruthy()
    expect(server.exchangeDesktopCode).toHaveBeenCalledTimes(1)
  })

  it('does not cancel the pending sign-in on a mismatched state', async () => {
    const server = fakeServer()
    const { promise, returnUri, state } = await startSignIn(server)
    const wrong = new URL(returnUri)
    wrong.searchParams.set('code', 'wrong-state-code')
    wrong.searchParams.set('state', 'not-the-state')
    expect((await fetch(wrong)).status).toBe(400)
    expect(server.exchangeDesktopCode).not.toHaveBeenCalled()

    const correct = new URL(returnUri)
    correct.searchParams.set('code', 'correct-code')
    correct.searchParams.set('state', state)
    expect((await fetch(correct)).status).toBe(200)
    await expect(promise).resolves.toBe(server.auth)
    expect(server.exchangeDesktopCode).toHaveBeenCalledTimes(1)
  })

  it('rejects a second concurrent sign-in attempt', async () => {
    const server = fakeServer()
    const { client, promise, returnUri, state } = await startSignIn(server)
    await expect(client.signIn()).rejects.toThrow(/already in progress/i)
    const callback = new URL(returnUri)
    callback.searchParams.set('code', 'cleanup-code')
    callback.searchParams.set('state', state)
    await fetch(callback)
    await expect(promise).resolves.toBe(server.auth)
  })
})

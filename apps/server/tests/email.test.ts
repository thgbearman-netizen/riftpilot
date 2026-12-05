import { afterEach, describe, expect, it, vi } from 'vitest'
import { EmailService } from '../src/lib/email.ts'
import type { AppConfig } from '../src/config.ts'

const config = {
  resendApiKey: 're_test_key',
  emailFrom: 'RiftPilot <receipts@example.com>',
} as AppConfig

afterEach(() => vi.unstubAllGlobals())

describe('account deletion receipt', () => {
  it('sends exactly one receipt to the verified account address after deletion', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'mail_123' }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const email = new EmailService(config)
    await expect(email.sendAccountDeleted('pilot@example.com', 'Pilot <Admin>')).resolves.toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const request = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(request[1].body)) as { to: string[]; subject: string; html: string }
    expect(request[0].endsWith('/emails')).toBe(true)
    expect(body.to).toEqual(['pilot@example.com'])
    expect(body.subject).toContain('deleted')
    expect(body.html).toContain('Pilot &lt;Admin&gt;')
    expect(body.html).not.toContain('Pilot <Admin>')
  })

  it('sends a one-time registration code with escaping', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'mail_reg' }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const email = new EmailService(config)
    const ok = await email.sendRegistrationInvite('new@example.com', { code: 'CODE<123>', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), inviterName: 'Alpha <Owner>' })
    expect(ok).toBe(true)
    const request = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(request[1].body)) as { to: string[]; html: string; text: string }
    expect(body.to).toEqual(['new@example.com'])
    expect(body.html).toContain('CODE&lt;123&gt;')
    expect(body.html).not.toContain('CODE<123>')
    expect(body.text.toLowerCase()).toContain('one-time')
  })

  it('sends a one-time channel invite with the expiry and usage limit', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'mail_invite' }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const email = new EmailService(config)
    const ok = await email.sendChannelInvite('invitee@example.com', {
      communityName: 'Arcade <Testers>',
      channelName: 'private-room',
      inviterName: 'Alpha',
      url: 'http://127.0.0.1/invite/token',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      maxUses: 1,
    })
    expect(ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const request = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(request[1].body)) as { to: string[]; html: string; text: string }
    expect(body.to).toEqual(['invitee@example.com'])
    expect(body.html).toContain('one-time')
    expect(body.html).toContain('Arcade &lt;Testers&gt;')
    expect(body.html).not.toContain('Arcade <Testers>')
  })

  it('does not attempt delivery when email is not configured', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const email = new EmailService({ ...config, resendApiKey: '' } as AppConfig)
    await expect(email.sendAccountDeleted('pilot@example.com', 'Pilot')).resolves.toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

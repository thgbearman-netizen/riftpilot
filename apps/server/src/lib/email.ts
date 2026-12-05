import type { AppConfig } from '../config.ts'
import type { DatabaseHandle } from '../db/client.ts'

interface EmailMessage {
  to: string
  kind: string
  subject: string
  html: string
  text: string
}

export class EmailService {
  private readonly endpoint = 'https' + '://' + 'api.resend.com/emails'

  constructor(
    private readonly config: AppConfig,
    private readonly database?: DatabaseHandle,
  ) {}

  get enabled(): boolean {
    return Boolean(this.config.resendApiKey)
  }

  async send(message: EmailMessage): Promise<{ ok: boolean; id?: string; error?: string }> {
    if (!this.enabled) return { ok: false, error: 'email_not_configured' }
    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.config.resendApiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: this.config.emailFrom,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      const payload = await response.json().catch(() => ({})) as { id?: string; message?: string }
      if (!response.ok) {
        await this.record(message.to, message.kind, 'failed', undefined, `resend_${response.status}`)
        return { ok: false, error: `resend_${response.status}` }
      }
      await this.record(message.to, message.kind, 'sent', payload.id)
      return { ok: true, id: payload.id }
    } catch {
      await this.record(message.to, message.kind, 'failed', undefined, 'email_delivery_failed')
      return { ok: false, error: 'email_delivery_failed' }
    }
  }

  private async record(to: string, kind: string, status: string, providerId?: string, error?: string): Promise<void> {
    try {
      await this.database?.pool.query('INSERT INTO email_deliveries (to_email, kind, status, provider_id, error) VALUES ($1, $2, $3, $4, $5)', [to, kind, status, providerId ?? null, error ?? null])
    } catch {
      // Delivery audit must never break signup or invites.
    }
  }


  async sendAccountDeleted(to: string, name: string): Promise<boolean> {
    const safeName = escapeHtml(name || 'Pilot')
    const result = await this.send({
      to,
      kind: 'account_deleted',
      subject: 'Your RiftPilot account was deleted',
      html: `<div style="background:#070b14;color:#f4f1f7;padding:32px;font-family:Inter,Arial,sans-serif"><p style="color:#ff8a8d;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase">Account receipt</p><h1 style="margin:8px 0 10px;font-size:24px">Your account was deleted.</h1><p style="color:#a7aec1;line-height:1.6">${safeName}, this confirms that your RiftPilot account deletion completed. Your sessions were revoked, social data was removed, and your public identity was anonymized.</p><p style="color:#a7aec1;line-height:1.6">You can create a new account later by signing in with Google.</p><p style="color:#7d869d;font-size:12px;margin-top:28px">This is a one-time confirmation. No further action is required.</p></div>`,
      text: `${name || 'Pilot'}, this confirms that your RiftPilot account deletion completed. Your sessions were revoked, social data was removed, and your public identity was anonymized.`,
    })
    return result.ok
  }

  async sendWelcome(to: string, name: string): Promise<void> {
    const safeName = escapeHtml(name)
    const appUrl = escapeHtml(this.config.publicAppUrl)
    await this.send({
      to,
      kind: 'welcome',
      subject: 'Welcome to RiftPilot',
      html: `<div style="background:#070b14;color:#f4f1f7;padding:32px;font-family:Inter,Arial,sans-serif"><h1 style="margin:0 0 12px;font-size:24px">Welcome, ${safeName}.</h1><p style="color:#a7aec1;line-height:1.6">Your RiftPilot account is ready. Bring your friends, open a conversation, and make the next session feel organized.</p><p style="margin-top:24px"><a href="${appUrl}" style="background:#ff5a5f;color:#fff;text-decoration:none;padding:12px 18px;border-radius:6px;font-weight:700">Open RiftPilot</a></p><p style="color:#7d869d;font-size:12px;margin-top:28px">You received this because this email was used to create a RiftPilot account.</p></div>`,
      text: `Welcome to RiftPilot, ${name}. Open the app: ${this.config.publicAppUrl}`,
    })
  }

  async sendActivationCode(to: string, input: { code: string; expiresAt: string }): Promise<boolean> {
    const code = escapeHtml(input.code)
    const expires = escapeHtml(new Date(input.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
    const result = await this.send({
      to,
      kind: 'registration_activation',
      subject: 'Your RiftPilot activation code',
      html: `<div style="background:#070b14;color:#f4f1f7;padding:32px;font-family:Inter,Arial,sans-serif"><p style="color:#ff8a8d;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase">RiftPilot registration</p><h1 style="margin:8px 0 10px;font-size:24px">Confirm your email.</h1><p style="color:#a7aec1;line-height:1.6">Enter this 6-digit code in the RiftPilot window. It expires at ${expires} and can be used once.</p><p style="margin:22px 0;padding:14px;border:1px solid rgba(255,138,141,.25);background:rgba(255,90,95,.08);font:700 28px/1.2 monospace;letter-spacing:.25em;color:#ffd8d6;text-align:center">${code}</p><p style="color:#7d869d;font-size:12px">If you did not request this, ignore the email.</p></div>`,
      text: `Your RiftPilot activation code is ${input.code}. It expires at ${input.expiresAt}.`,
    })
    return result.ok
  }

  async sendRegistrationInvite(to: string, input: { code: string; expiresAt: string; inviterName: string }): Promise<boolean> {
    const code = escapeHtml(input.code)
    const expires = escapeHtml(new Date(input.expiresAt).toLocaleString())
    const inviter = escapeHtml(input.inviterName)
    const result = await this.send({
      to,
      kind: 'registration_invite',
      subject: 'Your RiftPilot invitation code',
      html: `<div style="background:#070b14;color:#f4f1f7;padding:32px;font-family:Inter,Arial,sans-serif"><p style="color:#ff8a8d;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase">RiftPilot invitation</p><h1 style="margin:8px 0 10px;font-size:24px">${inviter} invited you in.</h1><p style="color:#a7aec1;line-height:1.6">Use this one-time code during your first Google sign-in. It expires ${expires} and stops working after the first successful registration.</p><p style="margin:22px 0;padding:14px;border:1px solid rgba(87,226,194,.25);background:rgba(87,226,194,.08);font:700 20px/1.2 monospace;letter-spacing:.12em;color:#dffcf4">${code}</p><p style="color:#7d869d;font-size:12px">If you did not expect this, ignore the email.</p></div>`,
      text: `RiftPilot invitation from ${input.inviterName}. One-time code: ${input.code}. Expires ${input.expiresAt}.`,
    })
    return result.ok
  }

  async sendChannelInvite(to: string, input: { communityName: string; channelName: string; inviterName: string; url: string; expiresAt: string; maxUses: number }): Promise<boolean> {
    const community = escapeHtml(input.communityName)
    const channel = escapeHtml(input.channelName)
    const inviter = escapeHtml(input.inviterName)
    const url = escapeHtml(input.url)
    const expires = escapeHtml(new Date(input.expiresAt).toLocaleString())
    const result = await this.send({
      to,
      kind: 'channel_invite',
      subject: `${inviter} invited you to #${input.channelName}`,
      html: `<div style="background:#070b14;color:#f4f1f7;padding:32px;font-family:Inter,Arial,sans-serif"><p style="color:#ff8a8d;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase">RiftPilot invite</p><h1 style="margin:8px 0 10px;font-size:24px">${inviter} invited you to ${community}</h1><p style="color:#a7aec1;line-height:1.6">Join the private channel <strong style="color:#fff">#${channel}</strong>. ${input.maxUses === 1 ? 'This one-time link' : `This link can be used up to ${input.maxUses} times`} expires ${expires}. It is invalid after its usage limit.</p><p style="margin-top:24px"><a href="${url}" style="background:#ff5a5f;color:#fff;text-decoration:none;padding:12px 18px;border-radius:6px;font-weight:700">Accept invite</a></p><p style="color:#7d869d;font-size:11px;margin-top:24px;word-break:break-all">${url}</p></div>`,
      text: `${inviter} invited you to #${channel} in ${community}. Accept: ${input.url} (expires ${expires})`,
    })
    return result.ok
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character))
}

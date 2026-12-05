import { createHmac, timingSafeEqual } from 'node:crypto'
import path from 'node:path'

export interface SignedAttachment {
  urlPath: string
  expiresAt: number
}

export function signAttachment(filename: string, publicUrl: string, secret: string, ttlSeconds = 60 * 60 * 24 * 30): SignedAttachment {
  const safe = path.basename(filename)
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds
  const signature = createHmac('sha256', secret).update(`${safe}:${expiresAt}`).digest('base64url')
  return {
    urlPath: `/v1/attachments/messages/${encodeURIComponent(safe)}?exp=${expiresAt}&sig=${signature}`,
    expiresAt,
  }
}

export function verifyAttachment(filename: string, exp: string, sig: string, secret: string): boolean {
  const safe = path.basename(filename)
  const expiresAt = Number(exp)
  if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) return false
  if (!sig || sig.length > 200) return false
  const expected = createHmac('sha256', secret).update(`${safe}:${expiresAt}`).digest('base64url')
  const actualBuffer = Buffer.from(sig)
  const expectedBuffer = Buffer.from(expected)
  if (actualBuffer.length !== expectedBuffer.length) return false
  return timingSafeEqual(actualBuffer, expectedBuffer)
}

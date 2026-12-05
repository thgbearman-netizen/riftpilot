import { createHash, randomBytes, randomUUID } from 'node:crypto'

const PALETTES = ['violet', 'teal', 'rose', 'gold', 'blue', 'orange', 'green', 'pink'] as const
export type AvatarPalette = (typeof PALETTES)[number]

export function createOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function hashIp(ip: string, pepper: string): string {
  return createHash('sha256').update(`${pepper}:${ip}`).digest('hex')
}

export function uuid(): string {
  return randomUUID()
}

export function normalizeHandle(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 20)
}

export function handleSeed(email: string | null, displayName: string): string {
  const local = email?.split('@')[0] ?? ''
  const fromEmail = normalizeHandle(local)
  const fromName = normalizeHandle(displayName)
  const base = fromName.length >= 3 ? fromName : fromEmail.length >= 3 ? fromEmail : 'pilot'
  return base.slice(0, 20)
}

export function handleCandidate(base: string, attempt: number): string {
  if (attempt === 0) return base
  const suffix = String(attempt + 1000).slice(-4)
  return `${base.slice(0, 19 - suffix.length)}_${suffix}`
}

export function paletteForId(id: string): AvatarPalette {
  let hash = 0
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0
  }
  return PALETTES[hash % PALETTES.length]!
}

export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

import fs from 'node:fs'
import path from 'node:path'
import { safeStorage } from 'electron'

const SAFE_USER = /^[a-zA-Z0-9-]{1,64}$/

/**
 * Encrypted per-user renderer cache. If the OS keychain is unavailable,
 * persistence is disabled rather than writing conversation data in plaintext.
 */
export class CacheStore {
  constructor(private readonly userDataPath: string) {}

  private file(userId: string): string | null {
    if (!SAFE_USER.test(userId)) return null
    return path.join(this.userDataPath, `cache-${userId}.bin`)
  }

  isAvailable(): boolean {
    return safeStorage.isEncryptionAvailable()
  }

  load(userId: string): string | null {
    const file = this.file(userId)
    if (!file || !safeStorage.isEncryptionAvailable() || !fs.existsSync(file)) return null
    try {
      return safeStorage.decryptString(fs.readFileSync(file))
    } catch {
      this.clear(userId)
      return null
    }
  }

  save(userId: string, payload: string): boolean {
    const file = this.file(userId)
    if (!file || !safeStorage.isEncryptionAvailable()) return false
    if (Buffer.byteLength(payload, 'utf8') > 4_000_000) return false
    try {
      const temporary = `${file}.tmp`
      fs.writeFileSync(temporary, safeStorage.encryptString(payload), { mode: 0o600 })
      fs.renameSync(temporary, file)
      return true
    } catch {
      return false
    }
  }

  clear(userId?: string): void {
    const files = userId
      ? this.file(userId) ? [this.file(userId)!] : []
      : fs.readdirSync(this.userDataPath).filter((name) => name.startsWith('cache-') && name.endsWith('.bin')).map((name) => path.join(this.userDataPath, name))
    for (const file of files) {
      try { if (fs.existsSync(file)) fs.unlinkSync(file) } catch { /* already gone */ }
    }
  }
}

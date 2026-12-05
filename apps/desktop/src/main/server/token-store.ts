import fs from 'node:fs'
import path from 'node:path'
import { safeStorage } from 'electron'

interface StoredAuth {
  refreshToken: string
  serverUrl: string
}

interface StoredCursor {
  lastEventId: number
}

export class TokenStore {
  private readonly authFile: string
  private readonly cursorFile: string

  constructor(userDataPath: string) {
    this.authFile = path.join(userDataPath, 'riftpilot-auth.bin')
    this.cursorFile = path.join(userDataPath, 'riftpilot-realtime.json')
  }

  get encryptionAvailable(): boolean {
    return safeStorage.isEncryptionAvailable()
  }

  loadRefreshToken(serverUrl: string): string | null {
    try {
      if (!fs.existsSync(this.authFile) || !safeStorage.isEncryptionAvailable()) return null
      const decrypted = safeStorage.decryptString(fs.readFileSync(this.authFile))
      const parsed = JSON.parse(decrypted) as StoredAuth
      if (!parsed.refreshToken || parsed.serverUrl !== serverUrl) return null
      return parsed.refreshToken
    } catch {
      this.clear()
      return null
    }
  }

  saveRefreshToken(refreshToken: string, serverUrl: string): void {
    if (!safeStorage.isEncryptionAvailable()) return
    const encrypted = safeStorage.encryptString(JSON.stringify({ refreshToken, serverUrl } satisfies StoredAuth))
    const temporary = `${this.authFile}.tmp`
    fs.writeFileSync(temporary, encrypted, { mode: 0o600 })
    fs.renameSync(temporary, this.authFile)
  }

  clear(): void {
    try {
      if (fs.existsSync(this.authFile)) fs.unlinkSync(this.authFile)
    } catch {
      // The token is already unusable if it cannot be removed.
    }
  }

  loadCursor(): number {
    try {
      if (!fs.existsSync(this.cursorFile)) return 0
      const parsed = JSON.parse(fs.readFileSync(this.cursorFile, 'utf8')) as StoredCursor
      return Number.isFinite(parsed.lastEventId) && parsed.lastEventId > 0 ? parsed.lastEventId : 0
    } catch {
      return 0
    }
  }

  saveCursor(lastEventId: number): void {
    try {
      fs.writeFileSync(this.cursorFile, JSON.stringify({ lastEventId } satisfies StoredCursor), { mode: 0o600 })
    } catch {
      // Replay is a resilience feature; failing to persist the cursor is non-fatal.
    }
  }
}

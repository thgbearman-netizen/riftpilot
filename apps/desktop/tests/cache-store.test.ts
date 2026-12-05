import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ available: true }))
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => mocks.available,
    encryptString: (value: string) => Buffer.from(`encrypted:${value}`),
    decryptString: (value: Buffer) => value.toString().replace(/^encrypted:/, ''),
  },
}))

import { CacheStore } from '../src/main/server/cache-store.ts'

const dirs: string[] = []
function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'riftpilot-cache-test-'))
  dirs.push(dir)
  return dir
}
afterEach(() => { mocks.available = true; for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true }) })

describe('encrypted cache store', () => {
  it('encrypts and loads per-user cache data', () => {
    const dir = tempDir()
    const store = new CacheStore(dir)
    expect(store.save('user-1', '{"hello":"world"}')).toBe(true)
    expect(store.load('user-1')).toBe('{"hello":"world"}')
    expect(fs.readFileSync(path.join(dir, 'cache-user-1.bin')).toString()).toContain('encrypted:')
    expect(store.load('user-2')).toBeNull()
  })

  it('disables persistence when OS encryption is unavailable', () => {
    mocks.available = false
    const dir = tempDir()
    const store = new CacheStore(dir)
    expect(store.isAvailable()).toBe(false)
    expect(store.save('user-1', '{"secret":"data"}')).toBe(false)
    expect(fs.readdirSync(dir)).toHaveLength(0)
  })
})

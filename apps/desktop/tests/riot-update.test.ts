import { describe, expect, it } from 'vitest'
import { parseRiotUpdateLog } from '../src/main/bridge/riot-update.ts'

describe('Riot update progress parser', () => {
  it('reads the latest League patch progress', () => {
    const line = 'patch-proxy: HandleProductPatchlineStatusUpdate: productId: league_of_legends, patchlineId: live, status: Updating, progress: 42.75'
    expect(parseRiotUpdateLog(line)).toEqual({ state: 'updating', product: 'League of Legends', progress: 42.75 })
  })

  it('treats an out-of-date product as an active update', () => {
    const line = 'patch-proxy: productId: league_of_legends, patchlineId: live, status: OutOfDate, progress: 8.6'
    expect(parseRiotUpdateLog(line).state).toBe('updating')
  })

  it('ignores unrelated products and malformed lines', () => {
    expect(parseRiotUpdateLog('productId: valorant, status: Updating, progress: 10').state).toBe('idle')
    expect(parseRiotUpdateLog('nothing here').progress).toBeNull()
  })
})

import { describe, expect, it, vi } from 'vitest'

async function loadSnowflake() {
  vi.resetModules()
  return import('../../server/src/lib/snowflake.ts')
}

describe('snowflake IDs', () => {
  it('issues 10,000 monotonic unique IDs', async () => {
    const { nextSnowflake } = await loadSnowflake()
    let previous = -1n
    const seen = new Set<string>()
    for (let index = 0; index < 10_000; index += 1) {
      const id = nextSnowflake(1_800_000_000_000 + index)
      expect(id > previous).toBe(true)
      previous = id
      seen.add(id.toString())
    }
    expect(seen.size).toBe(10_000)
  })

  it('rolls the sequence into the next millisecond', async () => {
    const { nextSnowflake } = await loadSnowflake()
    const first = nextSnowflake(1_800_000_100_000)
    for (let index = 0; index < 4096; index += 1) nextSnowflake(1_800_000_100_000)
    const rolled = nextSnowflake(1_800_000_100_001)
    expect(rolled > first).toBe(true)
  })
})

import type { ProcessSnapshot } from '@riftpilot/shared'
import { createPlatformAdapter, type PlatformAdapter } from '../platform/index.ts'
const RIOT_PATTERNS = [/riotclientservices/i, /riot\s*client/i]
const LEAGUE_PATTERNS = [/leagueclientux/i, /leagueclient/i, /league of legends/i]

export class ProcessDetector {
  constructor(private readonly platform: PlatformAdapter = createPlatformAdapter()) {}

  async detect(): Promise<ProcessSnapshot> {
    const records = await this.platform.listProcesses()
    const names = Array.from(new Set(records.map((record) => `${record.name} ${record.commandLine}`.trim()))).slice(0, 40)
    const unique = names.filter((name) => [...RIOT_PATTERNS, ...LEAGUE_PATTERNS].some((pattern) => pattern.test(name)))
    const lockfiles = this.platform.lockfileCandidates().filter((candidate) => this.platform.pathExists(candidate))
    const leagueLockfile = lockfiles.some((candidate) => /league of legends/i.test(candidate))
    const riotLockfile = lockfiles.some((candidate) => /riot client/i.test(candidate))
    return {
      riotClientDetected: riotLockfile || unique.some((name) => RIOT_PATTERNS.some((pattern) => pattern.test(name))),
      leagueClientDetected: leagueLockfile || unique.some((name) => LEAGUE_PATTERNS.some((pattern) => pattern.test(name))),
      checkedAt: new Date().toISOString(),
      platform: this.platform.id,
      processes: unique.slice(0, 20),
      installHints: this.platform.installHints(),
    }
  }
}

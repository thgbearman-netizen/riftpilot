import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import type { ProcessSnapshot } from '@riftpilot/shared'

const execFileAsync = promisify(execFile)
const RIOT_PATTERNS = [/riotclientservices/i, /riot\s*client/i]
const LEAGUE_PATTERNS = [/leagueclientux/i, /leagueclient/i, /league of legends/i]

async function processNames(): Promise<string[]> {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('tasklist', ['/FO', 'CSV', '/NH'], {
        timeout: 6000,
        windowsHide: true,
        maxBuffer: 1024 * 1024,
      })
      return stdout
        .split(/\r?\n/)
        .map((line) => line.match(/^"([^"]+)"/)?.[1] ?? '')
        .filter(Boolean)
    }
    const { stdout } = await execFileAsync('ps', ['-axo', 'comm='], { timeout: 6000, maxBuffer: 1024 * 1024 })
    return stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

function installHints(): string[] {
  if (process.platform === 'win32') {
    const candidates = [
      { label: 'Riot Client', path: path.join('C:\\Riot Games', 'Riot Client', 'RiotClientServices.exe') },
      { label: 'League Client', path: path.join('C:\\Riot Games', 'League of Legends', 'LeagueClient.exe') },
    ]
    return candidates.filter((candidate) => fs.existsSync(candidate.path)).map((candidate) => candidate.label)
  }
  if (process.platform === 'darwin') {
    const candidates = [
      { label: 'League of Legends', path: '/Applications/League of Legends.app' },
      { label: 'Riot Client', path: '/Applications/Riot Client.app' },
    ]
    return candidates.filter((candidate) => fs.existsSync(candidate.path)).map((candidate) => candidate.label)
  }
  return []
}

export class ProcessDetector {
  async detect(): Promise<ProcessSnapshot> {
    const names = await processNames()
    const unique = Array.from(new Set(names.filter((name) => [...RIOT_PATTERNS, ...LEAGUE_PATTERNS].some((pattern) => pattern.test(name))))).slice(0, 20)
    return {
      riotClientDetected: unique.some((name) => RIOT_PATTERNS.some((pattern) => pattern.test(name))),
      leagueClientDetected: unique.some((name) => LEAGUE_PATTERNS.some((pattern) => pattern.test(name))),
      checkedAt: new Date().toISOString(),
      platform: process.platform,
      processes: unique,
      installHints: installHints(),
    }
  }
}

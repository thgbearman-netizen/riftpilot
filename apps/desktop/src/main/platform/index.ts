import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { parsePowerShellOutput, parsePsOutput, type ProcessRecord } from './parsers.ts'

const execFileAsync = promisify(execFile)

export interface PlatformAdapter {
  readonly id: NodeJS.Platform
  listProcesses(): Promise<ProcessRecord[]>
  installHints(): string[]
  lockfileCandidates(): string[]
  pathExists(candidate: string): boolean
}

interface CommandResult {
  stdout: string
}

export interface PlatformDependencies {
  exec?: (file: string, args: string[], options: { timeout: number; windowsHide: boolean; maxBuffer: number }) => Promise<CommandResult>
  platform?: NodeJS.Platform
  exists?: (candidate: string) => boolean
  env?: NodeJS.ProcessEnv
  home?: string
}

function psCommand(): { file: string; args: string[] } {
  return { file: '/bin/ps', args: ['-axo', 'pid=,comm=,args='] }
}

function powershellCommand(): { file: string; args: string[] } {
  return {
    file: 'powershell.exe',
    args: ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress'],
  }
}

function defaultLockfiles(platform: NodeJS.Platform, home: string, env: NodeJS.ProcessEnv): string[] {
  const manual = env.LCU_LOCKFILE_PATH?.trim()
  const values = manual ? [manual] : []
  if (platform === 'win32') {
    values.push(
      path.join('C:\\Riot Games', 'League of Legends', 'lockfile'),
      path.join('C:\\ProgramData', 'Riot Games', 'Metadata', 'League of Legends', 'lockfile'),
      path.join('C:\\ProgramData', 'Riot Games', 'Metadata', 'Riot Client', 'lockfile'),
      path.join(env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local'), 'Riot Games', 'League of Legends', 'lockfile'),
    )
  } else if (platform === 'darwin') {
    values.push(
      '/Applications/League of Legends.app/Contents/LoL/lockfile',
      '/Users/Shared/Riot Games/Metadata/League of Legends/lockfile',
      '/Users/Shared/Riot Games/Metadata/league_of_legends.live/league_of_legends.live.lockfile',
      '/Users/Shared/Riot Games/Metadata/league_of_legends.live.game_patch/league_of_legends.live.game_patch.lockfile',
      '/Users/Shared/Riot Games/Metadata/Riot Client/lockfile',
      path.join(home, 'Library', 'Application Support', 'Riot Games', 'League of Legends', 'lockfile'),
    )
  } else {
    values.push(
      path.join(home, 'Games', 'league-of-legends', 'lockfile'),
      '/opt/league-of-legends/lockfile',
    )
  }
  return Array.from(new Set(values)).filter((value) => value.length > 0)
}

function defaultInstallHints(platform: NodeJS.Platform, exists: (candidate: string) => boolean): string[] {
  if (platform === 'win32') {
    return [
      { label: 'Riot Client', path: path.join('C:\\Riot Games', 'Riot Client', 'RiotClientServices.exe') },
      { label: 'League Client', path: path.join('C:\\Riot Games', 'League of Legends', 'LeagueClient.exe') },
    ].filter((candidate) => exists(candidate.path)).map((candidate) => candidate.label)
  }
  if (platform === 'darwin') {
    return [
      { label: 'League of Legends', path: '/Applications/League of Legends.app' },
      { label: 'League of Legends', path: '/Users/Shared/Riot Games/Metadata/League of Legends' },
      { label: 'Riot Client', path: '/Applications/Riot Client.app' },
      { label: 'Riot Client', path: '/Users/Shared/Riot Games/Riot Client.app' },
    ].filter((candidate) => exists(candidate.path)).map((candidate) => candidate.label)
  }
  return []
}

export function createPlatformAdapter(dependencies: PlatformDependencies = {}): PlatformAdapter {
  const platform = dependencies.platform ?? process.platform
  const execute = dependencies.exec ?? ((file, args, options) => execFileAsync(file, args, options))
  const exists = dependencies.exists ?? ((candidate: string) => fs.existsSync(candidate))
  const env = dependencies.env ?? process.env
  const home = dependencies.home ?? os.homedir()

  if (platform === 'win32') {
    const command = powershellCommand()
    return {
      id: platform,
      async listProcesses() {
        try {
          const { stdout } = await execute(command.file, command.args, { timeout: 8000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 })
          return parsePowerShellOutput(stdout)
        } catch (error) {
          console.error('[platform] process discovery failed:', error instanceof Error ? error.message : String(error))
          return []
        }
      },
      installHints: () => defaultInstallHints(platform, exists),
      lockfileCandidates: () => defaultLockfiles(platform, home, env),
      pathExists: (candidate) => exists(candidate),
    }
  }

  const command = psCommand()
  return {
    id: platform,
    async listProcesses() {
      try {
        const { stdout } = await execute(command.file, command.args, { timeout: 6000, windowsHide: true, maxBuffer: 1024 * 1024 })
        return parsePsOutput(stdout)
      } catch (error) {
        console.error('[platform] process discovery failed:', error instanceof Error ? error.message : String(error))
        return []
      }
    },
    installHints: () => defaultInstallHints(platform, exists),
    lockfileCandidates: () => defaultLockfiles(platform, home, env),
    pathExists: (candidate) => exists(candidate),
  }
}

export { parseCommandLineArguments, argumentValue, parsePsOutput, parsePowerShellOutput, type ProcessRecord } from './parsers.ts'
export type { PlatformAdapter as Platform }

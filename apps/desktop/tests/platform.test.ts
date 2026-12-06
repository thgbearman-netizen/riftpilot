import { describe, expect, it } from 'vitest'
import { argumentValue, createPlatformAdapter, parseCommandLineArguments, parsePowerShellOutput, parsePsOutput } from '../src/main/platform/index.ts'
import { ProcessDetector } from '../src/main/bridge/process-detector.ts'

describe('platform process parsing', () => {
  it('parses ps output with spaces and unicode paths', () => {
    const rows = parsePsOutput('  101 /Applications/League of Legends.app/Contents/LoL/LeagueClientUx  --app-port=54321 --remoting-auth-token=secret\n  202 /usr/bin/riotclient  --foo="bar baz"\n')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ pid: 101, name: '/Applications/League' })
    expect(rows[0]!.commandLine).toContain('--app-port=54321')
    expect(rows[1]!.commandLine).toContain('bar baz')
  })

  it('parses PowerShell JSON with a single and multiple process', () => {
    const one = parsePowerShellOutput('{"ProcessId":7,"Name":"LeagueClientUx.exe","CommandLine":"--app-port=123"}')
    expect(one[0]).toMatchObject({ pid: 7, name: 'LeagueClientUx.exe' })
    const many = parsePowerShellOutput('[{"ProcessId":1,"Name":"a.exe","CommandLine":null},{"ProcessId":2,"Name":"b.exe","CommandLine":"x"}]')
    expect(many.map((row) => row.name)).toEqual(['a.exe', 'b.exe'])
    expect(parsePowerShellOutput('not json')).toEqual([])
  })

  it('parses quoted arguments and key-value flags', () => {
    const args = parseCommandLineArguments('--app-port=123 --install-directory="C:\\Riot Games\\League of Legends" --name=\'with spaces\'')
    expect(args).toEqual(['--app-port=123', '--install-directory=C:\\Riot Games\\League of Legends', '--name=with spaces'])
    expect(argumentValue(args, 'app-port')).toBe('123')
    expect(argumentValue(args, 'name')).toBe('with spaces')
  })

  it('selects the Windows PowerShell adapter without wmic', async () => {
    const calls: Array<{ file: string; args: string[] }> = []
    const adapter = createPlatformAdapter({
      platform: 'win32',
      env: {},
      exists: () => false,
      async exec(file, args) {
        calls.push({ file, args })
        return { stdout: '{"ProcessId":3,"Name":"LeagueClientUx.exe","CommandLine":"--app-port=1"}' }
      },
    })
    expect((await adapter.listProcesses())[0]!.name).toBe('LeagueClientUx.exe')
    expect(calls[0]!.file).toBe('powershell.exe')
    expect(calls[0]!.args.join(' ')).toContain('Get-CimInstance Win32_Process')
    expect(calls[0]!.args.join(' ')).not.toContain('wmic')
  })

  it('detects Riot and League from live lockfile candidates when ps is unavailable', async () => {
    const adapter = createPlatformAdapter({
      platform: 'darwin',
      env: {},
      exists: (candidate) => candidate.endsWith('/Users/Shared/Riot Games/Metadata/Riot Client/lockfile') || candidate.endsWith('/Users/Shared/Riot Games/Metadata/League of Legends/lockfile'),
      async exec() { return { stdout: '' } },
    })
    const snapshot = await new ProcessDetector(adapter).detect()
    expect(snapshot.riotClientDetected).toBe(true)
    expect(snapshot.leagueClientDetected).toBe(true)
  })

  it('honors manual lockfile overrides and detects Riot processes', async () => {
    const adapter = createPlatformAdapter({ platform: 'darwin', env: { LCU_LOCKFILE_PATH: '/tmp/custom/lockfile' }, exists: () => false })
    expect(adapter.lockfileCandidates()).toContain('/tmp/custom/lockfile')
    const detector = new ProcessDetector(adapter)
    const snapshot = await detector.detect()
    expect(snapshot.platform).toBe('darwin')
  })
})

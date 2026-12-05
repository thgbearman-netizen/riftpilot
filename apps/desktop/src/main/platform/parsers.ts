export interface ProcessRecord {
  pid: number | null
  name: string
  commandLine: string
}

export function parsePsOutput(stdout: string): ProcessRecord[] {
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line): ProcessRecord | null => {
      const match = line.match(/^(\d+)\s+(\S+)(?:\s+(.*))?$/)
      if (!match) return null
      return { pid: Number(match[1]), name: match[2] ?? '', commandLine: match[3] ?? '' }
    })
    .filter((record): record is ProcessRecord => Boolean(record))
}

export function parsePowerShellOutput(stdout: string): ProcessRecord[] {
  const trimmed = stdout.trim()
  if (!trimmed) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return []
  }
  const rows = Array.isArray(parsed) ? parsed : [parsed]
  return rows
    .map((row): ProcessRecord | null => {
      if (!row || typeof row !== 'object') return null
      const value = row as { ProcessId?: unknown; Name?: unknown; CommandLine?: unknown }
      const name = typeof value.Name === 'string' ? value.Name : ''
      if (!name) return null
      return {
        pid: typeof value.ProcessId === 'number' ? value.ProcessId : null,
        name,
        commandLine: typeof value.CommandLine === 'string' ? value.CommandLine : '',
      }
    })
    .filter((record): record is ProcessRecord => Boolean(record))
}

export function parseCommandLineArguments(commandLine: string): string[] {
  const args: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  for (let index = 0; index < commandLine.length; index += 1) {
    const char = commandLine[index]!
    if (quote) {
      if (char === quote) quote = null
      else current += char
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (/\s/.test(char)) {
      if (current) {
        args.push(current)
        current = ''
      }
      continue
    }
    current += char
  }
  if (current) args.push(current)
  return args
}

export function argumentValue(args: string[], name: string): string | null {
  const prefix = `--${name}=`
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!
    if (arg.startsWith(prefix)) return arg.slice(prefix.length)
    if (arg === `--${name}`) return args[index + 1] ?? null
  }
  return null
}

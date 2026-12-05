import fs from 'node:fs'
import path from 'node:path'

let logFile: string | null = null

export function initLogger(userDataPath: string): void {
  const dir = path.join(userDataPath, 'logs')
  fs.mkdirSync(dir, { recursive: true })
  logFile = path.join(dir, 'main.log')
}

function scrub(message: string): string {
  return message
    .replace(/X-Riot-Token:\s*\S+/gi, 'X-Riot-Token: [REDACTED]')
    .replace(/(password|token|cookie|secret|api[_-]?key)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .replace(/riot:[\w-]+/gi, 'riot:[REDACTED]')
}

export function log(level: 'info' | 'warn' | 'error', message: string): void {
  const line = `${new Date().toISOString()} ${level.toUpperCase()} ${scrub(message)}\n`
  if (level === 'error') console.error(line.trimEnd())
  else if (level === 'warn') console.warn(line.trimEnd())
  else console.log(line.trimEnd())
  if (!logFile) return
  try {
    fs.appendFileSync(logFile, line)
  } catch {
    // Logging must never crash the application.
  }
}

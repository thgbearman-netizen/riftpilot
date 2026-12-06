import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface RiotUpdateState {
  state: 'idle' | 'updating' | 'ready'
  product: string | null
  progress: number | null
  checkedAt: string
}

export function parseRiotUpdateLog(text: string): Omit<RiotUpdateState, 'checkedAt'> {
  const matches = [...text.matchAll(/productId:\s*league_of_legends.*?status:\s*([A-Za-z]+),\s*progress:\s*([\d.]+)/g)]
  const last = matches.at(-1)
  if (!last) return { state: 'idle', product: 'League of Legends', progress: null }
  const status = last[1]?.toLowerCase() ?? ''
  const progress = Number(last[2])
  const lineStart = text.lastIndexOf('\n', last.index) + 1
  const lineEnd = text.indexOf('\n', last.index)
  const progressLine = text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd)
  const progressAt = Number(progressLine.match(/^(\d+)\./)?.[1] ?? 0)
  const lastAt = Number([...text.matchAll(/^(\d+)\./gm)].at(-1)?.[1] ?? progressAt)
  const stale = progressAt > 0 && lastAt - progressAt > 120
  const updating = !stale && ['updating', 'outofdate', 'patching', 'downloading'].includes(status)
  return {
    state: updating || (!stale && progress > 0) ? 'updating' : status === 'uptodate' || progress >= 100 ? 'ready' : 'idle',
    product: 'League of Legends',
    progress: Number.isFinite(progress) ? Math.max(0, Math.min(100, progress)) : null,
  }
}

export class RiotUpdateMonitor {
  constructor(private readonly logDirectory = path.join(os.homedir(), 'Library', 'Logs', 'Riot Games', 'Riot Client', 'Riot Client Logs')) {}

  read(): RiotUpdateState {
    const checkedAt = new Date().toISOString()
    try {
      const files = fs.readdirSync(this.logDirectory)
        .filter((file) => file.endsWith('.log'))
        .map((file) => ({ file, full: path.join(this.logDirectory, file), mtime: fs.statSync(path.join(this.logDirectory, file)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime)
      const latest = files[0]
      if (!latest) return { state: 'idle', product: 'League of Legends', progress: null, checkedAt }
      if (Date.now() - latest.mtime > 120_000) return { state: 'idle', product: 'League of Legends', progress: null, checkedAt }
      const size = fs.statSync(latest.full).size
      const start = Math.max(0, size - 256 * 1024)
      const handle = fs.openSync(latest.full, 'r')
      const buffer = Buffer.alloc(size - start)
      fs.readSync(handle, buffer, 0, buffer.length, start)
      fs.closeSync(handle)
      return { ...parseRiotUpdateLog(buffer.toString('utf8')), checkedAt }
    } catch {
      return { state: 'idle', product: 'League of Legends', progress: null, checkedAt }
    }
  }
}

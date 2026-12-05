import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Pool } from 'pg'
import { loadConfig } from '../config.ts'

const MIGRATION_TABLE = `
CREATE TABLE IF NOT EXISTS _migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
`

function candidateDirectories(): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url))
  return [
    process.env.MIGRATIONS_DIR ?? '',
    path.resolve(process.cwd(), 'drizzle'),
    path.resolve(process.cwd(), 'apps/server/drizzle'),
    path.resolve(here, '../../drizzle'),
    path.resolve(here, './drizzle'),
  ].filter(Boolean)
}

async function resolveMigrationDir(): Promise<string> {
  for (const candidate of candidateDirectories()) {
    try {
      const stat = await fs.stat(candidate)
      if (stat.isDirectory()) {
        const files = await fs.readdir(candidate)
        if (files.some((file) => file.endsWith('.sql'))) return candidate
      }
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error(`No SQL migrations found. Looked in: ${candidateDirectories().join(', ')}`)
}

export async function migrateDatabase(connectionString: string): Promise<string[]> {
  const pool = new Pool({ connectionString, max: 2 })
  const client = await pool.connect()
  try {
    await client.query(MIGRATION_TABLE)
    await client.query('SELECT pg_advisory_lock(7823462)')
    const directory = await resolveMigrationDir()
    const files = (await fs.readdir(directory)).filter((file) => file.endsWith('.sql')).sort()
    const appliedRows = await client.query<{ name: string }>('SELECT name FROM _migrations ORDER BY name')
    const applied = new Set(appliedRows.rows.map((row) => row.name))
    const newlyApplied: string[] = []
    for (const file of files) {
      if (applied.has(file)) continue
      const sql = await fs.readFile(path.join(directory, file), 'utf8')
      await client.query('BEGIN')
      await client.query("SELECT pg_advisory_xact_lock(7823461)")
      try {
        await client.query(sql)
        await client.query('INSERT INTO _migrations (name) VALUES ($1)', [file])
        await client.query('COMMIT')
        newlyApplied.push(file)
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      }
    }
    return newlyApplied
  } finally {
    await client.query('SELECT pg_advisory_unlock(7823462)').catch(() => undefined)
    client.release()
    await pool.end()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const config = loadConfig()
  migrateDatabase(config.databaseUrl)
    .then((applied) => {
      console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Database is up to date.')
    })
    .catch((error) => {
      console.error('Migration failed:', error)
      process.exitCode = 1
    })
}

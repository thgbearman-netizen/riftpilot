import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema.ts'

export type Database = NodePgDatabase<typeof schema>

export interface DatabaseHandle {
  pool: Pool
  db: Database
  close: () => Promise<void>
}

export function createDatabase(connectionString: string, options: { max?: number; ssl?: boolean } = {}): DatabaseHandle {
  const pool = new Pool({
    connectionString,
    max: options.max ?? 10,
    ...(options.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
  })
  const db = drizzle(pool, { schema })
  return {
    pool,
    db,
    close: async () => {
      await pool.end()
    },
  }
}

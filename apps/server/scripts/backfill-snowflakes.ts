import { createDatabase } from '../src/db/client.ts'
import { loadConfig } from '../src/config.ts'
import { nextSnowflake } from '../src/lib/snowflake.ts'

const config = loadConfig()
const database = createDatabase(config.databaseUrl, { max: 2 })
try {
  const rows = await database.pool.query<{ id: string; created_at: Date }>(
    'SELECT id, created_at FROM messages WHERE snowflake IS NULL ORDER BY created_at ASC, id ASC',
  )
  let updated = 0
  for (const row of rows.rows) {
    const snowflake = nextSnowflake(row.created_at.getTime())
    await database.pool.query('UPDATE messages SET snowflake = $1 WHERE id = $2 AND snowflake IS NULL', [snowflake, row.id])
    updated += 1
  }
  console.log(`Backfilled ${updated} message snowflakes.`)
  const channels = await database.pool.query<{ id: string; created_at: Date }>('SELECT id, created_at FROM channels WHERE snowflake IS NULL ORDER BY created_at ASC, id ASC')
  let channelCount = 0
  for (const row of channels.rows) {
    await database.pool.query('UPDATE channels SET snowflake = $1 WHERE id = $2 AND snowflake IS NULL', [nextSnowflake(row.created_at.getTime()), row.id])
    channelCount += 1
  }
  console.log(`Backfilled ${channelCount} channel snowflakes.`)
} finally {
  await database.close()
}

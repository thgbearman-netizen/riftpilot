import { loadConfig } from './config.ts'
import { buildServer } from './app.ts'
import { migrateDatabase } from './db/migrate.ts'

async function main(): Promise<void> {
  const config = loadConfig()
  const applied = await migrateDatabase(config.databaseUrl)
  const { app, context } = await buildServer({ config, ownResources: true })
  if (applied.length) app.log.info({ migrations: applied }, 'database migrations applied')

  const close = async (signal: string) => {
    app.log.info({ signal }, 'shutting down')
    try {
      await app.close()
      process.exit(0)
    } catch (error) {
      app.log.error({ err: error }, 'shutdown failed')
      process.exit(1)
    }
  }
  process.once('SIGINT', () => void close('SIGINT'))
  process.once('SIGTERM', () => void close('SIGTERM'))

  await app.listen({ port: config.port, host: config.host })
  app.log.info(
    {
      port: config.port,
      host: config.host,
      google: context.config.googleEnabled,
      riot: context.riot.enabled,
      environment: config.nodeEnv,
    },
    'RiftPilot API listening',
  )
}

main().catch((error) => {
  console.error('RiftPilot API failed to start:', error)
  process.exit(1)
})

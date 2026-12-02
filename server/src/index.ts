import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { connect, migrate } from './db/connect.ts'
import { scheduleReminders } from './lib/reminders.ts'

const config = loadConfig()
const db = await connect(config)
const status = await migrate(db)
console.log(`Өгөгдлийн сан: ${config.usePostgres ? `PostgreSQL (${process.env.PGDATABASE ?? 'DATABASE_URL'})` : `PGlite (${config.pgliteDir})`}, schema ${status === 'applied' ? 'үүслээ' : 'шинэчлэгдсэн'}.`)

const reminders = scheduleReminders(db)
const server = createApp({ db, config }).listen(config.port, () => {
  console.log(`ДТЯУС API: http://localhost:${config.port}/api/health`)
})

const shutdown = async () => {
  clearInterval(reminders)
  server.close()
  await db.close()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { connect, migrate } from './db/connect.ts'
import { scheduleReminders } from './lib/reminders.ts'
import { createMailer, scheduleOutbox } from './lib/mailer.ts'

const config = loadConfig()
const db = await connect(config)
const status = await migrate(db)
console.log(`Өгөгдлийн сан: ${config.usePostgres ? `PostgreSQL (${process.env.PGDATABASE ?? 'DATABASE_URL'})` : `PGlite (${config.pgliteDir})`}, schema ${status === 'applied' ? 'үүслээ' : 'шинэчлэгдсэн'}.`)

const reminders = scheduleReminders(db)
const mailer = createMailer(config)
const outbox = scheduleOutbox(db, config, mailer)
console.log(`Нэвтрэлт: ${config.microsoft ? 'Microsoft 365 + нууц үг' : 'нууц үг'}; имэйл: ${outbox ? config.mail.provider : 'илгээхгүй'}; файл: ${config.storage.provider}.`)
const server = createApp({ db, config, mailer }).listen(config.port, () => {
  console.log(`ДТЯУС API: http://localhost:${config.port}/api/health`)
})

const shutdown = async () => {
  clearInterval(reminders)
  if (outbox) clearInterval(outbox)
  server.close()
  await db.close()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

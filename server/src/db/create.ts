// PostgreSQL дээр PGDATABASE (жишээ: dtpms) өгөгдлийн санг байхгүй бол үүсгэж, schema-г хэрэгжүүлнэ.
// Ажиллуулах: npm run api:db:create  (.env-д PGHOST, PGUSER, PGPASSWORD, PGDATABASE)
import pg from 'pg'
import { loadConfig } from '../config.ts'
import { connect, migrate } from './connect.ts'

const name = process.env.PGDATABASE ?? 'dtpms'
if (!/^[a-z_][a-z0-9_]*$/.test(name)) {
  console.error(`PGDATABASE нэр буруу: ${name}`)
  process.exit(1)
}
if (!process.env.PGPASSWORD) {
  console.error('.env файлд PGPASSWORD (postgres хэрэглэгчийн нууц үг)-ийг бичнэ үү.')
  process.exit(1)
}

const admin = new pg.Client({ database: 'postgres' })
try {
  await admin.connect()
} catch (err) {
  console.error(`PostgreSQL-д холбогдож чадсангүй: ${(err as Error).message}`)
  process.exit(1)
}
const exists = await admin.query('select 1 from pg_database where datname = $1', [name])
if (exists.rowCount === 0) {
  await admin.query(`create database ${name} encoding 'UTF8' template template0`)
  console.log(`Өгөгдлийн сан "${name}" үүслээ.`)
} else {
  console.log(`Өгөгдлийн сан "${name}" аль хэдийн байна.`)
}
await admin.end()

const config = loadConfig()
const db = await connect(config)
const status = await migrate(db)
console.log(status === 'applied' ? 'Schema хэрэгжлээ (18 хүснэгт).' : 'Schema аль хэдийн хэрэгжсэн байна.')
await db.close()

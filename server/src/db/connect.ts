import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Config } from '../config.ts'
import { ANONYMOUS, createPgDatabase, createPgliteDatabase, type Database } from './index.ts'

export const SCHEMA_PATH = fileURLToPath(new URL('../../../db/schema.sql', import.meta.url))

/** DATABASE_URL байвал PostgreSQL, үгүй бол локал PGlite (суулгалтгүй хөгжүүлэлтэд). */
export async function connect(config: Config): Promise<Database> {
  if (config.databaseUrl) return createPgDatabase(config.databaseUrl)
  return createPgliteDatabase(config.pgliteDir)
}

/** db/schema.sql-ийг нэг удаа хэрэгжүүлнэ (schema_migrations-д тэмдэглэнэ). */
export async function migrate(db: Database): Promise<'applied' | 'up-to-date'> {
  await db.exec(`create table if not exists schema_migrations (version int primary key, applied_at timestamptz not null default now())`)
  const done = await db.tx(ANONYMOUS, (q) => q.query<{ n: number }>(`select count(*)::int as n from schema_migrations where version = 1`))
  if (done.rows[0].n > 0) return 'up-to-date'
  await db.exec(`begin;\n${readFileSync(SCHEMA_PATH, 'utf8')}\ninsert into schema_migrations (version) values (1);\ncommit;`)
  return 'applied'
}

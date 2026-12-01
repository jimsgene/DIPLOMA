import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Config } from '../config.ts'
import { ANONYMOUS, createPgDatabase, createPgliteDatabase, type Database } from './index.ts'

export const SCHEMA_PATH = fileURLToPath(new URL('../../../db/schema.sql', import.meta.url))
export const MIGRATIONS_DIR = fileURLToPath(new URL('../../../db/migrations/', import.meta.url))

/** DATABASE_URL эсвэл PG* хувьсагч байвал PostgreSQL, үгүй бол локал PGlite (суулгалтгүй хөгжүүлэлтэд). */
export async function connect(config: Config): Promise<Database> {
  if (config.usePostgres) return createPgDatabase(config.databaseUrl ?? undefined)
  return createPgliteDatabase(config.pgliteDir)
}

/** Version 1 = db/schema.sql, дараагийнх нь db/migrations/NNN_*.sql (дугаарын дарааллаар). */
export function listMigrations(): { version: number; sql: () => string }[] {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort()
  return [
    { version: 1, sql: () => readFileSync(SCHEMA_PATH, 'utf8') },
    ...files.map((f) => ({ version: Number(f.slice(0, 3)), sql: () => readFileSync(MIGRATIONS_DIR + f, 'utf8') })),
  ]
}

/** Хэрэгжээгүй migration-уудыг нэг бүрчлэн транзакцаар хэрэгжүүлнэ (schema_migrations-д тэмдэглэнэ). */
export async function migrate(db: Database): Promise<'applied' | 'up-to-date'> {
  await db.exec(`create table if not exists schema_migrations (version int primary key, applied_at timestamptz not null default now())`)
  const done = await db.tx(ANONYMOUS, (q) => q.query<{ version: number }>(`select version from schema_migrations`))
  const applied = new Set(done.rows.map((r) => r.version))
  let changed = false
  for (const m of listMigrations()) {
    if (applied.has(m.version)) continue
    await db.exec(`begin;\n${m.sql()}\ninsert into schema_migrations (version) values (${m.version});\ncommit;`)
    changed = true
  }
  return changed ? 'applied' : 'up-to-date'
}

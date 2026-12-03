// FR-USR-02, NFR-07: 15 минутын дотор 5 удаа буруу оролдвол 15 минут түгжинэ.
// Үндсэн хувилбар өгөгдлийн санд (login_attempts) хадгална — сервер дахин эхэлсэн ч, олон instance-д ч хүчинтэй.
// Санах ойн хувилбар зөвхөн тестэд.
import { ANONYMOUS, type Database } from '../db/index.ts'

export interface LoginLimiter {
  isLocked(key: string): Promise<number> // үлдсэн секунд, 0 = түгжээгүй
  fail(key: string): Promise<void>
  reset(key: string): Promise<void>
}

const MAX_ATTEMPTS = 5
const WINDOW_MS = 15 * 60 * 1000

export function createDbLoginLimiter(db: Database, maxAttempts = MAX_ATTEMPTS, windowMs = WINDOW_MS): LoginLimiter {
  const interval = `${Math.round(windowMs / 1000)} seconds`
  return {
    async isLocked(key) {
      const { rows } = await db.tx(ANONYMOUS, (q) =>
        q.query<{ left: number }>(
          `select ceil(extract(epoch from locked_until - now()))::int as left from login_attempts where email = $1 and locked_until > now()`,
          [key],
        ),
      )
      return rows[0]?.left ?? 0
    },
    async fail(key) {
      // Цонх (15 мин) өнгөрсөн эсвэл түгжээ дууссан бол тоолуурыг шинээр эхлүүлнэ
      await db.tx(ANONYMOUS, (q) =>
        q.query(
          `insert into login_attempts as a (email, failures, first_failed_at, locked_until)
           values ($1, 1, now(), case when 1 >= $2::int then now() + $3::interval end)
           on conflict (email) do update set
             failures = case when a.first_failed_at < now() - $3::interval or (a.locked_until is not null and a.locked_until <= now())
                             then 1 else a.failures + 1 end,
             first_failed_at = case when a.first_failed_at < now() - $3::interval or (a.locked_until is not null and a.locked_until <= now())
                                    then now() else a.first_failed_at end,
             locked_until = case when a.first_failed_at >= now() - $3::interval and (a.locked_until is null or a.locked_until > now())
                                      and a.failures + 1 >= $2::int
                                 then now() + $3::interval else null end`,
          [key, maxAttempts, interval],
        ),
      )
    },
    async reset(key) {
      await db.tx(ANONYMOUS, (q) => q.query(`delete from login_attempts where email = $1`, [key]))
    },
  }
}

export function createLoginLimiter(maxAttempts = MAX_ATTEMPTS, lockMs = WINDOW_MS, now = () => Date.now()): LoginLimiter {
  const state = new Map<string, { count: number; first: number; until: number }>()
  return {
    async isLocked(key) {
      const s = state.get(key)
      if (!s || s.until <= now()) return 0
      return Math.ceil((s.until - now()) / 1000)
    },
    async fail(key) {
      let s = state.get(key)
      if (!s || (s.until && s.until <= now()) || s.first < now() - lockMs) s = { count: 0, first: now(), until: 0 }
      s.count += 1
      if (s.count >= maxAttempts) s.until = now() + lockMs
      state.set(key, s)
    },
    async reset(key) {
      state.delete(key)
    },
  }
}

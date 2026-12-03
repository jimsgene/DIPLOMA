// UC1 — нэвтрэх, өөрийн мэдээлэл, нууц үг солих (FR-01)
import { Router } from 'express'
import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { Config } from '../config.ts'
import { ANONYMOUS, type Database, type Role } from '../db/index.ts'
import { HttpError } from '../lib/errors.ts'
import { enqueueEmail } from '../lib/access.ts'
import type { LoginLimiter } from '../auth/loginLimiter.ts'
import { asUser, requireAuth } from '../auth/middleware.ts'
import { checkPassword, DUMMY_HASH, hashPassword, signToken } from '../auth/tokens.ts'
import { changePasswordSchema, email as emailSchema, loginSchema, password as passwordSchema, updateMeSchema, USER_COLUMNS } from './schemas.ts'

// Төгсөлтийн нарийн бичгээр томилогдсон багшийн ажиллах эрх
export const ME_COLUMNS = `${USER_COLUMNS},
  (select case when users.role = 'advisor' then 'secretary' else users.role::text end
     from academic_years y where y.is_active and y.secretary_id = users.id) as acting_role`

export function authRouter(db: Database, config: Config, limiter: LoginLimiter): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)

  r.post('/login', async (req, res) => {
    const { email, password } = loginSchema.parse(req.body)
    const lockedFor = await limiter.isLocked(email)
    if (lockedFor > 0) {
      throw new HttpError(429, 'locked', `Олон удаа буруу оролдсон тул ${Math.ceil(lockedFor / 60)} минутын дараа дахин оролдоно уу.`)
    }
    const { rows } = await db.tx(ANONYMOUS, (q) =>
      q.query<{ id: number; role: Role; is_active: boolean; password_hash: string }>(
        `select id, role, is_active, password_hash from users where lower(email) = $1`,
        [email],
      ),
    )
    const u = rows[0]
    const valid = await checkPassword(password, u?.password_hash ?? DUMMY_HASH)
    if (!u || !valid) {
      await limiter.fail(email)
      throw new HttpError(401, 'invalid_credentials', 'Имэйл эсвэл нууц үг буруу байна.')
    }
    if (!u.is_active) throw new HttpError(403, 'inactive', 'Таны бүртгэл идэвхгүй байна. Тэнхимийн нарийн бичигт хандана уу.')
    await limiter.reset(email)
    const user = await db.tx(ANONYMOUS, (q) => q.query(`select ${ME_COLUMNS} from users where id = $1`, [u.id]))
    res.json({ token: signToken(config.jwtSecret, config.jwtExpiresIn, u.id, u.role), user: user.rows[0] })
  })

  r.get('/me', auth, async (req, res) => {
    const { rows } = await asUser(db, req, (q) => q.query(`select ${ME_COLUMNS} from users where id = $1`, [req.user!.id]))
    res.json({ user: rows[0] })
  })

  // Өөрийн нэр, утас, албан тушаалыг засна (эрх, имэйлийг энд өөрчлөхгүй)
  r.patch('/me', auth, async (req, res) => {
    const v = updateMeSchema.parse(req.body)
    const keys = Object.keys(v) as (keyof typeof v)[]
    const sets = keys.map((k, i) => `${k} = $${i + 1}`)
    const params: unknown[] = [...keys.map((k) => v[k]), req.user!.id]
    const { rows } = await asUser(db, req, (q) =>
      q.query(`update users set ${sets.join(', ')} where id = $${params.length} returning ${ME_COLUMNS}`, params),
    )
    res.json({ user: rows[0] })
  })

  r.post('/password', auth, async (req, res) => {
    const { current_password, new_password } = changePasswordSchema.parse(req.body)
    await asUser(db, req, async (q) => {
      const { rows } = await q.query<{ password_hash: string }>(`select password_hash from users where id = $1`, [req.user!.id])
      if (!(await checkPassword(current_password, rows[0].password_hash))) {
        throw new HttpError(400, 'validation', 'Оруулсан мэдээллээ шалгана уу.', { current_password: 'Одоогийн нууц үг буруу байна.' })
      }
      await q.query(`update users set password_hash = $1 where id = $2`, [await hashPassword(new_password, config.bcryptCost), req.user!.id])
    })
    res.status(204).end()
  })

  // FR-USR-03: нууц үг сэргээх. Хариу үргэлж ижил (имэйл бүртгэлтэй эсэхийг задруулахгүй).
  r.post('/forgot', async (req, res) => {
    const { email } = z.object({ email: emailSchema }).parse(req.body)
    await db.tx(ANONYMOUS, async (q) => {
      const { rows } = await q.query<{ id: number }>(`select id from users where lower(email) = $1 and is_active`, [email])
      const u = rows[0]
      if (!u) return
      // Цагт 3-аас олон холбоос үүсгэхгүй
      const recent = await q.query<{ n: number }>(
        `select count(*)::int as n from password_resets where user_id = $1 and created_at > now() - interval '1 hour'`,
        [u.id],
      )
      if ((recent.rows[0]?.n ?? 0) >= 3) return
      const token = randomBytes(32).toString('base64url')
      await q.query(`update password_resets set used_at = now() where user_id = $1 and used_at is null`, [u.id])
      await q.query(`insert into password_resets (token_hash, user_id, expires_at) values ($1, $2, now() + interval '30 minutes')`, [
        sha256(token),
        u.id,
      ])
      await enqueueEmail(q, [u.id], {
        kind: 'password_reset',
        title: 'ДТЯУС: нууц үг сэргээх',
        body: 'Нууц үгээ сэргээх хүсэлт ирлээ. Доорх холбоос 30 минутын дотор нэг удаа ажиллана. Та хүсээгүй бол энэ имэйлийг үл тоомсорлоно уу.',
        link: `/reset#token=${token}`,
      })
    })
    res.status(204).end()
  })

  r.post('/reset', async (req, res) => {
    const v = z.object({ token: z.string().min(20).max(200), new_password: passwordSchema }).parse(req.body)
    const hash = await hashPassword(v.new_password, config.bcryptCost)
    await db.tx(ANONYMOUS, async (q) => {
      const { rows } = await q.query<{ user_id: number; email: string }>(
        `update password_resets pr set used_at = now()
           from users u
          where pr.token_hash = $1 and pr.used_at is null and pr.expires_at > now() and u.id = pr.user_id and u.is_active
          returning pr.user_id, lower(u.email) as email`,
        [sha256(v.token)],
      )
      if (!rows[0]) throw new HttpError(400, 'invalid_token', 'Холбоос хүчингүй эсвэл хугацаа нь дууссан байна. Дахин хүсэлт илгээнэ үү.')
      await q.query(`update users set password_hash = $1 where id = $2`, [hash, rows[0].user_id])
      await q.query(`delete from login_attempts where email = $1`, [rows[0].email])
    })
    res.status(204).end()
  })

  return r
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

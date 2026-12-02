// UC1 — нэвтрэх, өөрийн мэдээлэл, нууц үг солих (FR-01)
import { Router } from 'express'
import type { Config } from '../config.ts'
import { ANONYMOUS, type Database, type Role } from '../db/index.ts'
import { HttpError } from '../lib/errors.ts'
import type { LoginLimiter } from '../auth/loginLimiter.ts'
import { asUser, requireAuth } from '../auth/middleware.ts'
import { checkPassword, DUMMY_HASH, hashPassword, signToken } from '../auth/tokens.ts'
import { changePasswordSchema, loginSchema, updateMeSchema, USER_COLUMNS } from './schemas.ts'

// Төгсөлтийн нарийн бичгээр томилогдсон багшийн ажиллах эрх
export const ME_COLUMNS = `${USER_COLUMNS},
  (select case when users.role = 'advisor' then 'secretary' else users.role::text end
     from academic_years y where y.is_active and y.secretary_id = users.id) as acting_role`

export function authRouter(db: Database, config: Config, limiter: LoginLimiter): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)

  r.post('/login', async (req, res) => {
    const { email, password } = loginSchema.parse(req.body)
    const lockedFor = limiter.isLocked(email)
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
      limiter.fail(email)
      throw new HttpError(401, 'invalid_credentials', 'Имэйл эсвэл нууц үг буруу байна.')
    }
    if (!u.is_active) throw new HttpError(403, 'inactive', 'Таны бүртгэл идэвхгүй байна. Тэнхимийн нарийн бичигт хандана уу.')
    limiter.reset(email)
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

  return r
}

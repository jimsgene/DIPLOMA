// UC1 — нэвтрэх, өөрийн мэдээлэл, нууц үг солих (FR-01)
import { Router } from 'express'
import multer from 'multer'
import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { Config } from '../config.ts'
import { ANONYMOUS, type Database, type Queryable, type Role } from '../db/index.ts'
import { HttpError } from '../lib/errors.ts'
import { getStorage } from '../lib/storage.ts'
import { enqueueEmail, managerIds, notify } from '../lib/access.ts'
import type { LoginLimiter } from '../auth/loginLimiter.ts'
import { asUser, requireAuth } from '../auth/middleware.ts'
import { checkPassword, DUMMY_HASH, hashPassword, signToken } from '../auth/tokens.ts'
import { changePasswordSchema, email as emailSchema, loginSchema, password as passwordSchema, updateMeSchema, USER_COLUMNS } from './schemas.ts'

// Төгсөлтийн нарийн бичгээр томилогдсон багшийн ажиллах эрх
export const ME_COLUMNS = `${USER_COLUMNS},
  (select case when users.role = 'advisor' then 'secretary' else users.role::text end
     from academic_years y where y.is_active and y.secretary_id = users.id) as acting_role,
  (users.role = 'student' and exists (
     select 1 from academic_years y where y.is_active
        and not exists (select 1 from self_assessments s where s.academic_year_id = y.id and s.student_id = users.id)
  )) as needs_self_assessment`

/** Оюутны өөрийн бүртгэл нээлттэй эсэх: домэйн тохируулсан, идэвхтэй жилд төгсөгчийн бүртгэл нээлттэй */
export async function signupOpen(q: Queryable, config: Config): Promise<boolean> {
  if (config.signupDomains.length === 0) return false
  const { rows } = await q.query<{ ok: boolean }>(`select registration_open as ok from academic_years where is_active limit 1`)
  return Boolean(rows[0]?.ok)
}

// Сургуулийн имэйлийн @-ийн өмнөх хэсэг нь оюутны код (жишээ: b23fa0101@… → B23FA0101)
export const STUDENT_CODE_RE = /^(?=.*\d)(?=.*[A-Z])[A-Z0-9]{6,12}$/

const signupSchema = z.object({
  full_name: z.string({ error: 'Овог, нэрээ оруулна уу.' }).trim().min(4, { error: 'Овог, нэрээ бүтэн бичнэ үү.' }).max(120),
  email: emailSchema,
  password: passwordSchema,
})

const PHOTO_MAX_BYTES = 3 * 1024 * 1024

/** Зургийн төрлийг эхний байтаар тодорхойлно */
export function imageExt(b: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  return null
}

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

  // Оюутан өөрөө бүртгүүлнэ. Зөвхөн сургуулийн имэйлээр; оюутны кодыг имэйлээс авна. Багшийн эрхийг нарийн бичиг олгоно.
  r.post('/signup', async (req, res) => {
    const v = signupSchema.parse(req.body)
    const [local, domain] = v.email.split('@')
    if (!config.signupDomains.includes(domain ?? '')) {
      throw new HttpError(400, 'validation', 'Оруулсан мэдээллээ шалгана уу.', {
        email: `Сургуулийн имэйлээрээ бүртгүүлнэ үү (@${config.signupDomains[0] ?? '…'}).`,
      })
    }
    const code = local.toUpperCase()
    if (!STUDENT_CODE_RE.test(code)) {
      throw new HttpError(400, 'validation', 'Оруулсан мэдээллээ шалгана уу.', {
        email: 'Оюутны кодтой имэйлээ оруулна уу (жишээ нь b23fa0101@…).',
      })
    }
    const hash = await hashPassword(v.password, config.bcryptCost)
    const id = await db.tx(ANONYMOUS, async (q) => {
      if (!(await signupOpen(q, config))) throw new HttpError(403, 'signup_closed', 'Оюутны бүртгэл одоогоор хаалттай байна. Тэнхимийн нарийн бичигт хандана уу.')
      const taken = await q.query<{ email: boolean }>(
        `select lower(email) = $1 as email from users where lower(email) = $1 or upper(student_code) = $2`,
        [v.email, code],
      )
      if (taken.rows[0]) {
        throw new HttpError(409, 'exists', 'Энэ оюутан системд бүртгэлтэй байна.', {
          email: taken.rows[0].email ? 'Энэ имэйлээр бүртгэл үүссэн байна. Нэвтэрнэ үү.' : `${code} кодтой оюутан бүртгэлтэй байна. Нарийн бичигт хандана уу.`,
        })
      }
      const { rows } = await q.query<{ id: number }>(
        `insert into users (email, password_hash, full_name, role, student_code, self_registered)
         values ($1, $2, $3, 'student', $4, true) returning id`,
        [v.email, hash, v.full_name, code],
      )
      await notify(q, await managerIds(q), {
        kind: 'signup',
        title: `${v.full_name} (${code}) системд бүртгүүллээ`,
        body: 'Оюутан нэвтрэх хуудаснаас өөрөө бүртгүүлсэн. Өөрийн үнэлгээний хариултыг «Төгсөгчдийн бүртгэл» хуудаснаас харна уу.',
        link: '/registrations',
      })
      return rows[0].id
    })
    const user = await db.tx(ANONYMOUS, (q) => q.query(`select ${ME_COLUMNS} from users where id = $1`, [id]))
    res.status(201).json({ token: signToken(config.jwtSecret, config.jwtExpiresIn, id, 'student'), user: user.rows[0] })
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

  // Профайл зураг: JPEG, PNG, WebP, 3 MB хүртэл. Төрлийг файлын эхний байтаар шалгана (өргөтгөлд итгэхгүй).
  const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_MAX_BYTES, files: 1 } })
  r.post('/me/photo', auth, (req, res, next) => {
    photoUpload.single('photo')(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, 'too_large', 'Зураг 3 MB-аас ихгүй байна.'))
      next(err)
    })
  }, async (req, res) => {
    const file = req.file
    if (!file) throw new HttpError(400, 'validation', 'Зураг сонгоно уу.')
    const ext = imageExt(file.buffer)
    if (!ext) throw new HttpError(400, 'validation', 'Зөвхөн JPEG, PNG, WebP зураг оруулна.')
    const key = `photos/user-${req.user!.id}-${randomBytes(6).toString('hex')}.${ext}`
    const storage = getStorage(config)
    await storage.put(key, file.buffer, `image/${ext === 'jpg' ? 'jpeg' : ext}`)
    const { old, user } = await asUser(db, req, async (q) => {
      const prev = await q.query<{ photo_key: string | null }>(`select photo_key from users where id = $1`, [req.user!.id])
      const { rows } = await q.query(`update users set photo_key = $1 where id = $2 returning ${ME_COLUMNS}`, [key, req.user!.id])
      return { old: prev.rows[0]?.photo_key ?? null, user: rows[0] }
    })
    if (old && old !== key) await storage.remove(old).catch(() => {})
    res.json({ user })
  })

  r.delete('/me/photo', auth, async (req, res) => {
    const { old, user } = await asUser(db, req, async (q) => {
      const prev = await q.query<{ photo_key: string | null }>(`select photo_key from users where id = $1`, [req.user!.id])
      const { rows } = await q.query(`update users set photo_key = null where id = $1 returning ${ME_COLUMNS}`, [req.user!.id])
      return { old: prev.rows[0]?.photo_key ?? null, user: rows[0] }
    })
    if (old) await getStorage(config).remove(old).catch(() => {})
    res.json({ user })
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

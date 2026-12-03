// Microsoft 365-аар нэвтрэх (FR-01 өргөтгөл).
// 1) /start → Microsoft-ын нэвтрэх хуудас (MFA/Authenticator-ыг Microsoft шаардана)
// 2) /callback → СЭЗИС-ийн tenant, домэйн, системд бүртгэлтэй эсэхийг шалгаад нэг удаагийн код үүсгэнэ
// 3) /exchange → вэб апп тэр кодыг солиход Outlook руу 6 оронтой нэг удаагийн код (OTP) илгээнэ
// 4) /verify → OTP зөв бол манай JWT-г өгнө (токен URL-д хэзээ ч гарахгүй)
// Шинэ хэрэглэгчийг зөвхөн оюутны имэйл (SIGNUP_DOMAINS + оюутны код) бөгөөд бүртгэл нээлттэй үед үүсгэнэ;
// багш, шүүмжлэгч нарийн бичиг/админ бүртгэсэн имэйлтэй таарах ёстой.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { Router, type Response } from 'express'
import { z } from 'zod'
import type { Config } from '../config.ts'
import { ANONYMOUS, type Database, type Role } from '../db/index.ts'
import { HttpError } from '../lib/errors.ts'
import type { MicrosoftAuth } from '../lib/m365.ts'
import { ME_COLUMNS, signupOpen, STUDENT_CODE_RE } from './auth.ts'
import { hashPassword, signToken } from '../auth/tokens.ts'
import { managerIds, notify } from '../lib/access.ts'
import { renderEmail, type Mailer } from '../lib/mailer.ts'

const STATE_TTL_MIN = 10
const HANDOFF_TTL_SEC = 60
const OTP_TTL_MIN = 10
const OTP_MAX_ATTEMPTS = 5

const otpHash = (challenge: string, code: string) => createHash('sha256').update(`${challenge}:${code}`).digest('hex')

/** b23fa1236@ufenu.edu.mn → b2******@ufenu.edu.mn */
export function maskEmail(email: string): string {
  const [local, domain] = email.split('@')
  return `${local.slice(0, 2)}${'*'.repeat(Math.max(local.length - 2, 3))}@${domain}`
}

export type MicrosoftLoginError = 'disabled' | 'denied' | 'state' | 'tenant' | 'domain' | 'not_registered' | 'mismatch' | 'inactive' | 'failed'

export function microsoftRouter(db: Database, config: Config, ms: MicrosoftAuth | null, mailer: Mailer | null): Router {
  const r = Router()
  const fail = (res: Response, code: MicrosoftLoginError) => res.redirect(302, `${config.appUrl}/login#ms_error=${code}`)

  r.get('/providers', async (_req, res) => {
    const signup = await db.tx(ANONYMOUS, (q) => signupOpen(q, config))
    res.json({ microsoft: Boolean(ms && config.microsoft && mailer), password_reset: config.mail.provider !== 'none', signup, signup_domains: signup ? config.signupDomains : [] })
  })

  r.get('/microsoft/start', async (_req, res) => {
    if (!ms || !config.microsoft || !mailer) return fail(res, 'disabled')
    const state = randomBytes(24).toString('base64url')
    const { url, verifier } = await ms.startLogin(state)
    await db.tx(ANONYMOUS, async (q) => {
      await q.query(`delete from auth_states where created_at < now() - interval '${STATE_TTL_MIN} minutes'`)
      await q.query(`insert into auth_states (state, verifier) values ($1, $2)`, [state, verifier])
    })
    res.redirect(302, url)
  })

  r.get('/microsoft/callback', async (req, res) => {
    if (!ms || !config.microsoft) return fail(res, 'disabled')
    const q = req.query as Record<string, string | undefined>
    if (q.error) return fail(res, q.error === 'access_denied' ? 'denied' : 'failed')
    if (!q.code || !q.state) return fail(res, 'state')

    const saved = await db.tx(ANONYMOUS, (t) =>
      t.query<{ verifier: string }>(
        `delete from auth_states where state = $1 and created_at > now() - interval '${STATE_TTL_MIN} minutes' returning verifier`,
        [q.state],
      ),
    )
    if (!saved.rows[0]) return fail(res, 'state')

    let id
    try {
      id = await ms.finishLogin(q.code, saved.rows[0].verifier)
    } catch (e) {
      console.error('Microsoft нэвтрэлт амжилтгүй:', e instanceof Error ? e.message : e)
      return fail(res, 'failed')
    }
    if (!id.oid || id.tenantId.toLowerCase() !== config.microsoft.tenantId.toLowerCase()) return fail(res, 'tenant')
    const domain = id.email.split('@')[1] ?? ''
    if (!config.microsoft.allowedDomains.includes(domain)) return fail(res, 'domain')

    const outcome = await db.tx(ANONYMOUS, async (t) => {
      const { rows } = await t.query<{ id: number; is_active: boolean; ms_oid: string | null }>(
        `select id, is_active, ms_oid from users
          where ms_oid = $1 or lower(email) = $2
          order by (ms_oid = $1) desc nulls last limit 1`,
        [id.oid, id.email],
      )
      let u = rows[0]
      if (!u) {
        // Microsoft баталгаажуулсан оюутны имэйл бол (b23fa0101@…) бүртгэл нээлттэй үед оюутнаар шууд бүртгэнэ
        const code = id.email.split('@')[0].toUpperCase()
        const studentEmail = config.signupDomains.includes(domain) && STUDENT_CODE_RE.test(code)
        if (!studentEmail || !(await signupOpen(t, config))) return 'not_registered' as const
        const dup = await t.query(`select 1 from users where upper(student_code) = $1`, [code])
        if (dup.rows[0]) return 'mismatch' as const
        const created = await t.query<{ id: number }>(
          `insert into users (email, password_hash, full_name, role, student_code, self_registered, ms_oid)
           values ($1, $2, $3, 'student', $4, true, $5) returning id`,
          [id.email, await hashPassword(randomBytes(24).toString('base64url'), config.bcryptCost), id.name.trim() || code, code, id.oid],
        )
        await notify(t, await managerIds(t), {
          kind: 'signup',
          title: `${id.name.trim() || code} (${code}) Microsoft 365-аар бүртгүүллээ`,
          link: '/registrations',
        })
        u = { id: created.rows[0].id, is_active: true, ms_oid: id.oid }
      }
      if (u.ms_oid && u.ms_oid !== id.oid) return 'mismatch' as const
      if (!u.is_active) return 'inactive' as const
      if (!u.ms_oid) await t.query(`update users set ms_oid = $1 where id = $2`, [id.oid, u.id])
      const code = randomBytes(32).toString('base64url')
      await t.query(`delete from auth_handoffs where created_at < now() - interval '${HANDOFF_TTL_SEC} seconds'`)
      await t.query(`insert into auth_handoffs (code, user_id) values ($1, $2)`, [code, u.id])
      return { code }
    })
    if (typeof outcome === 'string') return fail(res, outcome)
    // Fragment (#) нь сервер рүү, логт очдоггүй
    res.redirect(302, `${config.appUrl}/login#ms=${outcome.code}`)
  })

  // Microsoft-оос авсан нэг удаагийн кодыг OTP-ээр солино: Outlook руу 6 оронтой код илгээнэ
  r.post('/microsoft/exchange', async (req, res) => {
    const { code } = z.object({ code: z.string().min(20).max(200) }).parse(req.body)
    if (!mailer) throw new HttpError(503, 'mail_disabled', 'Имэйл илгээх тохиргоо хийгдээгүй байна.')
    const challenge = randomBytes(24).toString('base64url')
    const otp = String(randomInt(0, 1_000_000)).padStart(6, '0')
    const user = await db.tx(ANONYMOUS, async (t) => {
      const h = await t.query<{ user_id: number }>(
        `delete from auth_handoffs where code = $1 and created_at > now() - interval '${HANDOFF_TTL_SEC} seconds' returning user_id`,
        [code],
      )
      if (!h.rows[0]) return null
      const u = await t.query<{ id: number; email: string; is_active: boolean }>(`select id, email, is_active from users where id = $1`, [h.rows[0].user_id])
      if (!u.rows[0]?.is_active) return null
      await t.query(`delete from login_otps where user_id = $1 or created_at < now() - interval '${OTP_TTL_MIN} minutes'`, [u.rows[0].id])
      await t.query(`insert into login_otps (challenge, user_id, code_hash) values ($1, $2, $3)`, [challenge, u.rows[0].id, otpHash(challenge, otp)])
      return u.rows[0]
    })
    if (!user) throw new HttpError(401, 'invalid_code', 'Нэвтрэх хугацаа дууссан байна. Дахин оролдоно уу.')
    const subject = `Нэвтрэх код: ${otp}`
    try {
      await mailer.send(
        user.email,
        subject,
        renderEmail(config.appUrl, subject, { body: `Дипломын явцын системд нэвтрэх нэг удаагийн код: ${otp}
Код ${OTP_TTL_MIN} минутын дотор хүчинтэй. Та нэвтрэх гэж оролдоогүй бол энэ имэйлийг үл тоомсорлоно уу.`, link: null }),
      )
    } catch (e) {
      console.error('OTP имэйл илгээж чадсангүй:', e instanceof Error ? e.message : e)
      await db.tx(ANONYMOUS, (t) => t.query(`delete from login_otps where challenge = $1`, [challenge]))
      throw new HttpError(502, 'mail_failed', 'Нэвтрэх кодыг имэйлээр илгээж чадсангүй. Дахин оролдоно уу.')
    }
    res.json({ otp_required: true, challenge, email: maskEmail(user.email) })
  })

  // Outlook руу очсон 6 оронтой кодыг шалгаж JWT өгнө
  r.post('/microsoft/verify', async (req, res) => {
    const { challenge, code } = z.object({ challenge: z.string().min(20).max(200), code: z.string().trim().regex(/^\d{6}$/) }).parse(req.body)
    const result = await db.tx(ANONYMOUS, async (t) => {
      const o = await t.query<{ user_id: number; code_hash: string; attempts: number }>(
        `select user_id, code_hash, attempts from login_otps where challenge = $1 and created_at > now() - interval '${OTP_TTL_MIN} minutes'`,
        [challenge],
      )
      const row = o.rows[0]
      if (!row || row.attempts >= OTP_MAX_ATTEMPTS) return 'expired' as const
      const ok = timingSafeEqual(Buffer.from(row.code_hash, 'hex'), Buffer.from(otpHash(challenge, code), 'hex'))
      if (!ok) {
        await t.query(`update login_otps set attempts = attempts + 1 where challenge = $1`, [challenge])
        return row.attempts + 1 >= OTP_MAX_ATTEMPTS ? ('expired' as const) : ('wrong' as const)
      }
      await t.query(`delete from login_otps where challenge = $1`, [challenge])
      const u = await t.query<{ id: number; role: Role; is_active: boolean }>(`select id, role, is_active from users where id = $1`, [row.user_id])
      if (!u.rows[0]?.is_active) return 'expired' as const
      const me = await t.query(`select ${ME_COLUMNS} from users where id = $1`, [u.rows[0].id])
      return { id: u.rows[0].id, role: u.rows[0].role, user: me.rows[0] }
    })
    if (result === 'wrong') throw new HttpError(400, 'wrong_code', 'Код буруу байна.', { code: 'Код буруу байна.' })
    if (result === 'expired') throw new HttpError(401, 'otp_expired', 'Кодын хугацаа дууссан эсвэл олон удаа буруу оруулсан. Дахин нэвтэрнэ үү.')
    res.json({ token: signToken(config.jwtSecret, config.jwtExpiresIn, result.id, result.role), user: result.user })
  })

  return r
}

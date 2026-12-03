// Оюутны анхны нэвтрэлтийн өөрийн үнэлгээ (self-assessment).
// Босго нь «Дипломын төсөл бичиж, хамгаалах удирдамж» (МСМ, 2020)-аас: 116 кредит, ҮГД ≥ 2.0, Нэгдсэн шалгалт ≥ 75.
// Хариулт нь системийг хаахгүй: хангаагүй зүйлийг flags болгож нарийн бичиг, эрхлэгчид харуулна.
import { Router } from 'express'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear, managerIds, notify } from '../lib/access.ts'

export const THRESHOLDS = { gpa: 2.0, credits: 116, exam: 75 } as const
export type Flag = 'gpa' | 'credits' | 'exam' | 'courses'

const answersSchema = z.object({
  gpa: z.number({ error: 'Голч дүнгээ оруулна уу.' }).min(0, { error: 'Голч 0–4 хооронд байна.' }).max(4, { error: 'Голч 0–4 хооронд байна.' }),
  credits: z.number({ error: 'Кредитээ оруулна уу.' }).int({ error: 'Бүхэл тоо оруулна уу.' }).min(0, { error: 'Кредит сөрөг байж болохгүй.' }).max(400, { error: 'Кредит хэт их байна.' }),
  exam_score: z.number().int({ error: 'Бүхэл тоо оруулна уу.' }).min(0, { error: 'Оноо 0–100 хооронд байна.' }).max(100, { error: 'Оноо 0–100 хооронд байна.' }).nullable(),
  courses_taken: z.array(z.string().trim().max(120)).max(50),
})

const coursesSchema = z.object({
  courses: z
    .array(z.string().trim().min(2, { error: 'Хичээлийн нэрийг бүтэн бичнэ үү.' }).max(120, { error: '120 тэмдэгтээс ихгүй байна.' }))
    .max(30, { error: '30-аас олонгүй хичээл бичнэ.' })
    .refine((a) => new Set(a.map((x) => x.toLowerCase())).size === a.length, { error: 'Хичээл давхардаж болохгүй.' }),
})

export function computeFlags(v: { gpa: number; credits: number; exam_score: number | null }, missing: string[]): Flag[] {
  const flags: Flag[] = []
  if (v.gpa < THRESHOLDS.gpa) flags.push('gpa')
  if (v.credits < THRESHOLDS.credits) flags.push('credits')
  if (v.exam_score !== null && v.exam_score < THRESHOLDS.exam) flags.push('exam')
  if (missing.length > 0) flags.push('courses')
  return flags
}

const COLUMNS = `s.id, s.academic_year_id, s.student_id, s.gpa::float as gpa, s.credits, s.exam_score, s.courses_taken,
  s.courses_missing, s.flags, s.created_at, s.updated_at`

async function yearCourses(q: Queryable, yearId: number): Promise<string[]> {
  const { rows } = await q.query<{ c: string[] }>(`select prerequisite_courses as c from academic_years where id = $1`, [yearId])
  return rows[0]?.c ?? []
}

export function selfAssessmentRouter(db: Database, config: Config): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)

  r.get('/self-assessment/me', auth, requireRole('student'), async (req, res) => {
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const { rows } = await q.query(`select ${COLUMNS} from self_assessments s where s.academic_year_id = $1 and s.student_id = $2`, [year.id, req.user!.id])
      return { assessment: rows[0] ?? null, courses: await yearCourses(q, year.id), thresholds: THRESHOLDS, year: year.name }
    })
    res.json(data)
  })

  r.put('/self-assessment/me', auth, requireRole('student'), async (req, res) => {
    const v = answersSchema.parse(req.body)
    const row = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const courses = await yearCourses(q, year.id)
      const takenSet = new Set(v.courses_taken)
      const taken = courses.filter((c) => takenSet.has(c))
      const missing = courses.filter((c) => !takenSet.has(c))
      const flags = computeFlags(v, missing)
      const before = await q.query<{ flags: string[] }>(`select flags from self_assessments where academic_year_id = $1 and student_id = $2`, [year.id, req.user!.id])
      const { rows } = await q.query<{ id: number }>(
        `insert into self_assessments (academic_year_id, student_id, gpa, credits, exam_score, courses_taken, courses_missing, flags)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (academic_year_id, student_id) do update set
           gpa = excluded.gpa, credits = excluded.credits, exam_score = excluded.exam_score,
           courses_taken = excluded.courses_taken, courses_missing = excluded.courses_missing, flags = excluded.flags
         returning id`,
        [year.id, req.user!.id, v.gpa, v.credits, v.exam_score, taken, missing, flags],
      )
      // Шаардлага хангаагүй зүйл шинээр гарвал нарийн бичигт мэдэгдэнэ
      const hadFlags = (before.rows[0]?.flags.length ?? 0) > 0
      if (flags.length > 0 && !hadFlags) {
        await notify(q, await managerIds(q), {
          kind: 'self_assessment',
          title: `${req.user!.full_name}: өөрийн үнэлгээнд анхаарах зүйл байна`,
          body: 'Оюутны хариултад дипломын шаардлага хангаагүй зүйл байна.',
          link: '/registrations',
        })
      }
      return (await q.query(`select ${COLUMNS} from self_assessments s where s.id = $1`, [rows[0].id])).rows[0]
    })
    res.json({ assessment: row })
  })

  // Нарийн бичиг, эрхлэгч: бүх оюутны хариулт (голч, кредит зэрэг хувийн мэдээлэл тул удирдагчид нээхгүй)
  r.get('/self-assessments', auth, requireRole('head', 'secretary'), async (req, res) => {
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const { rows } = await q.query(
        `select ${COLUMNS}, u.full_name as student_name, u.student_code, u.email as student_email, u.self_registered
           from self_assessments s join users u on u.id = s.student_id
          where s.academic_year_id = $1
          order by cardinality(s.flags) desc, u.full_name`,
        [year.id],
      )
      const missing = await q.query(
        `select u.id, u.full_name, u.student_code, u.email, u.self_registered from users u
          where u.role = 'student' and u.is_active
            and not exists (select 1 from self_assessments s where s.student_id = u.id and s.academic_year_id = $1)
          order by u.full_name`,
        [year.id],
      )
      return { assessments: rows, missing: missing.rows, courses: await yearCourses(q, year.id), thresholds: THRESHOLDS }
    })
    res.json(data)
  })

  r.put('/self-assessment/courses', auth, requireRole('head', 'secretary'), async (req, res) => {
    const { courses } = coursesSchema.parse(req.body)
    await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      await q.query(`update academic_years set prerequisite_courses = $2 where id = $1`, [year.id, courses])
    })
    res.status(204).end()
  })

  return r
}

// Нийтлэг лавлах: идэвхтэй улирал, үзлэгүүд, дипломын төрөл, багш нар; мэдэгдэл; төгсөгчийн бүртгэл (Forms-ийн оронд)
import { Router } from 'express'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database } from '../db/index.ts'
import { getStorage } from '../lib/storage.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear, isManager, managerIds, notify } from '../lib/access.ts'
import { forbidden, HttpError, notFound } from '../lib/errors.ts'
import { idParam } from './schemas.ts'

const text = (max: number) => z.string().trim().max(max, { error: `${max} тэмдэгтээс ихгүй байна.` })

const registrationSchema = z.object({
  phone: z.string({ error: 'Утасны дугаараа оруулна уу.' }).trim().regex(/^[0-9+\-\s]{6,20}$/, { error: 'Утасны дугаар буруу байна.' }),
  thesis_type: z.string().trim().min(1).nullable().optional(),
  organization: text(200).default(''),
  interests: text(2000).default(''),
  skills: text(2000).default(''),
  team_note: text(500).default(''),
  preferred_advisor_id: z.number().int().positive().nullable().optional(),
})

const registrationReviewSchema = z.object({
  status: z.enum(['confirmed', 'returned'], { error: 'Төлөв буруу байна.' }),
  staff_note: text(1000).nullable().optional(),
})

// A-3: үсгэн дүнгийн шатлал — min буурах дарааллаар, давхардалгүй, хамгийн доод шат 0
const letterScale = z
  .array(z.object({ min: z.number().int().min(0).max(100), letter: z.string().trim().min(1).max(3) }))
  .min(2)
  .max(20)
  .refine((a) => a.every((x, i) => i === 0 || x.min < a[i - 1].min), { error: 'Шатлалыг оноо буурах дарааллаар, давхардалгүй бичнэ.' })
  .refine((a) => a[a.length - 1].min === 0, { error: 'Хамгийн доод шат 0 онооноос эхэлнэ.' })
  .refine((a) => new Set(a.map((x) => x.letter)).size === a.length, { error: 'Үсэг давхардаж болохгүй.' })

// A-8: цагийн тооцооны хувь (нэг оюутан/ажилд ногдох кредит)
const rate = z.number().min(0).max(10)
const workloadRates = z.object({
  topic_discussion: rate,
  inspection: rate,
  pre_defense: rate,
  final_committee: rate,
  review: rate,
  chair: rate,
  secretary: rate,
  advisor: rate,
})

const GRADING_KEYS = ['admit_threshold', 'divergence_delta', 'adjust_max', 'advisor_load_max', 'letter_scale', 'workload_rates'] as const

export function metaRouter(db: Database, config: Config): Router {
  const r = Router()
  // Нэвтрэлтийг маршрут бүрт шалгана: тодорхойгүй хаяг 404 хэвээр үлдэнэ
  const auth = requireAuth(db, config.jwtSecret)

  r.get('/meta', auth, async (req, res) => {
    const data = await asUser(db, req, async (q) => {
      const year = await q.query(
        `select y.id, y.name, y.semester, y.start_date, y.end_date, y.registration_open, y.review_days_before,
                y.grades_status, y.grades_checked_at, y.grades_approved_at,
                y.admit_threshold::float as admit_threshold, y.divergence_delta::float as divergence_delta,
                y.adjust_max::float as adjust_max, y.advisor_load_max, y.letter_scale, y.workload_rates,
                y.secretary_id, s.full_name as secretary_name, ch.full_name as grades_checked_by_name, ap.full_name as grades_approved_by_name
           from academic_years y
           left join users s on s.id = y.secretary_id
           left join users ch on ch.id = y.grades_checked_by
           left join users ap on ap.id = y.grades_approved_by
          where y.is_active limit 1`,
      )
      const types = await q.query(`select code, name, min_members, max_members from thesis_types order by name`)
      const staff = await q.query(
        `select id, full_name, position, role from users where role in ('advisor', 'head') and is_active order by full_name`,
      )
      const milestones = year.rows[0]
        ? await q.query(
            `select id, code, name, sort_order, max_score, start_date, due_date, is_open, instructions,
                    quorum, milestone_quorum(code, quorum) as effective_quorum
               from milestones where academic_year_id = $1 order by sort_order`,
            [(year.rows[0] as { id: number }).id],
          )
        : { rows: [] }
      return { year: year.rows[0] ?? null, thesis_types: types.rows, advisors: staff.rows, milestones: milestones.rows, ai_engine: config.aiEngine }
    })
    res.json(data)
  })

  // ---------------------------------------------------------------- багш нарын лавлах (удирдагч сонгоход)
  r.get('/teachers', auth, async (req, res) => {
    const rows = await asUser(db, req, async (q) =>
      (
        await q.query(
          `select u.id, u.full_name, u.role, u.position, u.degree, u.office, u.email, u.bio, u.research, u.courses,
                  (u.photo_key is not null) as has_photo,
                  (select count(*)::int from projects p join academic_years y on y.id = p.academic_year_id and y.is_active
                    where p.advisor_id = u.id and p.status = 'approved') as advisee_count,
                  (select count(*)::int from topics t join academic_years y on y.id = t.academic_year_id and y.is_active
                    where t.proposed_by = u.id and t.status = 'open') as open_topic_count
             from users u
            where u.role in ('advisor', 'head') and u.is_active
            order by (u.role = 'head') desc, u.photo_key is null, u.full_name`,
        )
      ).rows,
    )
    res.json({ teachers: rows })
  })

  r.get('/people/:id/photo', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const key = await asUser(db, req, async (q) => (await q.query<{ photo_key: string | null }>(`select photo_key from users where id = $1`, [id])).rows[0]?.photo_key)
    if (!key) throw notFound('Зураг алга.')
    const buffer = await getStorage(config).get(key).catch(() => {
      throw notFound('Зураг серверт олдсонгүй.')
    })
    res.setHeader('Content-Type', key.endsWith('.png') ? 'image/png' : key.endsWith('.webp') ? 'image/webp' : 'image/jpeg')
    res.setHeader('Cache-Control', 'private, max-age=3600')
    res.send(buffer)
  })

  // ---------------------------------------------------------------- мэдэгдэл
  r.get('/notifications', auth, async (req, res) => {
    const rows = await asUser(db, req, async (q) => {
      const list = await q.query(
        `select id, kind, title, body, link, read_at, created_at from notifications where user_id = $1 order by created_at desc limit 40`,
        [req.user!.id],
      )
      const unread = await q.query<{ n: number }>(`select count(*)::int n from notifications where user_id = $1 and read_at is null`, [req.user!.id])
      return { notifications: list.rows, unread: unread.rows[0].n }
    })
    res.json(rows)
  })

  r.post('/notifications/read', auth, async (req, res) => {
    const ids = z.array(z.number().int().positive()).optional().parse(req.body?.ids)
    await asUser(db, req, (q) =>
      ids?.length
        ? q.query(`update notifications set read_at = now() where user_id = $1 and id = any($2::bigint[]) and read_at is null`, [req.user!.id, ids])
        : q.query(`update notifications set read_at = now() where user_id = $1 and read_at is null`, [req.user!.id]),
    )
    res.status(204).end()
  })

  // ---------------------------------------------------------------- төгсөгчийн бүртгэл
  const REG_COLUMNS = `r.id, r.academic_year_id, r.student_id, r.phone, r.thesis_type, r.organization, r.interests, r.skills,
    r.team_note, r.preferred_advisor_id, r.status, r.staff_note, r.created_at, r.updated_at,
    u.full_name as student_name, u.student_code, u.email as student_email, a.full_name as preferred_advisor_name, tt.name as thesis_type_name`
  const REG_FROM = `registrations r join users u on u.id = r.student_id
    left join users a on a.id = r.preferred_advisor_id left join thesis_types tt on tt.code = r.thesis_type`

  r.get('/registrations/me', auth, requireRole('student'), async (req, res) => {
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const { rows } = await q.query(`select ${REG_COLUMNS} from ${REG_FROM} where r.academic_year_id = $1 and r.student_id = $2`, [year.id, req.user!.id])
      return { registration: rows[0] ?? null, registration_open: year.registration_open }
    })
    res.json(data)
  })

  r.put('/registrations/me', auth, requireRole('student'), async (req, res) => {
    const v = registrationSchema.parse(req.body)
    const row = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      if (!year.registration_open) throw forbidden('Төгсөгчийн бүртгэл хаагдсан байна.')
      const existing = await q.query<{ status: string }>(`select status from registrations where academic_year_id = $1 and student_id = $2`, [year.id, req.user!.id])
      if (existing.rows[0]?.status === 'confirmed') throw new HttpError(409, 'locked', 'Таны бүртгэл баталгаажсан тул засах боломжгүй. Нарийн бичигт хандана уу.')
      const { rows } = await q.query<{ id: number }>(
        `insert into registrations (academic_year_id, student_id, phone, thesis_type, organization, interests, skills, team_note, preferred_advisor_id, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'submitted')
         on conflict (academic_year_id, student_id) do update set
           phone = excluded.phone, thesis_type = excluded.thesis_type, organization = excluded.organization,
           interests = excluded.interests, skills = excluded.skills, team_note = excluded.team_note,
           preferred_advisor_id = excluded.preferred_advisor_id, status = 'submitted'
         returning id`,
        [year.id, req.user!.id, v.phone, v.thesis_type ?? null, v.organization, v.interests, v.skills, v.team_note, v.preferred_advisor_id ?? null],
      )
      if (!existing.rows[0]) {
        await notify(q, await managerIds(q), { kind: 'registration', title: `${req.user!.full_name} төгсөгчийн бүртгэл бөглөлөө`, link: '/registrations' })
      }
      return (await q.query(`select ${REG_COLUMNS} from ${REG_FROM} where r.id = $1`, [rows[0].id])).rows[0]
    })
    res.json({ registration: row })
  })

  r.get('/registrations', auth, requireRole('head', 'secretary', 'advisor'), async (req, res) => {
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const { rows } = await q.query(`select ${REG_COLUMNS} from ${REG_FROM} where r.academic_year_id = $1 order by r.created_at desc`, [year.id])
      const missing = await q.query(
        `select u.id, u.full_name, u.student_code, u.email from users u
          where u.role = 'student' and u.is_active
            and not exists (select 1 from registrations r where r.student_id = u.id and r.academic_year_id = $1)
          order by u.full_name`,
        [year.id],
      )
      return { registrations: rows, missing: missing.rows, registration_open: year.registration_open }
    })
    res.json(data)
  })

  r.patch('/registrations/:id', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = registrationReviewSchema.parse(req.body)
    const row = await asUser(db, req, async (q) => {
      const { rows } = await q.query<{ student_id: number }>(
        `update registrations set status = $2, staff_note = $3 where id = $1 returning student_id`,
        [id, v.status, v.staff_note ?? null],
      )
      if (!rows[0]) throw notFound('Бүртгэл олдсонгүй.')
      await notify(q, [rows[0].student_id], {
        kind: 'registration',
        title: v.status === 'confirmed' ? 'Таны төгсөгчийн бүртгэл баталгаажлаа' : 'Төгсөгчийн бүртгэлээ засна уу',
        body: v.staff_note ?? '',
        link: '/registration',
      })
      return (await q.query(`select ${REG_COLUMNS} from ${REG_FROM} where r.id = $1`, [id])).rows[0]
    })
    res.json({ registration: row })
  })

  r.patch('/years/active', auth, requireRole('head', 'secretary'), async (req, res) => {
    const v = z
      .object({
        registration_open: z.boolean(),
        secretary_id: z.number().int().positive().nullable(),
        review_days_before: z.number().int().min(0).max(30),
        // Дүнгийн тохиргоо (FR-TOH-06)
        admit_threshold: z.number().min(0).max(1),
        divergence_delta: z.number().min(0).max(1),
        adjust_max: z.number().min(0).max(20).multipleOf(0.5),
        advisor_load_max: z.number().int().min(1).max(30),
        letter_scale: letterScale,
        workload_rates: workloadRates,
      })
      .partial()
      .refine((x) => Object.keys(x).length > 0, { error: 'Өөрчлөх талбар алга.' })
      .parse(req.body)
    const grading = GRADING_KEYS.some((k) => k in v)
    if (grading && req.user!.base_role !== 'head' && req.user!.base_role !== 'secretary') {
      throw forbidden('Дүнгийн тохиргоог эрхлэгч эсвэл нарийн бичиг өөрчилнө.')
    }
    // Нарийн бичгийг зөвхөн эрхлэгч (эсвэл системийн нарийн бичгийн бүртгэл) томилно; томилогдсон багш өөрийгөө солихгүй
    if (v.secretary_id !== undefined && req.user!.base_role !== 'head' && req.user!.base_role !== 'secretary') {
      throw forbidden('Нарийн бичгийг тэнхимийн эрхлэгч томилно.')
    }
    await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      if (grading) {
        const st = await q.query<{ grades_status: string }>(`select grades_status from academic_years where id = $1`, [year.id])
        if (st.rows[0]?.grades_status === 'approved') {
          throw new HttpError(409, 'grades_approved', 'Дүн батлагдсан тул дүнгийн тохиргоог өөрчлөхгүй. Эрхлэгч эхлээд дахин нээнэ.')
        }
      }
      const sets: string[] = []
      const params: unknown[] = [year.id]
      for (const [k, val] of Object.entries(v)) {
        params.push(k === 'letter_scale' || k === 'workload_rates' ? JSON.stringify(val) : val)
        sets.push(`${k} = $${params.length}`)
      }
      await q.query(`update academic_years set ${sets.join(', ')} where id = $1`, params)
      if (v.secretary_id) {
        await notify(q, [v.secretary_id], {
          kind: 'secretary',
          title: `Таныг ${year.name} оны ${year.semester === 1 ? 'өвлийн' : 'хаврын'} төгсөлтийн нарийн бичгээр томиллоо`,
          link: '/settings',
        }, req.user!.id)
      }
    })
    res.status(204).end()
  })

  // Хянах самбарын нэгтгэл
  r.get('/dashboard', auth, async (req, res) => {
    const u = req.user!
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      if (isManager(u.role)) {
        const c = await q.query(
          `select
             (select count(*)::int from users where role = 'student' and is_active) as students,
             (select count(*)::int from registrations where academic_year_id = $1) as registrations,
             (select count(*)::int from topics where academic_year_id = $1 and status = 'proposed') as topics_proposed,
             (select count(*)::int from topics where academic_year_id = $1 and status = 'open') as topics_open,
             (select count(*)::int from projects where academic_year_id = $1 and status = 'submitted') as projects_pending,
             (select count(*)::int from projects where academic_year_id = $1 and status = 'approved') as projects_approved,
             (select count(*)::int from submissions s join projects p on p.id = s.project_id where p.academic_year_id = $1) as submissions,
             (select count(*)::int from evaluations e join projects p on p.id = e.project_id where p.academic_year_id = $1 and e.status = 'submitted') as evaluations`,
          [year.id],
        )
        return { role: 'manager', counts: c.rows[0] }
      }
      if (u.role === 'student') {
        const p = await q.query<{ id: number }>(
          `select p.id from projects p join project_members m on m.project_id = p.id where m.student_id = $1 and p.academic_year_id = $2`,
          [u.id, year.id],
        )
        const reg = await q.query(`select status from registrations where student_id = $1 and academic_year_id = $2`, [u.id, year.id])
        return { role: 'student', project_id: p.rows[0]?.id ?? null, registration_status: (reg.rows[0] as { status?: string } | undefined)?.status ?? null }
      }
      const queue = await q.query(
        `select count(*)::int as n from (
           select distinct on (s.project_id, s.milestone_id) s.project_id, s.milestone_id
             from submissions s join projects p on p.id = s.project_id
            where p.academic_year_id = $1 and can_view_project(p.id, $2, $3)
              and not exists (select 1 from evaluations e where e.project_id = s.project_id and e.milestone_id = s.milestone_id
                                and e.evaluator_id = $2 and e.status = 'submitted')
              and (p.advisor_id = $2 or exists (select 1 from committee_members c where c.milestone_id = s.milestone_id and c.user_id = $2))
         ) x`,
        [year.id, u.id, u.role],
      )
      const advised = await q.query(`select count(*)::int as n from projects where advisor_id = $1 and academic_year_id = $2`, [u.id, year.id])
      const myTopics = await q.query(`select count(*)::int as n from topics where proposed_by = $1 and academic_year_id = $2`, [u.id, year.id])
      return { role: 'staff', to_grade: (queue.rows[0] as { n: number }).n, advised: (advised.rows[0] as { n: number }).n, my_topics: (myTopics.rows[0] as { n: number }).n }
    })
    res.json(data)
  })

  return r
}

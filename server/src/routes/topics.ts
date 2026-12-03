// UC2–UC3: сэдвийн сан (багш нар боловсруулж хэлэлцэнэ), оюутан сэдэв сонгох, тэнхим батлах, удирдагч/шүүмжлэгч оноох
import { Router } from 'express'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear, assertCanViewProject, isManager, isStaff, isTeacher, managerIds, notify, projectMemberIds } from '../lib/access.ts'
import { forbidden, HttpError, notFound } from '../lib/errors.ts'
import { idParam } from './schemas.ts'
import { findSimilar } from '../lib/similarity.ts'

const text = (max: number) => z.string().trim().max(max, { error: `${max} тэмдэгтээс ихгүй байна.` })

const topicFields = {
  thesis_type: z.string({ error: 'Дипломын төрлийг сонгоно уу.' }).trim().min(1, { error: 'Дипломын төрлийг сонгоно уу.' }),
  title: z.string({ error: 'Сэдвийн нэрийг оруулна уу.' }).trim().min(5, { error: 'Сэдвийн нэр хамгийн багадаа 5 тэмдэгт байна.' }).max(300),
  title_en: text(300).nullable().optional(),
  problem: text(4000).default(''),
  objective: text(4000).default(''),
  expected_result: text(4000).default(''),
  direction: text(2000).default(''),
  organization: text(200).nullable().optional(),
}
const topicSchema = z.object(topicFields)
const topicPatchSchema = z.object(topicFields).partial().refine((v) => Object.keys(v).length > 0, { error: 'Өөрчлөх талбар алга.' })

const commentSchema = z.object({ body: z.string({ error: 'Сэтгэгдлээ бичнэ үү.' }).trim().min(1, { error: 'Сэтгэгдлээ бичнэ үү.' }).max(4000) })

const studentCodes = z
  .array(z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,12}$/, { error: 'Оюутны код буруу байна.' }))
  .max(2, { error: 'Хамгийн ихдээ 2 хамтрагч нэмнэ.' })
  .default([])

const createProjectSchema = z
  .object({
    topic_id: z.number().int().positive().optional(),
    topic: topicSchema.optional(),
    member_codes: studentCodes,
  })
  .refine((v) => Boolean(v.topic_id) !== Boolean(v.topic), { error: 'Сэдвийн сангаас сонгох эсвэл өөрийн сэдвийг санал болгоно уу.' })

const decisionSchema = z
  .object({
    decision: z.enum(['approved', 'revision_requested', 'rejected'], { error: 'Шийдвэрээ сонгоно уу.' }),
    comment: text(2000).optional(),
    advisor_id: z.number().int().positive().optional(),
  })
  .refine((v) => v.decision === 'approved' || (v.comment ?? '').length > 0, {
    error: 'Засвар хүсэх, татгалзах үед тайлбар заавал бичнэ.',
    path: ['comment'],
  })

const TOPIC_SELECT = `
  select t.id, t.academic_year_id, t.thesis_type, tt.name as thesis_type_name, t.title, t.title_en, t.problem, t.objective,
         t.expected_result, t.direction, t.organization, t.status, t.staff_only, t.selected_students, t.note, t.org_contact,
         t.proposed_by, u.full_name as proposed_by_name,
         u.role as proposed_by_role, t.published_at, t.created_at, t.updated_at,
         (select count(*)::int from topic_comments c where c.topic_id = t.id) as comment_count,
         p.id as project_id, p.status as project_status,
         (select coalesce(json_agg(json_build_object('id', su.id, 'full_name', su.full_name, 'student_code', su.student_code) order by m.is_leader desc, su.full_name), '[]'::json)
            from project_members m join users su on su.id = m.student_id where m.project_id = p.id) as members
    from topics t
    join thesis_types tt on tt.code = t.thesis_type
    join users u on u.id = t.proposed_by
    left join projects p on p.topic_id = t.id`

async function loadTopic(q: Queryable, id: number) {
  const { rows } = await q.query<{ id: number; proposed_by: number; status: string; project_id: number | null; proposed_by_role: string; staff_only: boolean }>(
    `${TOPIC_SELECT} where t.id = $1`,
    [id],
  )
  if (!rows[0]) throw notFound('Сэдэв олдсонгүй.')
  return rows[0]
}

const PROJECT_SELECT = `
  select p.id, p.academic_year_id, p.status, p.decision_comment, p.submitted_at, p.decided_at, p.created_at,
         p.advisor_id, adv.full_name as advisor_name,
         t.id as topic_id, t.title, t.title_en, t.thesis_type, tt.name as thesis_type_name, t.problem, t.objective,
         t.expected_result, t.direction, t.organization, t.proposed_by, pb.full_name as proposed_by_name, pb.role as proposed_by_role,
         (select coalesce(json_agg(json_build_object('id', su.id, 'full_name', su.full_name, 'student_code', su.student_code,
                  'email', su.email, 'is_leader', m.is_leader) order by m.is_leader desc, su.full_name), '[]'::json)
            from project_members m join users su on su.id = m.student_id where m.project_id = p.id) as members,
         r.reviewer_id, rv.full_name as reviewer_name, r.status as review_status, r.due_date as review_due, r.by_advisor as review_by_advisor,
         p.pre_defense_result, p.pre_defense_note, p.pre_defense_decided_at, p.hardcopy_received_at, p.hardcopy_note,
         p.advisor_reference, p.advisor_reference_at,
         pl.status as plan_status,
         pt.total_points, pt.max_points, pt.missing_count
    from projects p
    join topics t on t.id = p.topic_id
    join thesis_types tt on tt.code = t.thesis_type
    join users pb on pb.id = t.proposed_by
    left join users adv on adv.id = p.advisor_id
    left join reviews r on r.project_id = p.id
    left join users rv on rv.id = r.reviewer_id
    left join project_plans pl on pl.project_id = p.id
    left join v_project_totals pt on pt.project_id = p.id`

export function topicsRouter(db: Database, config: Config): Router {
  const r = Router()
  // Нэвтрэлтийг маршрут бүрт шалгана: тодорхойгүй хаяг 404 хэвээр үлдэнэ
  const auth = requireAuth(db, config.jwtSecret)

  // Оюутанд бусад оюутны нэр, код, хүсэлтийн төлөвийг харуулахгүй; зөвхөн «миний» эсэх, «сонгогдсон» эсэхийг илгээнэ
  type TopicRow = { status: string; proposed_by: number; members: { id: number }[]; project_id: number | null; project_status: string | null; selected_students?: string; note?: string }
  const forStudent = (t: TopicRow, userId: number) => {
    const mine = t.members.some((m) => m.id === userId)
    return {
      ...t,
      members: mine ? t.members : [],
      project_id: mine ? t.project_id : null,
      project_status: mine ? t.project_status : null,
      is_mine: mine,
      is_taken: Boolean(t.project_id) || Boolean(t.selected_students),
      selected_students: '',
      note: '',
      org_contact: '',
    }
  }

  // ---------------------------------------------------------------- сэдэв
  r.get('/topics', auth, async (req, res) => {
    const u = req.user!
    const rows = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      // staff_only сэдвийг зөвхөн багш, эрхлэгч, нарийн бичиг харна
      const where = isTeacher(u.role)
        ? `t.academic_year_id = $1`
        : isStaff(u.role)
          ? `t.academic_year_id = $1 and not t.staff_only`
          : `t.academic_year_id = $1 and ((t.status in ('open', 'taken') and not t.staff_only) or t.proposed_by = $2)`
      const params = isStaff(u.role) ? [year.id] : [year.id, u.id]
      return (await q.query<TopicRow & { id: number; title: string }>(`${TOPIC_SELECT} where ${where} order by t.status, t.created_at desc`, params)).rows
    })
    // Оюутанд зөвхөн хэн ч сонгоогүй нээлттэй сэдэв, мөн өөрийн санал болгосон/сонгосон сэдэв очно
    if (u.role === 'student')
      return void res.json({
        topics: rows
          .map((t) => forStudent(t, u.id))
          .filter((t) => t.is_mine || t.proposed_by === u.id || (t.status === 'open' && !t.is_taken)),
      })
    // Багш нарт давхцаж магадгүй сэдвийг заана
    res.json({ topics: rows.map((t) => ({ ...t, similar: findSimilar(t.title, rows, t.id) })) })
  })

  r.get('/topics/:id', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const u = req.user!
    const data = await asUser(db, req, async (q) => {
      const topic = await loadTopic(q, id)
      if (topic.staff_only && !isTeacher(u.role)) throw forbidden('Энэ сэдвийг зөвхөн багш нар харна.')
      if (!isStaff(u.role) && !['open', 'taken'].includes(topic.status) && topic.proposed_by !== u.id) throw forbidden('Энэ сэдэв хэлэлцүүлгийн шатанд байна.')
      const comments = isStaff(u.role)
        ? (
            await q.query(
              `select c.id, c.body, c.created_at, c.author_id, a.full_name as author_name, a.role as author_role, a.position as author_position
                 from topic_comments c join users a on a.id = c.author_id where c.topic_id = $1 order by c.created_at`,
              [id],
            )
          ).rows
        : []
      return { topic: u.role === 'student' ? forStudent(topic as unknown as TopicRow, u.id) : topic, comments }
    })
    res.json(data)
  })

  r.post('/topics', auth, requireRole('advisor', 'head', 'secretary'), async (req, res) => {
    const v = topicSchema.parse(req.body)
    const row = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const { rows } = await q.query<{ id: number }>(
        `insert into topics (academic_year_id, thesis_type, title, title_en, problem, objective, expected_result, direction, organization, proposed_by, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'proposed') returning id`,
        [year.id, v.thesis_type, v.title, v.title_en ?? null, v.problem, v.objective, v.expected_result, v.direction, v.organization ?? null, req.user!.id],
      )
      await notify(q, await managerIds(q), { kind: 'topic', title: `Шинэ сэдэв хэлэлцүүлэгт: «${v.title}»`, link: `/topics/${rows[0].id}` }, req.user!.id)
      return loadTopic(q, rows[0].id)
    })
    res.status(201).json({ topic: row })
  })

  r.patch('/topics/:id', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = topicPatchSchema.parse(req.body)
    const row = await asUser(db, req, async (q) => {
      const t = await loadTopic(q, id)
      const u = req.user!
      if (t.proposed_by !== u.id && !isManager(u.role)) throw forbidden('Зөвхөн сэдэв санал болгосон хүн эсвэл тэнхим засна.')
      if (t.status === 'taken' || t.status === 'closed') throw new HttpError(409, 'locked', 'Батлагдсан эсвэл хаагдсан сэдвийг засах боломжгүй.')
      const sets: string[] = []
      const params: unknown[] = []
      for (const [k, val] of Object.entries(v)) {
        params.push(val ?? null)
        sets.push(`${k} = $${params.length}`)
      }
      params.push(id)
      await q.query(`update topics set ${sets.join(', ')} where id = $${params.length}`, params)
      return loadTopic(q, id)
    })
    res.json({ topic: row })
  })

  r.post('/topics/:id/publish', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const publish = z.object({ publish: z.boolean().default(true) }).parse(req.body ?? {}).publish
    const row = await asUser(db, req, async (q) => {
      const t = await loadTopic(q, id)
      if (t.proposed_by_role === 'student') throw new HttpError(409, 'student_topic', 'Оюутны санал болгосон сэдвийг төслийн шийдвэрээр батална.')
      if (publish && t.status !== 'proposed') throw new HttpError(409, 'state', 'Зөвхөн хэлэлцүүлэгт буй сэдвийг нийтэлнэ.')
      if (!publish && (t.status !== 'open' || t.project_id)) throw new HttpError(409, 'state', 'Оюутан хүсэлт гаргасан сэдвийг буцаах боломжгүй.')
      // Нийтлэх нь оюутанд нээж буй тодорхой үйлдэл тул «зөвхөн багш нарт» тэмдгийг арилгана
      await q.query(`update topics set status = $2::topic_status, published_at = case when $2::text = 'open' then now() end,
                            staff_only = case when $2::text = 'open' then false else staff_only end where id = $1`, [
        id,
        publish ? 'open' : 'proposed',
      ])
      if (publish) await notify(q, [t.proposed_by], { kind: 'topic', title: 'Таны сэдэв оюутнуудад нээгдлээ', link: `/topics/${id}` }, req.user!.id)
      return loadTopic(q, id)
    })
    res.json({ topic: row })
  })

  r.delete('/topics/:id', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    await asUser(db, req, async (q) => {
      const t = await loadTopic(q, id)
      if (t.proposed_by !== req.user!.id && !isManager(req.user!.role)) throw forbidden()
      if (t.project_id) throw new HttpError(409, 'in_use', 'Оюутан сонгосон сэдвийг устгах боломжгүй.')
      await q.query(`delete from topics where id = $1`, [id])
    })
    res.status(204).end()
  })

  r.post('/topics/:id/comments', auth, requireRole('advisor', 'head', 'secretary', 'reviewer'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const { body } = commentSchema.parse(req.body)
    const row = await asUser(db, req, async (q) => {
      const t = await loadTopic(q, id)
      const { rows } = await q.query(
        `insert into topic_comments (topic_id, author_id, body) values ($1, $2, $3)
         returning id, body, created_at, author_id`,
        [id, req.user!.id, body],
      )
      const others = await q.query<{ author_id: number }>(`select distinct author_id from topic_comments where topic_id = $1`, [id])
      await notify(
        q,
        [t.proposed_by, ...others.rows.map((o) => o.author_id)],
        { kind: 'topic_comment', title: `${req.user!.full_name} сэдэвт сэтгэгдэл үлдээлээ`, body: body.slice(0, 140), link: `/topics/${id}` },
        req.user!.id,
      )
      return { ...rows[0], author_name: req.user!.full_name, author_role: req.user!.role }
    })
    res.status(201).json({ comment: row })
  })

  // ---------------------------------------------------------------- төсөл (оюутан сэдэв сонгох)
  r.post('/projects', auth, requireRole('student'), async (req, res) => {
    const v = createProjectSchema.parse(req.body)
    const u = req.user!
    const projectId = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const mine = await q.query(`select 1 from project_members where student_id = $1 and academic_year_id = $2`, [u.id, year.id])
      if (mine.rows.length) throw new HttpError(409, 'has_project', 'Та энэ улиралд аль хэдийн сэдэв сонгосон байна.')

      let topicId: number
      let notifyIds: number[] = await managerIds(q)
      if (v.topic_id) {
        const t = await loadTopic(q, v.topic_id)
        if (t.status !== 'open' || t.staff_only) throw new HttpError(409, 'topic_closed', 'Энэ сэдэв сонгох боломжгүй байна.')
        if (t.project_id || (t as { selected_students?: string }).selected_students) throw new HttpError(409, 'topic_taken', 'Энэ сэдвийг өөр оюутан сонгосон байна.')
        topicId = t.id
        notifyIds = [...notifyIds, t.proposed_by]
      } else {
        const t = v.topic!
        const ins = await q.query<{ id: number }>(
          `insert into topics (academic_year_id, thesis_type, title, title_en, problem, objective, expected_result, direction, organization, proposed_by, status)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'proposed') returning id`,
          [year.id, t.thesis_type, t.title, t.title_en ?? null, t.problem, t.objective, t.expected_result, t.direction, t.organization ?? null, u.id],
        )
        topicId = ins.rows[0].id
      }
      const p = await q.query<{ id: number }>(
        `insert into projects (topic_id, academic_year_id, status) values ($1, $2, 'submitted') returning id`,
        [topicId, year.id],
      )
      const pid = p.rows[0].id
      await q.query(`insert into project_members (project_id, academic_year_id, student_id, is_leader) values ($1, $2, $3, true)`, [pid, year.id, u.id])
      for (const code of v.member_codes) {
        const s = await q.query<{ id: number }>(`select id from users where upper(student_code) = $1 and role = 'student' and is_active`, [code])
        if (!s.rows[0]) throw new HttpError(400, 'validation', `${code} кодтой оюутан олдсонгүй.`, { member_codes: `${code} кодтой оюутан олдсонгүй.` })
        if (s.rows[0].id === u.id) continue
        try {
          await q.query(`insert into project_members (project_id, academic_year_id, student_id) values ($1, $2, $3)`, [pid, year.id, s.rows[0].id])
        } catch (e) {
          if ((e as { code?: string }).code === '23505') throw new HttpError(409, 'member_taken', `${code} оюутан өөр төсөлд бүртгэлтэй байна.`)
          throw e
        }
        await notify(q, [s.rows[0].id], { kind: 'project', title: `${u.full_name} таныг дипломын багтаа нэмлээ`, link: '/my-thesis' })
      }
      await notify(q, notifyIds, { kind: 'project', title: `${u.full_name} сэдэв сонгож батлуулахаар илгээлээ`, link: `/projects/${pid}` }, u.id)
      return pid
    })
    const row = await asUser(db, req, async (q) => (await q.query(`${PROJECT_SELECT} where p.id = $1`, [projectId])).rows[0])
    res.status(201).json({ project: row })
  })

  r.get('/projects', auth, async (req, res) => {
    const u = req.user!
    const rows = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      return (
        await q.query(`${PROJECT_SELECT} where p.academic_year_id = $1 and can_view_project(p.id, $2, $3) order by p.status, t.title`, [
          year.id,
          u.id,
          u.role,
        ])
      ).rows
    })
    res.json({ projects: rows })
  })

  r.get('/projects/mine', auth, requireRole('student'), async (req, res) => {
    const row = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const { rows } = await q.query(
        `${PROJECT_SELECT} where p.academic_year_id = $1 and exists (select 1 from project_members m where m.project_id = p.id and m.student_id = $2)`,
        [year.id, req.user!.id],
      )
      return rows[0] ?? null
    })
    res.json({ project: row })
  })

  r.get('/projects/:id', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const data = await asUser(db, req, async (q) => {
      await assertCanViewProject(q, req, id)
      const project = (await q.query(`${PROJECT_SELECT} where p.id = $1`, [id])).rows[0]
      const decisions = await q.query(
        `select d.id, d.decision, d.comment, d.created_at, u.full_name as decided_by_name
           from topic_decisions d join users u on u.id = d.decided_by where d.project_id = $1 order by d.created_at desc`,
        [id],
      )
      const scores = await q.query(
        `select ms.milestone_id, ms.code, ms.name, ms.sort_order, ms.max_score, ms.points, ms.evaluator_count, m.due_date, m.is_open,
                (select count(*)::int from submissions s where s.project_id = $1 and s.milestone_id = ms.milestone_id) as submission_count,
                (select max(s.created_at) from submissions s where s.project_id = $1 and s.milestone_id = ms.milestone_id) as last_submitted_at,
                (select a.overall_percent from submissions s join v_ai_best a on a.submission_id = s.id
                  where s.project_id = $1 and s.milestone_id = ms.milestone_id order by s.version desc limit 1) as ai_percent
           from v_milestone_scores ms join milestones m on m.id = ms.milestone_id
          where ms.project_id = $1 order by ms.sort_order`,
        [id],
      )
      return { project, decisions: decisions.rows, milestones: scores.rows }
    })
    res.json(data)
  })

  r.post('/projects/:id/decision', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = decisionSchema.parse(req.body)
    const u = req.user!
    const result = await asUser(db, req, async (q) => {
      const before = await q.query<{ topic_id: number; proposed_by: number; proposed_by_role: string; title: string }>(
        `select p.topic_id, t.proposed_by, pb.role as proposed_by_role, t.title
           from projects p join topics t on t.id = p.topic_id join users pb on pb.id = t.proposed_by where p.id = $1`,
        [id],
      )
      if (!before.rows[0]) throw notFound('Төсөл олдсонгүй.')
      const b = before.rows[0]
      const members = await projectMemberIds(q, id)
      await q.query(`select decide_project($1, $2, $3, $4)`, [id, v.decision, v.comment ?? null, u.id])
      if (v.decision === 'approved') {
        const advisor = v.advisor_id ?? (b.proposed_by_role !== 'student' ? b.proposed_by : null)
        if (advisor) await q.query(`update projects set advisor_id = $2 where id = $1`, [id, advisor])
        await notify(q, [...members, ...(advisor ? [advisor] : [])], { kind: 'decision', title: `«${b.title}» сэдэв батлагдлаа`, link: `/projects/${id}` }, u.id)
        return { deleted: false }
      }
      if (v.decision === 'rejected') {
        await notify(q, members, { kind: 'decision', title: `«${b.title}» сэдвийн хүсэлтээс татгалзлаа`, body: v.comment ?? '', link: '/my-thesis' }, u.id)
        // Багшийн сэдэв бол бусад оюутанд дахин нээгдэнэ (устгалт аудитад бүртгэгдэнэ)
        await q.query(`delete from projects where id = $1`, [id])
        if (b.proposed_by_role === 'student') await q.query(`update topics set status = 'closed' where id = $1`, [b.topic_id])
        return { deleted: true }
      }
      await notify(q, members, { kind: 'decision', title: `«${b.title}» сэдэвт засвар хүслээ`, body: v.comment ?? '', link: '/my-thesis' }, u.id)
      return { deleted: false }
    })
    if (result.deleted) return res.json({ project: null })
    const row = await asUser(db, req, async (q) => (await q.query(`${PROJECT_SELECT} where p.id = $1`, [id])).rows[0])
    res.json({ project: row })
  })

  r.post('/projects/:id/resubmit', auth, requireRole('student'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = topicPatchSchema.optional().parse(req.body && Object.keys(req.body).length ? req.body : undefined)
    await asUser(db, req, async (q) => {
      const p = await q.query<{ status: string; topic_id: number; proposed_by: number }>(
        `select p.status, p.topic_id, t.proposed_by from projects p join topics t on t.id = p.topic_id
          where p.id = $1 and exists (select 1 from project_members m where m.project_id = p.id and m.student_id = $2)`,
        [id, req.user!.id],
      )
      if (!p.rows[0]) throw notFound('Төсөл олдсонгүй.')
      if (p.rows[0].status !== 'revision_requested') throw new HttpError(409, 'state', 'Зөвхөн засвар хүссэн төслийг дахин илгээнэ.')
      if (v && p.rows[0].proposed_by === req.user!.id) {
        const sets: string[] = []
        const params: unknown[] = []
        for (const [k, val] of Object.entries(v)) {
          params.push(val ?? null)
          sets.push(`${k} = $${params.length}`)
        }
        params.push(p.rows[0].topic_id)
        await q.query(`update topics set ${sets.join(', ')} where id = $${params.length}`, params)
      }
      await q.query(`update projects set status = 'submitted' where id = $1`, [id])
      await notify(q, await managerIds(q), { kind: 'project', title: `${req.user!.full_name} засварласан сэдвээ дахин илгээлээ`, link: `/projects/${id}` })
    })
    res.status(204).end()
  })

  r.patch('/projects/:id/advisor', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const { advisor_id } = z.object({ advisor_id: z.number().int().positive().nullable() }).parse(req.body)
    await asUser(db, req, async (q) => {
      const { rows } = await q.query<{ title: string }>(
        `update projects p set advisor_id = $2 from topics t where p.id = $1 and t.id = p.topic_id returning t.title`,
        [id, advisor_id],
      )
      if (!rows[0]) throw notFound('Төсөл олдсонгүй.')
      if (advisor_id) {
        await notify(q, [advisor_id, ...(await projectMemberIds(q, id))], { kind: 'advisor', title: `«${rows[0].title}» төсөлд удирдагч оноолоо`, link: `/projects/${id}` }, req.user!.id)
      }
    })
    res.status(204).end()
  })

  r.put('/projects/:id/reviewer', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    // Тэнхим төсөл бүрт шүүмжийг удирдагч эсвэл томилсон шүүмжлэгч бичихийг сонгоно
    const v = z
      .object({
        mode: z.enum(['advisor', 'reviewer']).default('reviewer'),
        reviewer_id: z.number().int().positive().optional(),
        due_date: z.iso.date({ error: 'Огноо буруу байна.' }).nullable().optional(),
      })
      .refine((x) => x.mode === 'advisor' || x.reviewer_id, { error: 'Шүүмжлэгчийг сонгоно уу.', path: ['reviewer_id'] })
      .parse(req.body)
    await asUser(db, req, async (q) => {
      const existing = await q.query<{ status: string }>(`select status from reviews where project_id = $1`, [id])
      if (existing.rows[0]?.status === 'submitted') throw new HttpError(409, 'locked', 'Шүүмж илгээгдсэн тул шүүмжлэгчийг солих боломжгүй.')
      const p = await q.query<{ advisor_id: number | null; default_due: string | null }>(
        `select p.advisor_id,
                (select (m.due_date - y.review_days_before)::text from milestones m join academic_years y on y.id = m.academic_year_id
                  where m.academic_year_id = p.academic_year_id and m.code = 'final_defense') as default_due
           from projects p where p.id = $1`,
        [id],
      )
      if (!p.rows[0]) throw notFound('Төсөл олдсонгүй.')
      const reviewer = v.mode === 'advisor' ? p.rows[0].advisor_id : v.reviewer_id!
      if (!reviewer) throw new HttpError(409, 'no_advisor', 'Төсөлд удирдагч оноогоогүй байна.')
      // Хугацаа өгөөгүй бол: жинхэнэ хамгаалалтаас тохируулсан хоногийн өмнө (нарийн бичгийн ажлын дараалал, 12-р ажил)
      await q.query(
        `insert into reviews (project_id, reviewer_id, assigned_by, due_date, by_advisor) values ($1, $2, $3, $4, $5)
         on conflict (project_id) do update set reviewer_id = excluded.reviewer_id, assigned_by = excluded.assigned_by,
                                                due_date = excluded.due_date, by_advisor = excluded.by_advisor`,
        [id, reviewer, req.user!.id, v.due_date ?? p.rows[0].default_due, v.mode === 'advisor'],
      )
      await notify(q, [reviewer], { kind: 'review', title: 'Танд шүүмж бичих диплом хуваарилагдлаа', link: `/reviews/${id}` }, req.user!.id)
    })
    res.status(204).end()
  })

  return r
}

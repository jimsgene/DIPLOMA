// UC6–UC8: дүнгийн нэгтгэл (Excel-ийн оронд), өөрчлөлтийн түүх, үзлэг/шалгуур/комиссын тохиргоо, шүүмж
import { Router } from 'express'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database } from '../db/index.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear, assertCanViewProject, genitive, managerIds, notify, projectMemberIds } from '../lib/access.ts'
import { forbidden, HttpError, notFound } from '../lib/errors.ts'
import { idParam } from './schemas.ts'

const text = (max: number) => z.string().trim().max(max, { error: `${max} тэмдэгтээс ихгүй байна.` })
const date = z.iso.date({ error: 'Огноо буруу байна.' }).nullable()

const milestonePatch = z
  .object({
    name: z.string().trim().min(2).max(100),
    start_date: date,
    due_date: date,
    is_open: z.boolean(),
    instructions: text(8000),
    max_score: z.number().positive().max(100),
    room: text(100).nullable(),
    // A-1: квор — NULL бол анхдагч (эцсийн хамгаалалт 3, шүүмж 1, бусад 2)
    quorum: z.number().int().min(1).max(10).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { error: 'Өөрчлөх талбар алга.' })

const criterionSchema = z.object({
  thesis_type: z.string().trim().min(1),
  name: z.string({ error: 'Шалгуурын нэрийг оруулна уу.' }).trim().min(2, { error: 'Шалгуурын нэрийг оруулна уу.' }).max(200),
  description: text(2000).default(''),
  max_score: z.number({ error: 'Дээд оноо тоо байна.' }).positive({ error: 'Дээд оноо 0-ээс их байна.' }).max(100),
})

const reviewSchema = z.object({
  significance: text(8000).default(''),
  analysis: text(8000).default(''),
  weaknesses: text(8000).default(''),
  conclusion: text(8000).default(''),
  score_percent: z.number().min(0, { error: '0–100 хооронд.' }).max(100, { error: '0–100 хооронд.' }).nullable().default(null),
  submit: z.boolean().default(false),
})
  .refine((v) => !v.submit || v.score_percent !== null, { error: 'Илгээхийн өмнө оноог (%) оруулна уу.', path: ['score_percent'] })
  .refine((v) => !v.submit || v.conclusion.length > 0, { error: 'Илгээхийн өмнө дүгнэлтээ бичнэ үү.', path: ['conclusion'] })

export function adminRouter(db: Database, config: Config): Router {
  const r = Router()
  // Нэвтрэлтийг маршрут бүрт шалгана: тодорхойгүй хаяг 404 хэвээр үлдэнэ
  const auth = requireAuth(db, config.jwtSecret)

  // ---------------------------------------------------------------- дүнгийн нэгтгэл
  r.get('/gradebook', auth, requireRole('advisor', 'head', 'secretary'), async (req, res) => {
    const u = req.user!
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const milestones = await q.query(
        `select id, code, name, sort_order, max_score, milestone_quorum(code, quorum) as quorum from milestones where academic_year_id = $1 order by sort_order`,
        [year.id],
      )
      const settings = await q.query(
        `select grades_status, adjust_max::float as adjust_max, divergence_delta::float as divergence_delta, admit_threshold::float as admit_threshold, letter_scale from academic_years where id = $1`,
        [year.id],
      )
      const projects = await q.query(
        `select p.id, t.title, tt.name as thesis_type_name, adv.full_name as advisor_name,
                (select json_agg(json_build_object('id', su.id, 'full_name', su.full_name, 'student_code', su.student_code,
                                                   'final_score', g.final_score, 'letter', g.letter, 'delta', g.delta, 'delta_reason', g.delta_reason,
                                                   'postponed', g.postponed) order by m.is_leader desc)
                   from project_members m join users su on su.id = m.student_id
                   left join v_student_grades g on g.project_id = p.id and g.student_id = m.student_id
                  where m.project_id = p.id) as members,
                pt.total_points, pt.max_points, pt.missing_count, p.pre_defense_result,
                (select json_object_agg(v.milestone_id, json_build_object('points', v.points, 'evaluator_count', v.evaluator_count,
                                                                          'quorum', v.quorum, 'status', v.status, 'spread', v.spread))
                   from v_milestone_scores v where v.project_id = p.id) as scores
           from projects p join topics t on t.id = p.topic_id join thesis_types tt on tt.code = t.thesis_type
           left join users adv on adv.id = p.advisor_id
           left join v_project_totals pt on pt.project_id = p.id
          where p.academic_year_id = $1 and p.status = 'approved' and can_view_project(p.id, $2, $3)
          order by t.title`,
        [year.id, u.id, u.role],
      )
      return { year: { ...year, ...settings.rows[0] }, milestones: milestones.rows, projects: projects.rows }
    })
    res.json(data)
  })

  // Дүнгийн тохируулга Δ (FR-DUN-03): зөвхөн эрхлэгч, шалтгаантай, Δmax-аас хэтрэхгүй; 0 бол устгана
  r.put('/gradebook/adjustments', auth, requireRole('head'), async (req, res) => {
    const v = z
      .object({
        project_id: z.number().int().positive(),
        student_id: z.number().int().positive(),
        delta: z.number().min(-20).max(20).multipleOf(0.5, { error: 'Тохируулга 0.5-ын алхамтай.' }),
        reason: z.string().trim().max(1000).default(''),
      })
      .refine((x) => x.delta === 0 || x.reason.length >= 5, { error: 'Тохируулгын шалтгааныг бичнэ үү.', path: ['reason'] })
      .parse(req.body)
    await asUser(db, req, async (q) => {
      if (v.delta === 0) {
        await q.query(`delete from grade_adjustments where project_id = $1 and student_id = $2`, [v.project_id, v.student_id])
        return
      }
      await q.query(
        `insert into grade_adjustments (project_id, student_id, delta, reason, created_by) values ($1, $2, $3, $4, $5)
         on conflict (project_id, student_id) do update set delta = excluded.delta, reason = excluded.reason, created_by = excluded.created_by`,
        [v.project_id, v.student_id, v.delta, v.reason, req.user!.id],
      )
    })
    res.status(204).end()
  })

  // Үнэлэгч тус бүрийн дэлгэрэнгүй (Excel-ийн «багш бүрийн оноо» хуудас)
  r.get('/gradebook/detail', auth, requireRole('advisor', 'head', 'secretary'), async (req, res) => {
    const u = req.user!
    const rows = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      return (
        await q.query(
          `select p.id as project_id, t.title, m.name as milestone_name, m.sort_order, ev.full_name as evaluator_name,
                  et.total, et.max_total, e.feedback, e.submitted_at
             from v_evaluator_totals et
             join evaluations e on e.id = et.evaluation_id
             join users ev on ev.id = e.evaluator_id
             join milestones m on m.id = et.milestone_id
             join projects p on p.id = et.project_id
             join topics t on t.id = p.topic_id
            where p.academic_year_id = $1 and can_view_project(p.id, $2, $3)
            order by t.title, m.sort_order, ev.full_name`,
          [year.id, u.id, u.role],
        )
      ).rows
    })
    res.json({ rows })
  })

  // Дүнгийн өөрчлөлтийн түүх (аудит)
  r.get('/gradebook/history', auth, requireRole('head', 'secretary'), async (req, res) => {
    const rows = await asUser(db, req, async (q) =>
      (
        await q.query(
          `select a.id, a.table_name, a.action, a.created_at, a.old_data, a.new_data, u.full_name as actor_name
             from audit_log a left join users u on u.id = a.actor_id
            where a.table_name in ('evaluations', 'evaluation_scores', 'reviews', 'projects', 'submissions', 'grade_adjustments', 'academic_years')
            order by a.created_at desc limit 200`,
        )
      ).rows,
    )
    res.json({ rows })
  })

  // ---------------------------------------------------------------- үзлэгийн тохиргоо
  r.get('/milestones', auth, requireRole('advisor', 'head', 'secretary', 'reviewer'), async (req, res) => {
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const ms = await q.query(
        `select m.id, m.code, m.name, m.sort_order, m.max_score, m.start_date, m.due_date, m.room, m.is_open, m.instructions, m.quorum, milestone_quorum(m.code, m.quorum) as effective_quorum,
                coalesce((select json_agg(json_build_object('id', c.id, 'thesis_type', c.thesis_type, 'name', c.name,
                           'description', c.description, 'max_score', c.max_score, 'sort_order', c.sort_order) order by c.thesis_type, c.sort_order)
                            from criteria c where c.milestone_id = m.id), '[]'::json) as criteria,
                coalesce((select json_agg(json_build_object('user_id', u.id, 'full_name', u.full_name, 'role', cm.role) order by u.full_name)
                            from committee_members cm join users u on u.id = cm.user_id where cm.milestone_id = m.id), '[]'::json) as committee
           from milestones m where m.academic_year_id = $1 order by m.sort_order`,
        [year.id],
      )
      const structure = await q.query(`select total_max from v_year_score_structure where academic_year_id = $1`, [year.id])
      return { milestones: ms.rows, total_max: (structure.rows[0] as { total_max?: number } | undefined)?.total_max ?? 0 }
    })
    res.json(data)
  })

  r.patch('/milestones/:id', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = milestonePatch.parse(req.body)
    await asUser(db, req, async (q) => {
      if (v.max_score !== undefined || v.quorum !== undefined) {
        const st = await q.query<{ grades_status: string }>(
          `select y.grades_status from milestones m join academic_years y on y.id = m.academic_year_id where m.id = $1`,
          [id],
        )
        if (st.rows[0] && st.rows[0].grades_status !== 'open') {
          throw new HttpError(409, 'grades_locked', 'Дүн тулгагдсан эсвэл батлагдсан тул үе шатны оноо, кворыг өөрчлөхгүй. Эрхлэгч эхлээд дахин нээнэ.')
        }
      }
      const sets: string[] = []
      const params: unknown[] = []
      for (const [k, val] of Object.entries(v)) {
        params.push(val)
        sets.push(`${k} = $${params.length}`)
      }
      params.push(id)
      const { rows } = await q.query<{ name: string; academic_year_id: number }>(
        `update milestones set ${sets.join(', ')} where id = $${params.length} returning name, academic_year_id`,
        params,
      )
      if (!rows[0]) throw notFound('Үзлэг олдсонгүй.')
      if (v.due_date || v.is_open !== undefined) {
        const students = await q.query<{ student_id: number }>(
          `select m.student_id from project_members m join projects p on p.id = m.project_id where p.academic_year_id = $1 and p.status = 'approved'`,
          [rows[0].academic_year_id],
        )
        const title =
          v.is_open === false ? `${genitive(rows[0].name)} материал хүлээн авах хугацаа хаагдлаа` : v.is_open ? `${rows[0].name} нээгдлээ` : `${genitive(rows[0].name)} хугацаа шинэчлэгдлээ`
        await notify(q, students.rows.map((s) => s.student_id), { kind: 'milestone', title, link: '/assignments' })
      }
    })
    res.status(204).end()
  })

  r.post('/milestones/:id/criteria', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = criterionSchema.parse(req.body)
    const row = await asUser(db, req, async (q) => {
      const { rows } = await q.query(
        `insert into criteria (milestone_id, thesis_type, name, description, max_score, sort_order)
         values ($1, $2, $3, $4, $5, (select coalesce(max(sort_order), 0) + 1 from criteria where milestone_id = $1 and thesis_type = $2))
         returning id, thesis_type, name, description, max_score, sort_order`,
        [id, v.thesis_type, v.name, v.description, v.max_score],
      )
      return rows[0]
    })
    res.status(201).json({ criterion: row })
  })

  r.patch('/criteria/:id', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = criterionSchema.omit({ thesis_type: true }).partial().parse(req.body)
    await asUser(db, req, async (q) => {
      const used = await q.query(`select 1 from evaluation_scores where criterion_id = $1 and score > 0 limit 1`, [id])
      if (used.rows.length && v.max_score !== undefined) throw new HttpError(409, 'in_use', 'Оноо өгөгдсөн шалгуурын дээд оноог өөрчлөхгүй.')
      const sets: string[] = []
      const params: unknown[] = []
      for (const [k, val] of Object.entries(v)) {
        params.push(val)
        sets.push(`${k} = $${params.length}`)
      }
      if (!sets.length) return
      params.push(id)
      const { rows } = await q.query(`update criteria set ${sets.join(', ')} where id = $${params.length} returning id`, params)
      if (!rows[0]) throw notFound('Шалгуур олдсонгүй.')
    })
    res.status(204).end()
  })

  r.delete('/criteria/:id', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    await asUser(db, req, async (q) => {
      const used = await q.query(`select 1 from evaluation_scores where criterion_id = $1 limit 1`, [id])
      if (used.rows.length) throw new HttpError(409, 'in_use', 'Оноо өгөгдсөн шалгуурыг устгах боломжгүй.')
      await q.query(`delete from criteria where id = $1`, [id])
    })
    res.status(204).end()
  })

  r.put('/milestones/:id/committee', auth, requireRole('head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const { members } = z
      .object({ members: z.array(z.object({ user_id: z.number().int().positive(), role: z.enum(['chair', 'member', 'secretary']).default('member') })) })
      .parse(req.body)
    await asUser(db, req, async (q) => {
      const before = await q.query<{ user_id: number }>(`select user_id from committee_members where milestone_id = $1`, [id])
      await q.query(`delete from committee_members where milestone_id = $1`, [id])
      for (const m of members) {
        await q.query(`insert into committee_members (milestone_id, user_id, role) values ($1, $2, $3)`, [id, m.user_id, m.role])
      }
      const added = members.map((m) => m.user_id).filter((uid) => !before.rows.some((b) => b.user_id === uid))
      const ms = await q.query<{ name: string }>(`select name from milestones where id = $1`, [id])
      await notify(q, added, { kind: 'committee', title: `Таныг ${genitive(ms.rows[0]?.name ?? 'үзлэг')} комисст орууллаа`, link: `/board/${id}` }, req.user!.id)
    })
    res.status(204).end()
  })

  // ---------------------------------------------------------------- шүүмж
  r.get('/reviews', auth, requireRole('reviewer', 'advisor', 'head', 'secretary'), async (req, res) => {
    const u = req.user!
    const rows = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      return (
        await q.query(
          `select r.project_id, r.status, r.due_date, r.score_percent, r.submitted_at, t.title, tt.name as thesis_type_name,
                  rv.full_name as reviewer_name, adv.full_name as advisor_name,
                  (select string_agg(su.full_name, ', ') from project_members m join users su on su.id = m.student_id where m.project_id = p.id) as members
             from reviews r join projects p on p.id = r.project_id join topics t on t.id = p.topic_id join thesis_types tt on tt.code = t.thesis_type
             join users rv on rv.id = r.reviewer_id left join users adv on adv.id = p.advisor_id
            where p.academic_year_id = $1 and (r.reviewer_id = $2 or $3 in ('head', 'secretary'))
            order by r.status, r.due_date nulls last`,
          [year.id, u.id, u.role],
        )
      ).rows
    })
    res.json({ reviews: rows })
  })

  r.get('/projects/:id/review', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const u = req.user!
    const row = await asUser(db, req, async (q) => {
      await assertCanViewProject(q, req, id)
      const { rows } = await q.query<{ reviewer_id: number; status: string }>(
        `select r.*, rv.full_name as reviewer_name, rv.position as reviewer_position, rv.organization as reviewer_organization
           from reviews r join users rv on rv.id = r.reviewer_id where r.project_id = $1`,
        [id],
      )
      const rev = rows[0]
      if (!rev) return null
      const privileged = rev.reviewer_id === u.id || ['head', 'secretary'].includes(u.role)
      if (!privileged && rev.status !== 'submitted') return { ...rev, significance: '', analysis: '', weaknesses: '', conclusion: '', score_percent: null }
      return rev
    })
    res.json({ review: row })
  })

  r.put('/projects/:id/review', auth, requireRole('reviewer', 'advisor', 'head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = reviewSchema.parse(req.body)
    await asUser(db, req, async (q) => {
      const { rows } = await q.query<{ reviewer_id: number; status: string }>(`select reviewer_id, status from reviews where project_id = $1`, [id])
      if (!rows[0]) throw notFound('Энэ төсөлд шүүмжлэгч хуваарилаагүй байна.')
      if (rows[0].reviewer_id !== req.user!.id && req.user!.role !== 'secretary') throw forbidden('Зөвхөн хуваарилагдсан шүүмжлэгч шүүмж бичнэ.')
      await q.query(
        `update reviews set significance = $2, analysis = $3, weaknesses = $4, conclusion = $5, score_percent = $6,
                status = case when $7 then 'submitted'::record_status else status end
          where project_id = $1`,
        [id, v.significance, v.analysis, v.weaknesses, v.conclusion, v.score_percent, v.submit],
      )
      if (v.submit && rows[0].status !== 'submitted') {
        const adv = await q.query<{ advisor_id: number | null }>(`select advisor_id from projects where id = $1`, [id])
        await notify(q, [...(await projectMemberIds(q, id)), ...(await managerIds(q)), ...(adv.rows[0]?.advisor_id ? [adv.rows[0].advisor_id] : [])], {
          kind: 'review',
          title: 'Дипломын ажлын шүүмж ирлээ',
          link: `/projects/${id}`,
        }, req.user!.id)
      }
    })
    res.status(204).end()
  })

  return r
}

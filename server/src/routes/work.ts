// UC4–UC5: үзлэг бүрийн даалгавар (Teams assignment), материал илгээх, AI шалгалт, feedback, рубрикаар үнэлэх
import { createHash, randomUUID } from 'node:crypto'
import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import type { AiQueue } from '../ai/analyze.ts'
import { getStorage } from '../lib/storage.ts'
import { sniffMime } from '../ai/extract.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear, assertCanViewProject, genitive, isStaff, notify, projectMemberIds } from '../lib/access.ts'
import { forbidden, HttpError, notFound } from '../lib/errors.ts'
import { idParam } from './schemas.ts'

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
/** Оюутан нэг төсөл, нэг үзлэгт хүсэх гүнзгий (Claude) шалгалтын тоо */
export const DEEP_CHECKS_PER_STUDENT = 2

const evaluationSchema = z.object({
  scores: z
    .array(
      z.object({
        criterion_id: z.number().int().positive(),
        score: z.number({ error: 'Оноо тоо байна.' }).min(0, { error: 'Оноо 0-ээс багагүй.' }).multipleOf(0.5, { error: 'Оноо 0.5-ын алхамтай (жишээ: 7 эсвэл 7.5).' }),
        comment: z.string().trim().max(2000).default(''),
      }),
    )
    .default([]),
  feedback: z.string().trim().max(8000).default(''),
  submit: z.boolean().default(false),
})

const commentSchema = z.object({
  body: z.string({ error: 'Сэтгэгдлээ бичнэ үү.' }).trim().min(1, { error: 'Сэтгэгдлээ бичнэ үү.' }).max(4000),
  page: z.number().int().positive().nullable().optional(),
})

async function milestoneOf(q: Queryable, projectId: number, milestoneId: number) {
  const { rows } = await q.query<{
    id: number
    code: string
    name: string
    max_score: number
    due_date: string | null
    is_open: boolean
    instructions: string
    thesis_type: string
    advisor_id: number | null
    project_status: string
  }>(
    `select m.id, m.code, m.name, m.max_score, m.due_date, m.start_date, m.is_open, m.instructions,
            t.thesis_type, p.advisor_id, p.status as project_status
       from milestones m join projects p on p.academic_year_id = m.academic_year_id join topics t on t.id = p.topic_id
      where p.id = $1 and m.id = $2`,
    [projectId, milestoneId],
  )
  if (!rows[0]) throw notFound('Үзлэг олдсонгүй.')
  return rows[0]
}

async function canEvaluate(q: Queryable, userId: number, projectId: number, milestoneId: number) {
  const { rows } = await q.query(
    `select 1 from projects p where p.id = $1 and p.advisor_id = $2
     union all select 1 from committee_members c where c.milestone_id = $3 and c.user_id = $2`,
    [projectId, userId, milestoneId],
  )
  return rows.length > 0
}

async function submissionProject(q: Queryable, submissionId: number) {
  const { rows } = await q.query<{ project_id: number; milestone_id: number; file_name: string; storage_key: string; mime_type: string; title: string }>(
    `select s.project_id, s.milestone_id, s.file_name, s.storage_key, s.mime_type, t.title
       from submissions s join projects p on p.id = s.project_id join topics t on t.id = p.topic_id where s.id = $1`,
    [submissionId],
  )
  if (!rows[0]) throw notFound('Илгээмж олдсонгүй.')
  return rows[0]
}

export function workRouter(db: Database, config: Config, ai: AiQueue): Router {
  const r = Router()
  // Нэвтрэлтийг маршрут бүрт шалгана: тодорхойгүй хаяг 404 хэвээр үлдэнэ
  const auth = requireAuth(db, config.jwtSecret)
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } })

  // ---------------------------------------------------------------- даалгаврын жагсаалт
  r.get('/assignments', auth, async (req, res) => {
    const u = req.user!
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      if (u.role === 'student') {
        const p = await q.query<{ id: number; status: string }>(
          `select p.id, p.status from projects p join project_members m on m.project_id = p.id where m.student_id = $1 and p.academic_year_id = $2`,
          [u.id, year.id],
        )
        const project = p.rows[0] ?? null
        const { rows } = await q.query(
          `select m.id, m.code, m.name, m.sort_order, m.max_score, m.start_date, m.due_date, m.is_open, m.instructions,
                  ls.id as submission_id, ls.version, ls.file_name, ls.created_at as submitted_at,
                  (ls.created_at::date > m.due_date) as is_late,
                  a.status as ai_status, a.overall_percent as ai_percent,
                  ms.points, ms.evaluator_count
             from milestones m
             left join lateral (select s.* from submissions s where s.project_id = $2 and s.milestone_id = m.id order by s.version desc limit 1) ls on true
             left join v_ai_best a on a.submission_id = ls.id
             left join v_milestone_scores ms on ms.project_id = $2 and ms.milestone_id = m.id
            where m.academic_year_id = $1 and m.code <> 'review'
            order by m.sort_order`,
          [year.id, project?.id ?? 0],
        )
        return { project, assignments: rows }
      }
      const { rows } = await q.query(
        `select m.id, m.code, m.name, m.sort_order, m.max_score, m.start_date, m.due_date, m.is_open, m.instructions,
                count(distinct p.id)::int as project_count,
                count(distinct s.project_id)::int as submitted_count,
                count(distinct e.project_id) filter (where e.evaluator_id = $2 and e.status = 'submitted')::int as graded_by_me,
                exists (select 1 from committee_members c where c.milestone_id = m.id and c.user_id = $2) as in_committee
           from milestones m
           left join projects p on p.academic_year_id = m.academic_year_id and p.status = 'approved' and can_view_project(p.id, $2, $3)
           left join submissions s on s.project_id = p.id and s.milestone_id = m.id
           left join evaluations e on e.project_id = p.id and e.milestone_id = m.id
          where m.academic_year_id = $1 and m.code <> 'review'
          group by m.id order by m.sort_order`,
        [year.id, u.id, u.role],
      )
      return { project: null, assignments: rows }
    })
    res.json(data)
  })

  // Багшийн самбар: тухайн үзлэгт харагдах төслүүд, сүүлийн илгээмж, AI хувь, миний үнэлгээ
  r.get('/milestones/:id/board', auth, requireRole('advisor', 'head', 'secretary', 'reviewer'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const u = req.user!
    const data = await asUser(db, req, async (q) => {
      const m = await q.query(`select id, code, name, max_score, due_date, is_open, instructions from milestones where id = $1`, [id])
      if (!m.rows[0]) throw notFound('Үзлэг олдсонгүй.')
      const { rows } = await q.query(
        `select p.id as project_id, t.title, tt.name as thesis_type_name, adv.full_name as advisor_name, (p.advisor_id = $2) as is_my_student,
                (select string_agg(su.full_name, ', ' order by m.is_leader desc) from project_members m join users su on su.id = m.student_id where m.project_id = p.id) as members,
                ls.id as submission_id, ls.version, ls.file_name, ls.created_at as submitted_at,
                (ls.created_at::date > ms.due_date) as is_late,
                a.status as ai_status, a.overall_percent as ai_percent,
                e.status as my_evaluation_status,
                (p.advisor_id = $2 or exists (select 1 from committee_members c where c.milestone_id = $1 and c.user_id = $2)) as can_evaluate,
                (select sum(sc.score) from evaluation_scores sc where sc.evaluation_id = e.id) as my_total,
                v.points, v.evaluator_count,
                (select count(*)::int from submission_comments c join submissions s2 on s2.id = c.submission_id
                  where s2.project_id = p.id and s2.milestone_id = $1) as comment_count
           from projects p
           join milestones ms on ms.id = $1 and ms.academic_year_id = p.academic_year_id
           join topics t on t.id = p.topic_id
           join thesis_types tt on tt.code = t.thesis_type
           left join users adv on adv.id = p.advisor_id
           left join lateral (select s.* from submissions s where s.project_id = p.id and s.milestone_id = $1 order by s.version desc limit 1) ls on true
           left join v_ai_best a on a.submission_id = ls.id
           left join evaluations e on e.project_id = p.id and e.milestone_id = $1 and e.evaluator_id = $2
           left join v_milestone_scores v on v.project_id = p.id and v.milestone_id = $1
          where p.status = 'approved' and can_view_project(p.id, $2, $3)
          order by (ls.id is null), (e.status = 'submitted') nulls first, ls.created_at`,
        [id, u.id, u.role],
      )
      return { milestone: m.rows[0], rows }
    })
    res.json(data)
  })

  // ---------------------------------------------------------------- нэг төслийн нэг үзлэг (оюутны даалгавар / багшийн үнэлгээний хуудас)
  r.get('/projects/:id/milestones/:mid', auth, async (req, res) => {
    const projectId = idParam.parse(req.params.id)
    const milestoneId = idParam.parse(req.params.mid)
    const u = req.user!
    const data = await asUser(db, req, async (q) => {
      await assertCanViewProject(q, req, projectId)
      const m = await milestoneOf(q, projectId, milestoneId)
      const project = (
        await q.query(
          `select p.id, p.status, t.title, tt.name as thesis_type_name, adv.full_name as advisor_name,
                  (select coalesce(json_agg(json_build_object('id', su.id, 'full_name', su.full_name, 'student_code', su.student_code) order by mm.is_leader desc), '[]'::json)
                     from project_members mm join users su on su.id = mm.student_id where mm.project_id = p.id) as members
             from projects p join topics t on t.id = p.topic_id join thesis_types tt on tt.code = t.thesis_type left join users adv on adv.id = p.advisor_id
            where p.id = $1`,
          [projectId],
        )
      ).rows[0]
      const criteria = await q.query(
        `select id, name, description, max_score, sort_order from criteria where milestone_id = $1 and thesis_type = $2 order by sort_order`,
        [milestoneId, m.thesis_type],
      )
      const submissions = await q.query(
        `select s.id, s.version, s.file_name, s.mime_type, s.size_bytes, s.note, s.created_at, (s.created_at::date > $3::date) as is_late,
                up.full_name as uploaded_by_name,
                (select json_build_object('status', a.status, 'engine', a.engine, 'model', a.model, 'kind', a.kind,
                  'overall_percent', a.overall_percent, 'summary', a.summary, 'items', a.items, 'error', a.error, 'completed_at', a.completed_at)
                   from ai_checks a where a.submission_id = s.id and a.kind = 'quick') as ai,
                (select json_build_object('status', a.status, 'engine', a.engine, 'model', a.model, 'kind', a.kind,
                  'overall_percent', a.overall_percent, 'summary', a.summary, 'items', a.items, 'error', a.error, 'completed_at', a.completed_at)
                   from ai_checks a where a.submission_id = s.id and a.kind = 'deep') as ai_deep
           from submissions s join users up on up.id = s.uploaded_by
          where s.project_id = $1 and s.milestone_id = $2 order by s.version desc`,
        [projectId, milestoneId, m.due_date],
      )
      const comments = await q.query(
        `select c.id, c.submission_id, c.body, c.page, c.created_at, c.author_id, a.full_name as author_name, a.role as author_role
           from submission_comments c join users a on a.id = c.author_id join submissions s on s.id = c.submission_id
          where s.project_id = $1 and s.milestone_id = $2 order by c.created_at`,
        [projectId, milestoneId],
      )
      // Оюутан зөвхөн илгээгдсэн (буцаагдсан) үнэлгээг, багш нар бүгдийн илгээсэн болон өөрийн ноорогийг харна
      const evals = await q.query(
        `select e.id, e.evaluator_id, ev.full_name as evaluator_name, ev.position as evaluator_position, e.status, e.feedback, e.submitted_at, e.updated_at,
                coalesce((select json_agg(json_build_object('criterion_id', s.criterion_id, 'score', s.score, 'comment', s.comment))
                            from evaluation_scores s where s.evaluation_id = e.id), '[]'::json) as scores
           from evaluations e join users ev on ev.id = e.evaluator_id
          where e.project_id = $1 and e.milestone_id = $2 and (e.status = 'submitted' or e.evaluator_id = $3)
          order by e.submitted_at nulls last`,
        [projectId, milestoneId, u.id],
      )
      const points = await q.query(`select points, evaluator_count from v_milestone_scores where project_id = $1 and milestone_id = $2`, [projectId, milestoneId])
      const isMember = (project.members as { id: number }[]).some((x) => x.id === u.id)
      return {
        project,
        milestone: m,
        criteria: criteria.rows,
        submissions: submissions.rows,
        comments: comments.rows,
        evaluations: evals.rows,
        points: points.rows[0] ?? null,
        permissions: {
          can_submit: isMember && m.is_open && project.status === 'approved',
          can_evaluate: isStaff(u.role) && project.status === 'approved' && (await canEvaluate(q, u.id, projectId, milestoneId)),
          can_comment: true,
        },
      }
    })
    res.json(data)
  })

  // ---------------------------------------------------------------- материал илгээх
  r.post('/projects/:id/milestones/:mid/submissions', auth, requireRole('student'), upload.single('file'), async (req, res) => {
    const projectId = idParam.parse(req.params.id)
    const milestoneId = idParam.parse(req.params.mid)
    const file = req.file
    if (!file) throw new HttpError(400, 'validation', 'Файлаа сонгоно уу.', { file: 'Файлаа сонгоно уу.' })
    // multer нь латин-1-ээр уншдаг тул кирилл нэрийг сэргээнэ
    const fileName = Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 200)
    const mime = sniffMime(file.buffer, fileName)
    if (!mime) throw new HttpError(400, 'validation', 'Зөвхөн PDF, DOCX, PPTX файл илгээнэ.', { file: 'Зөвхөн PDF, DOCX, PPTX файл илгээнэ.' })
    const note = z.string().trim().max(2000).optional().parse(req.body?.note) || null
    const ext = fileName.toLowerCase().split('.').pop()
    const storageKey = `${projectId}/${milestoneId}/${randomUUID()}.${ext}`
    const storage = getStorage(config)
    await storage.put(storageKey, file.buffer, mime)

    const row = await asUser(db, req, async (q) => {
      const m = await milestoneOf(q, projectId, milestoneId)
      if (m.code === 'review') throw new HttpError(400, 'validation', 'Шүүмжийн шатанд оюутан материал илгээхгүй.')
      if (m.project_status !== 'approved') throw forbidden('Сэдэв батлагдсаны дараа материал илгээнэ.')
      const v = await q.query<{ v: number }>(`select coalesce(max(version), 0) + 1 as v from submissions where project_id = $1 and milestone_id = $2`, [projectId, milestoneId])
      const ins = await q.query<{ id: number; version: number; created_at: string }>(
        `insert into submissions (project_id, milestone_id, uploaded_by, file_name, storage_key, mime_type, size_bytes, version, note, file_hash)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id, version, created_at`,
        [projectId, milestoneId, req.user!.id, fileName, storageKey, mime, file.size, v.rows[0].v, note, createHash('sha256').update(file.buffer).digest('hex')],
      )
      const graders = await q.query<{ id: number }>(
        `select advisor_id as id from projects where id = $1 and advisor_id is not null
         union select user_id from committee_members where milestone_id = $2`,
        [projectId, milestoneId],
      )
      await notify(
        q,
        [...graders.rows.map((g) => g.id), ...(await projectMemberIds(q, projectId))],
        { kind: 'submission', title: `${req.user!.full_name} ${genitive(m.name)} материал илгээлээ (${ins.rows[0].version}-р хувилбар)`, link: `/work/${projectId}/${milestoneId}` },
        req.user!.id,
      )
      return ins.rows[0]
    }).catch(async (err) => {
      // Хадгалагдаагүй илгээмжийн файл санд өнчин үлдэхгүй
      await storage.remove(storageKey).catch(() => {})
      throw err
    })
    void ai.enqueue(row.id)
    res.status(201).json({ submission: { ...row, file_name: fileName, mime_type: mime, size_bytes: file.size } })
  })

  r.get('/submissions/:id/file', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const s = await asUser(db, req, async (q) => {
      const s = await submissionProject(q, id)
      await assertCanViewProject(q, req, s.project_id)
      return s
    })
    const buffer = await getStorage(config).get(s.storage_key).catch(() => {
      throw notFound('Файл серверт олдсонгүй.')
    })
    res.setHeader('Content-Type', s.mime_type)
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(s.file_name)}`)
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(buffer)
  })

  r.post('/submissions/:id/ai-check', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const { kind } = z.object({ kind: z.enum(['quick', 'deep']).default('quick') }).parse(req.body ?? {})
    await asUser(db, req, async (q) => {
      const s = await submissionProject(q, id)
      await assertCanViewProject(q, req, s.project_id)
      // Оюутан нэг үе шатанд гүнзгий шалгалтыг хязгаартай хүснэ (токен хэмнэнэ); багш хязгааргүй
      if (kind === 'deep' && req.user!.role === 'student') {
        const used = await q.query<{ n: number }>(
          `select count(*)::int n from ai_requests a join submissions s on s.id = a.submission_id
            where a.kind = 'deep' and s.project_id = $1 and s.milestone_id = $2 and a.requested_by = $3`,
          [s.project_id, s.milestone_id, req.user!.id],
        )
        if (used.rows[0].n >= DEEP_CHECKS_PER_STUDENT) {
          throw new HttpError(429, 'quota', `Нэг үзлэгт гүнзгий AI шалгалтыг ${DEEP_CHECKS_PER_STUDENT} удаа хүснэ. Скриптийн шалгалт хязгааргүй.`)
        }
      }
    })
    await ai.enqueue(id, kind, req.user!.id)
    const check = await asUser(db, req, async (q) =>
      (await q.query(`select kind, status, engine, model, overall_percent, summary, items, error, completed_at from ai_checks where submission_id = $1 and kind = $2`, [id, kind])).rows[0],
    )
    res.json({ ai: check })
  })

  r.post('/submissions/:id/comments', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = commentSchema.parse(req.body)
    const u = req.user!
    const row = await asUser(db, req, async (q) => {
      const s = await submissionProject(q, id)
      await assertCanViewProject(q, req, s.project_id)
      const { rows } = await q.query(
        `insert into submission_comments (submission_id, author_id, body, page) values ($1, $2, $3, $4)
         returning id, submission_id, body, page, created_at, author_id`,
        [id, u.id, v.body, v.page ?? null],
      )
      const ms = await q.query<{ name: string; advisor_id: number | null }>(
        `select m.name, p.advisor_id from milestones m, projects p where m.id = $1 and p.id = $2`,
        [s.milestone_id, s.project_id],
      )
      const others = await q.query<{ author_id: number }>(`select distinct author_id from submission_comments where submission_id = $1`, [id])
      await notify(
        q,
        [...(await projectMemberIds(q, s.project_id)), ...(ms.rows[0]?.advisor_id ? [ms.rows[0].advisor_id] : []), ...others.rows.map((o) => o.author_id)],
        {
          kind: 'feedback',
          title: `${u.full_name} ${genitive(ms.rows[0]?.name ?? 'үзлэг')} материалд сэтгэгдэл үлдээлээ`,
          body: v.body.slice(0, 140),
          link: `/work/${s.project_id}/${s.milestone_id}`,
        },
        u.id,
      )
      return { ...rows[0], author_name: u.full_name, author_role: u.role }
    })
    res.status(201).json({ comment: row })
  })

  // ---------------------------------------------------------------- рубрикаар үнэлэх (ноорог / илгээх)
  r.put('/projects/:id/milestones/:mid/evaluation', auth, requireRole('advisor', 'head', 'secretary', 'reviewer'), async (req, res) => {
    const projectId = idParam.parse(req.params.id)
    const milestoneId = idParam.parse(req.params.mid)
    const v = evaluationSchema.parse(req.body)
    const u = req.user!
    await asUser(db, req, async (q) => {
      const m = await milestoneOf(q, projectId, milestoneId)
      if (!(await canEvaluate(q, u.id, projectId, milestoneId))) throw forbidden('Та энэ үзлэгийн комисст ороогүй эсвэл төслийн удирдагч биш байна.')
      const e = await q.query<{ id: number; status: string }>(
        `insert into evaluations (project_id, milestone_id, evaluator_id, feedback) values ($1, $2, $3, $4)
         on conflict (project_id, milestone_id, evaluator_id, coalesce(external_evaluator, '')) do update set feedback = excluded.feedback
         returning id, status`,
        [projectId, milestoneId, u.id, v.feedback],
      )
      const evalId = e.rows[0].id
      if (e.rows[0].status === 'submitted' && u.role !== 'secretary') throw forbidden('Илгээсэн үнэлгээг засах боломжгүй. Нарийн бичигт хандана уу.')
      for (const s of v.scores) {
        await q.query(
          `insert into evaluation_scores (evaluation_id, criterion_id, score, comment) values ($1, $2, $3, $4)
           on conflict (evaluation_id, criterion_id) do update set score = excluded.score, comment = excluded.comment`,
          [evalId, s.criterion_id, s.score, s.comment],
        )
      }
      if (v.submit && e.rows[0].status !== 'submitted') {
        await q.query(`update evaluations set status = 'submitted' where id = $1`, [evalId])
        await notify(q, await projectMemberIds(q, projectId), {
          kind: 'grade',
          title: `${m.name}: ${u.full_name} үнэлгээ, feedback өглөө`,
          link: `/work/${projectId}/${milestoneId}`,
        })
      }
    })
    res.status(204).end()
  })

  return r
}

// Тэнхимийн процессын алхмууд (As-Is BPMN, нарийн бичгийн даргын ажлын дараалал):
// ажлын төлөвлөгөө, удирдагчийн тодорхойлолт, урьдчилсан хамгаалалтын шийдвэр, хавтас хувь,
// үзлэг/хамгаалалтын хуваарь, хурлын протокол, гадны гишүүний оноо, дүн тулгах/батлах.
import { Router, type Request } from 'express'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear, assertCanViewProject, genitive, isManager, isStaff, managerIds, notify, projectMemberIds } from '../lib/access.ts'
import { forbidden, HttpError, notFound } from '../lib/errors.ts'
import { idParam } from './schemas.ts'

const text = (max: number) => z.string().trim().max(max, { error: `${max} тэмдэгтээс ихгүй байна.` })

const planSchema = z.object({
  items: z
    .array(
      z.object({
        title: z.string({ error: 'Ажлын нэрийг бичнэ үү.' }).trim().min(2, { error: 'Ажлын нэрийг бичнэ үү.' }).max(300),
        due: z.iso.date({ error: 'Огноо буруу байна.' }).nullable().optional(),
        done: z.boolean().default(false),
      }),
    )
    .max(40, { error: 'Хамгийн ихдээ 40 ажил.' }),
  submit: z.boolean().default(false),
})

async function projectInfo(q: Queryable, id: number) {
  const { rows } = await q.query<{ advisor_id: number | null; title: string; academic_year_id: number; status: string }>(
    `select p.advisor_id, t.title, p.academic_year_id, p.status from projects p join topics t on t.id = p.topic_id where p.id = $1`,
    [id],
  )
  if (!rows[0]) throw notFound('Төсөл олдсонгүй.')
  return rows[0]
}

async function isMember(q: Queryable, projectId: number, userId: number) {
  const { rows } = await q.query(`select 1 from project_members where project_id = $1 and student_id = $2`, [projectId, userId])
  return rows.length > 0
}

const isAdvisorOrManager = (req: Request, advisorId: number | null) => isManager(req.user!.role) || advisorId === req.user!.id

/** A-4: урьдчилсан дүн U = I+II+III+урьдчилсан, p = U / ΣW; p ≥ θ бол «оруулах» санал. Квор хангаагүй үе шат U-д орохгүй. */
export async function preDefenseSuggestion(q: Queryable, projectId: number) {
  const { rows } = await q.query<{ u: number | null; w: number | null; complete: boolean; threshold: number }>(
    `select sum(v.points) filter (where v.status = 'ok') as u,
            sum(v.max_score) as w,
            bool_and(v.status = 'ok') as complete,
            y.admit_threshold as threshold
       from v_milestone_scores v join projects p on p.id = v.project_id join academic_years y on y.id = p.academic_year_id
      where v.project_id = $1 and v.code in ('insp1', 'insp2', 'insp3', 'pre_defense')
      group by y.admit_threshold`,
    [projectId],
  )
  const r = rows[0]
  if (!r || !r.w) return null
  const u = Number(r.u ?? 0)
  const p = u / Number(r.w)
  return {
    u: Math.round(u * 100) / 100,
    w: Number(r.w),
    p: Math.round(p * 1000) / 1000,
    threshold: Number(r.threshold),
    complete: r.complete,
    suggestion: (p >= Number(r.threshold) ? 'passed' : 'failed') as 'passed' | 'failed',
  }
}

/** A-6: шүүмжлэгч хуваарилах санал — удирдагчийг хасаж, ачаалал хамгийн багатайд, сонголт цөөн төслийг эхэлж */
export async function reviewerSuggestions(q: Queryable, yearId: number) {
  const projects = (
    await q.query<{ id: number; title: string; advisor_id: number | null; thesis_type: string }>(
      `select p.id, t.title, p.advisor_id, t.thesis_type from projects p join topics t on t.id = p.topic_id
        where p.academic_year_id = $1 and p.status = 'approved' and p.pre_defense_result = 'passed'
          and not exists (select 1 from reviews r where r.project_id = p.id)
        order by p.id`,
      [yearId],
    )
  ).rows
  const teachers = (
    await q.query<{ id: number; full_name: string; load: number; types: string[] }>(
      `select u.id, u.full_name,
              (select count(*)::int from reviews r join projects p on p.id = r.project_id where r.reviewer_id = u.id and p.academic_year_id = $1) as load,
              coalesce((select array_agg(distinct t.thesis_type) from projects p join topics t on t.id = p.topic_id where p.advisor_id = u.id), '{}') as types
         from users u where u.role in ('advisor', 'head') and u.is_active order by u.full_name`,
      [yearId],
    )
  ).rows
  const load = new Map(teachers.map((t) => [t.id, t.load]))
  const candidates = (p: (typeof projects)[number]) => teachers.filter((t) => t.id !== p.advisor_id)
  const ordered = [...projects].sort((a, b) => candidates(a).length - candidates(b).length)
  const out: { project_id: number; title: string; reviewer_id: number; reviewer_name: string; load_after: number }[] = []
  for (const p of ordered) {
    const pick = candidates(p).sort(
      (a, b) =>
        (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) ||
        Number(b.types.includes(p.thesis_type)) - Number(a.types.includes(p.thesis_type)) ||
        a.full_name.localeCompare(b.full_name, 'mn'),
    )[0]
    if (!pick) continue
    load.set(pick.id, (load.get(pick.id) ?? 0) + 1)
    out.push({ project_id: p.id, title: p.title, reviewer_id: pick.id, reviewer_name: pick.full_name, load_after: load.get(pick.id)! })
  }
  return out
}

export function processRouter(db: Database, config: Config): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)
  const managers = requireRole('head', 'secretary')

  // ---------------------------------------------------------------- ажлын төлөвлөгөө
  r.get('/projects/:id/plan', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const plan = await asUser(db, req, async (q) => {
      await assertCanViewProject(q, req, id)
      return (await q.query(`select * from project_plans where project_id = $1`, [id])).rows[0] ?? null
    })
    res.json({ plan })
  })

  r.put('/projects/:id/plan', auth, requireRole('student'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = planSchema.parse(req.body)
    const plan = await asUser(db, req, async (q) => {
      if (!(await isMember(q, id, req.user!.id))) throw forbidden('Зөвхөн төслийн гишүүн төлөвлөгөө оруулна.')
      const p = await projectInfo(q, id)
      if (p.status !== 'approved') throw new HttpError(409, 'state', 'Сэдэв батлагдсаны дараа төлөвлөгөө оруулна.')
      const status = v.submit ? 'submitted' : 'draft'
      const { rows } = await q.query(
        `insert into project_plans (project_id, items, status, submitted_at) values ($1, $2::jsonb, $3, case when $3 = 'submitted' then now() end)
         on conflict (project_id) do update set items = excluded.items, status = excluded.status,
           submitted_at = coalesce(excluded.submitted_at, project_plans.submitted_at), advisor_comment = case when excluded.status = 'submitted' then null else project_plans.advisor_comment end
         returning *`,
        [id, JSON.stringify(v.items), status],
      )
      if (v.submit && p.advisor_id) {
        await notify(q, [p.advisor_id], { kind: 'plan', title: `«${p.title}» төслийн ажлын төлөвлөгөө батлуулахаар ирлээ`, link: `/projects/${id}` }, req.user!.id)
      }
      return rows[0]
    })
    res.json({ plan })
  })

  r.post('/projects/:id/plan/decision', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = z
      .object({ decision: z.enum(['approved', 'returned']), comment: text(2000).optional() })
      .refine((x) => x.decision === 'approved' || (x.comment ?? '').length > 0, { error: 'Буцаах үед тайлбар бичнэ.', path: ['comment'] })
      .parse(req.body)
    await asUser(db, req, async (q) => {
      const p = await projectInfo(q, id)
      if (!isAdvisorOrManager(req, p.advisor_id)) throw forbidden('Төлөвлөгөөг удирдагч багш батална.')
      const { rows } = await q.query(
        `update project_plans set status = $2, advisor_comment = $3, decided_at = now() where project_id = $1 and status = 'submitted' returning project_id`,
        [id, v.decision, v.comment ?? null],
      )
      if (!rows[0]) throw new HttpError(409, 'state', 'Батлуулахаар илгээсэн төлөвлөгөө алга.')
      await notify(q, await projectMemberIds(q, id), {
        kind: 'plan',
        title: v.decision === 'approved' ? 'Ажлын төлөвлөгөө тань батлагдлаа' : 'Ажлын төлөвлөгөөгөө засна уу',
        body: v.comment ?? '',
        link: '/my-thesis',
      }, req.user!.id)
    })
    res.status(204).end()
  })

  // ---------------------------------------------------------------- удирдагчийн тодорхойлолт
  r.put('/projects/:id/reference', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = z.object({ text: text(8000) }).parse(req.body)
    await asUser(db, req, async (q) => {
      const p = await projectInfo(q, id)
      if (!isAdvisorOrManager(req, p.advisor_id)) throw forbidden('Тодорхойлолтыг удирдагч багш бичнэ.')
      await q.query(`update projects set advisor_reference = $2, advisor_reference_at = case when $2 = '' then null else now() end where id = $1`, [id, v.text])
    })
    res.status(204).end()
  })

  // ---------------------------------------------------------------- урьдчилсан хамгаалалтын шийдвэр
  r.post('/projects/:id/pre-defense', auth, managers, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = z
      .object({ result: z.enum(['passed', 'failed']).nullable(), note: text(2000).optional() })
      .refine((x) => x.result !== 'failed' || (x.note ?? '').length > 0, { error: 'Тэнцээгүй бол шалтгааныг бичнэ.', path: ['note'] })
      .parse(req.body)
    await asUser(db, req, async (q) => {
      const p = await projectInfo(q, id)
      const s = await preDefenseSuggestion(q, id)
      // Системийн саналаас өөр шийдвэрт тайлбар заавал (AC-14). Оноо бүрэн бус бол санал зөвхөн чиглүүлэх тул шаардахгүй.
      if (v.result && s?.complete && v.result !== s.suggestion && !(v.note ?? '').trim()) {
        throw new HttpError(400, 'validation', 'Системийн саналаас өөр шийдвэр гаргах бол тайлбар бичнэ үү.', { note: 'Тайлбар заавал.' })
      }
      await q.query(
        `update projects set pre_defense_result = $2, pre_defense_note = $3, pre_defense_suggestion = $4,
                pre_defense_decided_at = case when $2::text is null then null else now() end where id = $1`,
        [id, v.result, v.note ?? null, v.result ? (s?.suggestion ?? null) : null],
      )
      if (v.result) {
        await notify(q, [...(await projectMemberIds(q, id)), ...(p.advisor_id ? [p.advisor_id] : [])], {
          kind: 'pre_defense',
          title: v.result === 'passed' ? 'Урьдчилсан хамгаалалтад тэнцлээ' : 'Урьдчилсан хамгаалалтад тэнцээгүй тул төгсөлт хойшиллоо',
          body: v.note ?? '',
          link: `/projects/${id}`,
        }, req.user!.id)
      }
    })
    res.status(204).end()
  })

  r.get('/projects/:id/pre-defense/suggestion', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const data = await asUser(db, req, async (q) => {
      const p = await projectInfo(q, id)
      if (!isAdvisorOrManager(req, p.advisor_id)) throw forbidden()
      return preDefenseSuggestion(q, id)
    })
    res.json({ suggestion: data })
  })

  // ---------------------------------------------------------------- шүүмжлэгч хуваарилах санал (A-6)
  r.get('/reviews/suggestions', auth, managers, async (req, res) => {
    const rows = await asUser(db, req, async (q) => reviewerSuggestions(q, (await activeYear(q)).id))
    res.json({ rows })
  })

  r.post('/reviews/assign', auth, managers, async (req, res) => {
    const v = z
      .object({ items: z.array(z.object({ project_id: z.number().int().positive(), reviewer_id: z.number().int().positive() })).min(1).max(200) })
      .parse(req.body)
    const n = await asUser(db, req, async (q) => {
      const y = await activeYear(q)
      const final = await q.query<{ due_date: string | null }>(
        `select (due_date - review_days_before)::text as due_date from milestones m join academic_years y on y.id = m.academic_year_id
          where m.academic_year_id = $1 and m.code = 'final_defense'`,
        [y.id],
      )
      const due = final.rows[0]?.due_date ?? null
      for (const it of v.items) {
        await q.query(`insert into reviews (project_id, reviewer_id, assigned_by, due_date) values ($1, $2, $3, $4)`, [it.project_id, it.reviewer_id, req.user!.id, due])
        const p = await projectInfo(q, it.project_id)
        await notify(q, [it.reviewer_id], {
          kind: 'review',
          title: `Таныг «${p.title}» сэдэвт шүүмж бичихээр томиллоо${due ? ` (хугацаа ${due})` : ''}`,
          link: `/reviews`,
        }, req.user!.id)
      }
      return v.items.length
    })
    res.json({ assigned: n })
  })

  // ---------------------------------------------------------------- хавтас хувь хүлээн авах
  r.post('/projects/:id/hardcopy', auth, managers, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = z.object({ received: z.boolean(), note: text(1000).optional() }).parse(req.body)
    await asUser(db, req, async (q) => {
      await projectInfo(q, id)
      await q.query(`update projects set hardcopy_received_at = case when $2 then now() end, hardcopy_note = $3 where id = $1`, [id, v.received, v.note ?? null])
    })
    res.status(204).end()
  })

  // ---------------------------------------------------------------- хуваарь (үзлэг, хамгаалалт)
  r.get('/milestones/:id/schedule', auth, async (req, res) => {
    const mid = idParam.parse(req.params.id)
    const u = req.user!
    const data = await asUser(db, req, async (q) => {
      const m = await q.query(`select id, code, name, due_date, room from milestones where id = $1`, [mid])
      if (!m.rows[0]) throw notFound('Үе шат олдсонгүй.')
      const committee = await q.query(
        `select u.id, u.full_name, c.role from committee_members c join users u on u.id = c.user_id where c.milestone_id = $1 order by c.role, u.full_name`,
        [mid],
      )
      const rows = await q.query(
        `select p.id as project_id, t.title, adv.full_name as advisor_name, p.pre_defense_result,
                (select string_agg(su.full_name, ', ' order by pm.is_leader desc) from project_members pm join users su on su.id = pm.student_id where pm.project_id = p.id) as members,
                s.starts_at, s.ends_at, s.room
           from projects p join milestones ms on ms.id = $1 and ms.academic_year_id = p.academic_year_id
           join topics t on t.id = p.topic_id left join users adv on adv.id = p.advisor_id
           left join schedule_slots s on s.project_id = p.id and s.milestone_id = $1
          where p.status = 'approved' and can_view_project(p.id, $2, $3)
          order by s.starts_at nulls last, t.title`,
        [mid, u.id, u.role],
      )
      // A-4: урьдчилсан хамгаалалтын хуудсанд систем санал (p = U / ΣW ≥ θ) харуулна
      if ((m.rows[0] as { code: string }).code === 'pre_defense' && (u.role === 'head' || u.role === 'secretary' || u.role === 'advisor')) {
        for (const row of rows.rows as { project_id: number; suggestion?: unknown }[]) row.suggestion = await preDefenseSuggestion(q, row.project_id)
      }
      return { milestone: m.rows[0], committee: committee.rows, rows: rows.rows }
    })
    res.json(data)
  })

  r.put('/milestones/:id/schedule', auth, managers, async (req, res) => {
    const mid = idParam.parse(req.params.id)
    const v = z
      .object({
        slots: z.array(
          z.object({
            project_id: z.number().int().positive(),
            starts_at: z.iso.datetime({ offset: true, error: 'Цаг буруу байна.' }).nullable(),
            ends_at: z.iso.datetime({ offset: true, error: 'Цаг буруу байна.' }).nullable(),
            room: text(60).nullable().optional(),
          }),
        ),
        notify: z.boolean().default(false),
      })
      .parse(req.body)
    // Нэг өрөөнд давхцсан цаг байвал хадгалахгүй
    const timed = v.slots.filter((s) => s.starts_at && s.ends_at)
    for (const s of timed) {
      if (new Date(s.starts_at!) >= new Date(s.ends_at!)) throw new HttpError(400, 'validation', 'Дуусах цаг эхлэхээс хойш байна.')
    }
    for (let i = 0; i < timed.length; i++) {
      for (let j = i + 1; j < timed.length; j++) {
        const a = timed[i]
        const b = timed[j]
        if ((a.room ?? '') === (b.room ?? '') && new Date(a.starts_at!) < new Date(b.ends_at!) && new Date(b.starts_at!) < new Date(a.ends_at!)) {
          throw new HttpError(409, 'overlap', `Нэг өрөөнд (${a.room || 'өрөөгүй'}) хоёр төслийн цаг давхцаж байна.`)
        }
      }
    }
    await asUser(db, req, async (q) => {
      const m = await q.query<{ name: string }>(`select name from milestones where id = $1`, [mid])
      if (!m.rows[0]) throw notFound('Үе шат олдсонгүй.')
      for (const s of v.slots) {
        if (!s.starts_at || !s.ends_at) {
          await q.query(`delete from schedule_slots where milestone_id = $1 and project_id = $2`, [mid, s.project_id])
          continue
        }
        await q.query(
          `insert into schedule_slots (milestone_id, project_id, starts_at, ends_at, room) values ($1, $2, $3, $4, $5)
           on conflict (milestone_id, project_id) do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at, room = excluded.room`,
          [mid, s.project_id, s.starts_at, s.ends_at, s.room ?? null],
        )
        if (v.notify) {
          const when = new Date(s.starts_at).toLocaleString('mn-MN', { timeZone: 'Asia/Ulaanbaatar', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
          await notify(q, await projectMemberIds(q, s.project_id), {
            kind: 'schedule',
            title: `${genitive(m.rows[0].name)} цаг: ${when}${s.room ? `, ${s.room}` : ''}`,
            link: '/my-thesis',
          })
        }
      }
    })
    res.status(204).end()
  })

  // ---------------------------------------------------------------- хурлын протокол
  async function canWriteProtocol(q: Queryable, req: Request, projectId: number, milestoneId: number) {
    if (isManager(req.user!.role)) return true
    const { rows } = await q.query(
      `select 1 from projects where id = $1 and advisor_id = $3
       union all select 1 from committee_members where milestone_id = $2 and user_id = $3`,
      [projectId, milestoneId, req.user!.id],
    )
    return rows.length > 0
  }

  r.get('/projects/:id/milestones/:mid/protocol', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const mid = idParam.parse(req.params.mid)
    if (!isStaff(req.user!.role)) throw forbidden('Хурлын тэмдэглэлийг багш нар, тэнхим харна.')
    const rows = await asUser(db, req, async (q) => {
      await assertCanViewProject(q, req, id)
      return (
        await q.query(
          `select n.id, n.note, n.created_at, u.full_name as author_name from protocol_notes n join users u on u.id = n.author_id
            where n.project_id = $1 and n.milestone_id = $2 order by n.created_at`,
          [id, mid],
        )
      ).rows
    })
    res.json({ notes: rows })
  })

  r.post('/projects/:id/milestones/:mid/protocol', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const mid = idParam.parse(req.params.mid)
    const v = z.object({ note: z.string().trim().min(1, { error: 'Тэмдэглэлээ бичнэ үү.' }).max(8000) }).parse(req.body)
    const row = await asUser(db, req, async (q) => {
      if (!(await canWriteProtocol(q, req, id, mid))) throw forbidden('Комиссын гишүүн, удирдагч эсвэл тэнхим тэмдэглэл хөтөлнө.')
      return (
        await q.query(
          `insert into protocol_notes (project_id, milestone_id, author_id, note) values ($1, $2, $3, $4) returning id, note, created_at`,
          [id, mid, req.user!.id, v.note],
        )
      ).rows[0]
    })
    res.status(201).json({ note: { ...row, author_name: req.user!.full_name } })
  })

  // ---------------------------------------------------------------- гадны гишүүний оноо (нарийн бичиг оруулна)
  r.put('/projects/:id/milestones/:mid/external', auth, requireRole('secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const mid = idParam.parse(req.params.mid)
    const v = z
      .object({
        external_evaluator: z.string({ error: 'Гишүүний нэрийг бичнэ үү.' }).trim().min(2, { error: 'Гишүүний нэрийг бичнэ үү.' }).max(120),
        scores: z.array(z.object({ criterion_id: z.number().int().positive(), score: z.number().min(0).multipleOf(0.5, { error: 'Оноо 0.5-ын алхамтай.' }) })).default([]),
        feedback: text(8000).default(''),
        submit: z.boolean().default(false),
      })
      .parse(req.body)
    await asUser(db, req, async (q) => {
      const e = await q.query<{ id: number }>(
        `insert into evaluations (project_id, milestone_id, evaluator_id, external_evaluator, feedback) values ($1, $2, $3, $4, $5)
         on conflict (project_id, milestone_id, evaluator_id, coalesce(external_evaluator, '')) do update set feedback = excluded.feedback
         returning id`,
        [id, mid, req.user!.id, v.external_evaluator, v.feedback],
      )
      for (const s of v.scores) {
        await q.query(
          `insert into evaluation_scores (evaluation_id, criterion_id, score) values ($1, $2, $3)
           on conflict (evaluation_id, criterion_id) do update set score = excluded.score`,
          [e.rows[0].id, s.criterion_id, s.score],
        )
      }
      if (v.submit) await q.query(`update evaluations set status = 'submitted' where id = $1 and status = 'draft'`, [e.rows[0].id])
    })
    res.status(204).end()
  })

  // ---------------------------------------------------------------- дүн тулгах, батлах
  r.post('/gradebook/check', auth, requireRole('secretary'), async (req, res) => {
    await asUser(db, req, async (q) => {
      const y = await activeYear(q)
      const { rows } = await q.query(
        `update academic_years set grades_status = 'checked', grades_checked_at = now(), grades_checked_by = $2 where id = $1 and grades_status = 'open' returning id`,
        [y.id, req.user!.id],
      )
      if (!rows[0]) throw new HttpError(409, 'state', 'Дүн аль хэдийн тулгагдсан эсвэл батлагдсан байна.')
      const heads = await q.query<{ id: number }>(`select id from users where role = 'head' and is_active`)
      await notify(q, heads.rows.map((h) => h.id), { kind: 'grades', title: 'Нарийн бичиг дүнг тулгаж шалгалаа. Батлах хүлээгдэж байна.', link: '/gradebook' }, req.user!.id)
    })
    res.status(204).end()
  })

  r.post('/gradebook/approve', auth, requireRole('head'), async (req, res) => {
    await asUser(db, req, async (q) => {
      const y = await activeYear(q)
      const { rows } = await q.query(
        `update academic_years set grades_status = 'approved', grades_approved_at = now(), grades_approved_by = $2 where id = $1 and grades_status = 'checked' returning id`,
        [y.id, req.user!.id],
      )
      if (!rows[0]) throw new HttpError(409, 'state', 'Эхлээд нарийн бичиг дүнг тулгаж шалгана.')
      const students = await q.query<{ student_id: number; final_score: number | null; letter: string | null; postponed: boolean }>(
        `select student_id, final_score, letter, postponed from v_student_grades where academic_year_id = $1`,
        [y.id],
      )
      for (const s of students.rows) {
        if (s.postponed) continue
        await notify(q, [s.student_id], {
          kind: 'grades',
          title: s.final_score === null ? 'Дипломын дүн батлагдлаа (зарим үе шат дутуу)' : `Дипломын дүн батлагдлаа: ${s.final_score} оноо, ${s.letter}`,
          link: '/my-thesis',
        })
      }
      await notify(q, await managerIds(q), { kind: 'grades', title: 'Тэнхимийн эрхлэгч дипломын дүнг батлав', link: '/gradebook' }, req.user!.id)
    })
    res.status(204).end()
  })

  // Түгжээ тайлах: зөвхөн эрхлэгч, шалтгаантай, аудитад бичигдэнэ (FR-DUN-04, AC-20)
  r.post('/gradebook/reopen', auth, requireRole('head'), async (req, res) => {
    const { reason } = z.object({ reason: z.string().trim().min(5, { error: 'Түгжээ тайлах шалтгааныг бичнэ үү.' }).max(1000) }).parse(req.body ?? {})
    await asUser(db, req, async (q) => {
      const y = await activeYear(q)
      const old = await q.query<{ grades_status: string }>(`select grades_status from academic_years where id = $1`, [y.id])
      await q.query(
        `update academic_years set grades_status = 'open', grades_checked_at = null, grades_checked_by = null, grades_approved_at = null, grades_approved_by = null where id = $1`,
        [y.id],
      )
      await q.query(
        `insert into audit_log (actor_id, table_name, row_key, action, old_data, new_data) values ($1, 'academic_years', $2, 'UPDATE', $3, $4)`,
        [req.user!.id, String(y.id), JSON.stringify({ grades_status: old.rows[0]?.grades_status }), JSON.stringify({ grades_status: 'open', reason })],
      )
      await notify(q, await managerIds(q), { kind: 'grades', title: 'Эрхлэгч дүнгийн түгжээг тайлав', body: reason, link: '/gradebook' }, req.user!.id)
    })
    res.status(204).end()
  })

  return r
}

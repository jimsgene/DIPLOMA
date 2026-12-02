// Excel-ийн оронд: шалгуур тус бүрийн дүнгийн хүснэгт, статистикийн самбар, жинхэнэ .xlsx экспорт
import { Router, type Request } from 'express'
import ExcelJS from 'exceljs'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear } from '../lib/access.ts'

interface MilestoneRow {
  id: number
  code: string
  name: string
  sort_order: number
  max_score: number
}

interface CriteriaSheet {
  milestone: MilestoneRow
  criteria: { id: number; name: string; max_score: number; thesis_type: string }[]
  rows: {
    project_id: number
    title: string
    members: string
    student_codes: string
    evaluator_name: string
    status: string
    scores: Record<string, number>
    total: number | null
    feedback: string
    submitted_at: string | null
    ai_percent: number | null
  }[]
}

async function milestonesOf(q: Queryable, yearId: number) {
  return (await q.query<MilestoneRow>(`select id, code, name, sort_order, max_score from milestones where academic_year_id = $1 order by sort_order`, [yearId])).rows
}

/** Нэг үзлэгийн шалгуур тус бүрийн оноо: мөр = төсөл × үнэлэгч (тэнхимийн Excel-ийн «багш бүрийн оноо» хуудас). */
async function criteriaSheet(q: Queryable, req: Request, m: MilestoneRow): Promise<CriteriaSheet> {
  const u = req.user!
  const criteria = (
    await q.query<{ id: number; name: string; max_score: number; thesis_type: string }>(
      `select id, name, max_score, thesis_type from criteria where milestone_id = $1 order by thesis_type, sort_order`,
      [m.id],
    )
  ).rows
  const rows = (
    await q.query<CriteriaSheet['rows'][number]>(
      `select p.id as project_id, t.title,
              (select string_agg(su.full_name, ', ' order by pm.is_leader desc) from project_members pm join users su on su.id = pm.student_id where pm.project_id = p.id) as members,
              (select string_agg(su.student_code, ', ' order by pm.is_leader desc) from project_members pm join users su on su.id = pm.student_id where pm.project_id = p.id) as student_codes,
              ev.full_name as evaluator_name, e.status, e.feedback, e.submitted_at,
              coalesce((select json_object_agg(s.criterion_id, s.score) from evaluation_scores s where s.evaluation_id = e.id), '{}'::json) as scores,
              (select sum(s.score) from evaluation_scores s where s.evaluation_id = e.id) as total,
              (select a.overall_percent from submissions sb join v_ai_best a on a.submission_id = sb.id
                where sb.project_id = p.id and sb.milestone_id = $1 order by sb.version desc limit 1) as ai_percent
         from evaluations e
         join projects p on p.id = e.project_id
         join topics t on t.id = p.topic_id
         join users ev on ev.id = e.evaluator_id
        where e.milestone_id = $1 and can_view_project(p.id, $2, $3)
        order by t.title, ev.full_name`,
      [m.id, u.id, u.role],
    )
  ).rows
  return { milestone: m, criteria, rows }
}

async function stats(q: Queryable, req: Request, yearId: number) {
  const u = req.user!
  const visible = `p.academic_year_id = $1 and p.status = 'approved' and can_view_project(p.id, $2, $3)`
  const params = [yearId, u.id, u.role]
  const milestones = (
    await q.query(
      `select m.id, m.name, m.code, m.sort_order, m.max_score,
              count(distinct p.id)::int as project_count,
              count(distinct s.project_id)::int as submitted_count,
              count(distinct s.project_id) filter (where s.created_at::date > m.due_date)::int as late_count,
              count(distinct v.project_id) filter (where v.points is not null)::int as graded_count,
              round(avg(v.points), 2) as avg_points,
              min(v.points) as min_points,
              max(v.points) as max_points,
              round(avg(a.overall_percent), 1) as avg_ai_percent
         from milestones m
         left join projects p on p.academic_year_id = m.academic_year_id and ${visible.replace('p.academic_year_id = $1 and ', '')}
         left join submissions s on s.project_id = p.id and s.milestone_id = m.id
         left join v_ai_best a on a.submission_id = s.id and a.status = 'done'
         left join v_milestone_scores v on v.project_id = p.id and v.milestone_id = m.id
        where m.academic_year_id = $1
        group by m.id order by m.sort_order`,
      params,
    )
  ).rows
  // Одоогоор дүгнэгдсэн үе шатуудын дээд оноонд эзлэх хувь (явцын үнэлгээ)
  const progress = (
    await q.query(
      `select p.id as project_id, t.title, adv.full_name as advisor_name,
              (select string_agg(su.full_name, ', ') from project_members pm join users su on su.id = pm.student_id where pm.project_id = p.id) as members,
              sum(v.points) as earned, sum(v.max_score) filter (where v.points is not null) as graded_max
         from projects p join topics t on t.id = p.topic_id left join users adv on adv.id = p.advisor_id
         join v_milestone_scores v on v.project_id = p.id
        where ${visible}
        group by p.id, t.title, adv.full_name`,
      params,
    )
  ).rows
  const evaluators = (
    await q.query(
      `select ev.full_name as evaluator_name, count(*)::int as evaluation_count,
              round(avg(et.total / nullif(et.max_total, 0)) * 100, 1) as avg_percent
         from v_evaluator_totals et
         join projects p on p.id = et.project_id
         join users ev on ev.id = et.evaluator_id
        where ${visible}
        group by ev.full_name order by ev.full_name`,
      params,
    )
  ).rows
  // AI нийцэл ба багшийн онооны харьцаа (төсөл × үзлэг)
  const aiVsTeacher = (
    await q.query(
      `select p.id as project_id, t.title, v.name as milestone_name,
              (select a.overall_percent from submissions sb join v_ai_best a on a.submission_id = sb.id
                where sb.project_id = p.id and sb.milestone_id = v.milestone_id and a.status = 'done' order by sb.version desc limit 1) as ai_percent,
              round(v.points / v.max_score * 100, 1) as teacher_percent
         from v_milestone_scores v join projects p on p.id = v.project_id join topics t on t.id = p.topic_id
        where ${visible} and v.points is not null and v.code <> 'review'`,
      params,
    )
  ).rows.filter((r) => (r as { ai_percent: number | null }).ai_percent !== null)
  return { milestones, progress, evaluators, ai_vs_teacher: aiVsTeacher }
}

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF10172E' } }
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' } }

function styleSheet(ws: ExcelJS.Worksheet, widths: number[]) {
  ws.getRow(1).eachCell((c) => {
    c.fill = HEADER_FILL
    c.font = HEADER_FONT
    c.alignment = { vertical: 'middle', wrapText: true }
  })
  ws.getRow(1).height = 32
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w))
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: widths.length } }
}

const sheetName = (s: string) => s.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)

/** Үсгэн үнэлгээ (тэнхимийн журам өөр бол энд засна) */
export function letterGrade(total: number | null): string {
  if (total === null) return ''
  if (total >= 90) return 'A'
  if (total >= 80) return 'B'
  if (total >= 70) return 'C'
  if (total >= 60) return 'D'
  return 'F'
}

/** Багш бүрийн оролцоо: үе шат тус бүрт илгээсэн үнэлгээ, шүүмж, комиссын гишүүнчлэл (цагийн тооцоонд) */
async function workload(q: Queryable, yearId: number) {
  const milestones = await milestonesOf(q, yearId)
  const rows = (
    await q.query<{ teacher_id: number; full_name: string; position: string | null; milestone_id: number; evaluations: number; committee: boolean }>(
      `select u.id as teacher_id, u.full_name, u.position, m.id as milestone_id,
              (select count(*)::int from evaluations e where e.evaluator_id = u.id and e.milestone_id = m.id and e.status = 'submitted' and e.external_evaluator is null) as evaluations,
              exists (select 1 from committee_members c where c.milestone_id = m.id and c.user_id = u.id) as committee
         from users u cross join milestones m
        where m.academic_year_id = $1 and u.role in ('advisor', 'head') and u.is_active
        order by u.full_name, m.sort_order`,
      [yearId],
    )
  ).rows
  const reviews = (
    await q.query<{ reviewer_id: number; n: number }>(
      `select r.reviewer_id, count(*)::int n from reviews r join projects p on p.id = r.project_id
        where p.academic_year_id = $1 and r.status = 'submitted' group by r.reviewer_id`,
      [yearId],
    )
  ).rows
  const advised = (
    await q.query<{ advisor_id: number; n: number }>(
      `select advisor_id, count(*)::int n from projects where academic_year_id = $1 and status = 'approved' and advisor_id is not null group by advisor_id`,
      [yearId],
    )
  ).rows
  const byTeacher = new Map<number, { teacher_id: number; full_name: string; position: string | null; advised: number; reviews: number; stages: Record<string, { evaluations: number; committee: boolean }>; total: number }>()
  for (const r of rows) {
    const t = byTeacher.get(r.teacher_id) ?? {
      teacher_id: r.teacher_id,
      full_name: r.full_name,
      position: r.position,
      advised: advised.find((a) => a.advisor_id === r.teacher_id)?.n ?? 0,
      reviews: reviews.find((a) => a.reviewer_id === r.teacher_id)?.n ?? 0,
      stages: {},
      total: 0,
    }
    t.stages[String(r.milestone_id)] = { evaluations: r.evaluations, committee: r.committee }
    t.total += r.evaluations
    byTeacher.set(r.teacher_id, t)
  }
  return { milestones, teachers: [...byTeacher.values()] }
}

export function reportsRouter(db: Database, config: Config): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)
  const teachers = requireRole('advisor', 'head', 'secretary')

  r.get('/gradebook/criteria', auth, teachers, async (req, res) => {
    const milestoneId = z.coerce.number().int().positive().parse(req.query.milestone_id)
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const m = (await milestonesOf(q, year.id)).find((x) => x.id === milestoneId)
      if (!m) return { milestone: null, criteria: [], rows: [] }
      return criteriaSheet(q, req, m)
    })
    res.json(data)
  })

  r.get('/gradebook/stats', auth, teachers, async (req, res) => {
    const data = await asUser(db, req, async (q) => stats(q, req, (await activeYear(q)).id))
    res.json(data)
  })

  r.get('/gradebook/workload', auth, requireRole('head', 'secretary'), async (req, res) => {
    const data = await asUser(db, req, async (q) => workload(q, (await activeYear(q)).id))
    res.json(data)
  })

  // Сургалтын албанд өгөх эцсийн дүнгийн тайлан (нарийн бичгийн ажил 19)
  r.get('/gradebook/registrar.xlsx', auth, requireRole('head', 'secretary'), async (req, res) => {
    const wb = new ExcelJS.Workbook()
    wb.creator = 'ДТЯУС'
    const yearName = await asUser(db, req, async (q) => {
      const y = (
        await q.query<{ id: number; name: string; semester: number; grades_status: string; grades_approved_at: string | null; approver: string | null }>(
          `select y.id, y.name, y.semester, y.grades_status, y.grades_approved_at, u.full_name as approver
             from academic_years y left join users u on u.id = y.grades_approved_by where y.is_active limit 1`,
        )
      ).rows[0]
      const rows = (
        await q.query<{ student_code: string; full_name: string; title: string; type: string; advisor: string | null; total: number | null; pre: string | null; hardcopy: string | null }>(
          `select su.student_code, su.full_name, t.title, tt.name as type, adv.full_name as advisor, pt.total_points as total,
                  p.pre_defense_result as pre, p.hardcopy_received_at::text as hardcopy
             from project_members m join users su on su.id = m.student_id
             join projects p on p.id = m.project_id join topics t on t.id = p.topic_id join thesis_types tt on tt.code = t.thesis_type
             left join users adv on adv.id = p.advisor_id left join v_project_totals pt on pt.project_id = p.id
            where p.academic_year_id = $1 and p.status = 'approved'
            order by su.full_name`,
          [y.id],
        )
      ).rows
      const ws = wb.addWorksheet('Дипломын дүн')
      ws.addRow([`СЭЗИС, МСМ-ийн тэнхим · ${y.name} оны ${y.semester === 1 ? 'өвлийн' : 'хаврын'} төгсөлт · Дипломын төслийн дүн`])
      ws.addRow([y.grades_status === 'approved' ? `Батласан: ${y.approver ?? ''}, ${String(y.grades_approved_at).slice(0, 10)}` : 'Төлөв: эрхлэгч хараахан батлаагүй (ноорог)'])
      ws.addRow([])
      const header = ws.addRow(['№', 'Оюутны код', 'Овог, нэр', 'Сэдэв', 'Төрөл', 'Удирдагч', 'Нийт оноо', 'Үнэлгээ', 'Урьдчилсан хамгаалалт', 'Хавтас хувь'])
      header.eachCell((c) => {
        c.fill = HEADER_FILL
        c.font = HEADER_FONT
        c.alignment = { vertical: 'middle', wrapText: true }
      })
      rows.forEach((r, i) =>
        ws.addRow([i + 1, r.student_code, r.full_name, r.title, r.type, r.advisor ?? '', r.total ?? 0, r.pre === 'failed' ? 'F' : letterGrade(r.total), r.pre === 'passed' ? 'Тэнцсэн' : r.pre === 'failed' ? 'Тэнцээгүй (хойшилсон)' : '', r.hardcopy ? 'Хүлээн авсан' : '']),
      )
      ;[5, 14, 24, 48, 22, 20, 10, 9, 20, 13].forEach((w, i) => (ws.getColumn(i + 1).width = w))
      ws.getRow(1).font = { bold: true, size: 13 }
      return y.name
    })
    const buffer = await wb.xlsx.writeBuffer()
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`Дипломын дүн ${yearName} (сургалтын алба).xlsx`)}`)
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(Buffer.from(buffer as ArrayBuffer))
  })

  r.get('/gradebook/export.xlsx', auth, teachers, async (req, res) => {
    const u = req.user!
    const wb = new ExcelJS.Workbook()
    wb.creator = 'ДТЯУС'
    wb.created = new Date()
    const yearName = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const ms = await milestonesOf(q, year.id)
      const projects = (
        await q.query<{ id: number; title: string; thesis_type_name: string; advisor_name: string | null; total_points: number | null }>(
          `select p.id, t.title, tt.name as thesis_type_name, adv.full_name as advisor_name, pt.total_points
             from projects p join topics t on t.id = p.topic_id join thesis_types tt on tt.code = t.thesis_type
             left join users adv on adv.id = p.advisor_id left join v_project_totals pt on pt.project_id = p.id
            where p.academic_year_id = $1 and p.status = 'approved' and can_view_project(p.id, $2, $3) order by t.title`,
          [year.id, u.id, u.role],
        )
      ).rows
      const members = (
        await q.query<{ project_id: number; full_name: string; student_code: string }>(
          `select pm.project_id, su.full_name, su.student_code from project_members pm join users su on su.id = pm.student_id
            where pm.academic_year_id = $1 order by pm.is_leader desc, su.full_name`,
          [year.id],
        )
      ).rows
      const scores = (
        await q.query<{ project_id: number; milestone_id: number; points: number | null }>(
          `select v.project_id, v.milestone_id, v.points from v_milestone_scores v join projects p on p.id = v.project_id where p.academic_year_id = $1`,
          [year.id],
        )
      ).rows
      const pts = new Map(scores.map((s) => [`${s.project_id}:${s.milestone_id}`, s.points]))

      // 1. Нэгтгэл — оюутан бүр нэг мөр
      const sum = wb.addWorksheet('Нэгтгэл')
      sum.addRow(['Оюутны код', 'Овог, нэр', 'Сэдэв', 'Төрөл', 'Удирдагч', ...ms.map((m) => `${m.name} (${m.max_score})`), 'Нийт (100)'])
      for (const p of projects) {
        for (const m of members.filter((x) => x.project_id === p.id)) {
          sum.addRow([m.student_code, m.full_name, p.title, p.thesis_type_name, p.advisor_name ?? '', ...ms.map((x) => pts.get(`${p.id}:${x.id}`) ?? null), p.total_points ?? 0])
        }
      }
      styleSheet(sum, [14, 22, 48, 22, 20, ...ms.map(() => 13), 12])
      sum.getColumn(6 + ms.length).font = { bold: true }

      // 2. Үзлэг бүрийн шалгуурын оноо (үнэлэгч тус бүр)
      for (const m of ms.filter((x) => x.code !== 'review')) {
        const sheet = await criteriaSheet(q, req, m)
        const crit = sheet.criteria
        const ws = wb.addWorksheet(sheetName(m.name))
        ws.addRow(['Оюутны код', 'Оюутан', 'Сэдэв', 'Үнэлэгч', ...crit.map((c) => `${c.name} (${c.max_score})`), 'Нийт', 'AI нийцэл %', 'Төлөв', 'Feedback'])
        for (const row of sheet.rows) {
          ws.addRow([
            row.student_codes,
            row.members,
            row.title,
            row.evaluator_name,
            ...crit.map((c) => row.scores[String(c.id)] ?? null),
            row.total,
            row.ai_percent,
            row.status === 'submitted' ? 'Илгээсэн' : 'Ноорог',
            row.feedback,
          ])
        }
        styleSheet(ws, [14, 22, 40, 20, ...crit.map(() => 14), 10, 12, 11, 50])
      }

      // 3. Статистик
      const st = await stats(q, req, year.id)
      const ws = wb.addWorksheet('Статистик')
      ws.addRow(['Үе шат', 'Дээд оноо', 'Төсөл', 'Илгээсэн', 'Хоцорсон', 'Дүгнэгдсэн', 'Дундаж', 'Хамгийн бага', 'Хамгийн их', 'AI нийцэл дундаж %'])
      for (const m of st.milestones as Record<string, unknown>[]) {
        ws.addRow([m.name, m.max_score, m.project_count, m.submitted_count, m.late_count, m.graded_count, m.avg_points, m.min_points, m.max_points, m.avg_ai_percent])
      }
      styleSheet(ws, [26, 11, 9, 10, 10, 12, 10, 13, 12, 18])
      // 4. Багш нарын ачаалал (цагийн тооцоо) — зөвхөн тэнхимд
      if (u.role === 'head' || u.role === 'secretary') {
        const wl = await workload(q, year.id)
        const wsw = wb.addWorksheet('Багш нарын ачаалал')
        wsw.addRow(['Багш', 'Албан тушаал', 'Удирдсан төсөл', 'Бичсэн шүүмж', ...wl.milestones.map((m) => `${m.name}: үнэлгээ`), 'Нийт үнэлгээ'])
        for (const t of wl.teachers) {
          wsw.addRow([t.full_name, t.position ?? '', t.advised, t.reviews, ...wl.milestones.map((m) => t.stages[String(m.id)]?.evaluations ?? 0), t.total])
        }
        styleSheet(wsw, [24, 20, 14, 13, ...wl.milestones.map(() => 15), 12])
      }
      return year.name
    })
    const buffer = await wb.xlsx.writeBuffer()
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`Дүнгийн нэгтгэл ${yearName}.xlsx`)}`)
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(Buffer.from(buffer as ArrayBuffer))
  })

  return r
}

// Үнэлгээний тэмдэглэлийн дэвтэр: багш нэг үзлэгийн өөрийн үнэлэх төслүүдийг дарааллаар нь харж,
// рубрикийн оноо, тайлбар, дүгнэлтээ бичнэ (хадгалалт нь PUT /projects/:id/milestones/:mid/evaluation).
// Тайлан: тэнхимийн Excel загвар (багш тус бүрийн рубрик хуудас, санал зөвлөмж, нэгтгэсэн дүн).
import { Router } from 'express'
import ExcelJS from 'exceljs'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import { APP_TIME_ZONE } from '../db/index.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { forbidden, notFound } from '../lib/errors.ts'
import { idParam } from './schemas.ts'

interface Milestone {
  id: number
  code: string
  name: string
  max_score: number
  year_name: string
  semester: number
}
interface ProjectRow {
  project_id: number
  title: string
  thesis_type: string
  thesis_type_name: string
  advisor_id: number | null
  advisor_name: string | null
  members: { code: string; name: string }[]
  starts_at: string | null
  ends_at: string | null
  room: string | null
}
interface Criterion {
  id: number
  thesis_type: string
  name: string
  max_score: number
  sort_order: number
  levels: { label: string; min_score: number; max_score: number; description: string }[]
}

async function loadMilestone(q: Queryable, id: number): Promise<Milestone> {
  const { rows } = await q.query<Milestone>(
    `select m.id, m.code, m.name, m.max_score::float as max_score, y.name as year_name, y.semester
       from milestones m join academic_years y on y.id = m.academic_year_id where m.id = $1`,
    [id],
  )
  if (!rows[0]) throw notFound('Үзлэг олдсонгүй.')
  return rows[0]
}

/** Үзлэгийн бүх баталгаат төсөл, хуваарийн дарааллаар. onlyFor өгвөл тэр багшийн үнэлэх төслүүд. */
async function loadProjects(q: Queryable, milestoneId: number, onlyFor?: number): Promise<ProjectRow[]> {
  const { rows } = await q.query<ProjectRow>(
    `select p.id as project_id, t.title, t.thesis_type, tt.name as thesis_type_name, p.advisor_id, adv.full_name as advisor_name,
            coalesce((select json_agg(json_build_object('code', su.student_code, 'name', su.full_name) order by pm.is_leader desc, su.full_name)
                        from project_members pm join users su on su.id = pm.student_id where pm.project_id = p.id), '[]') as members,
            s.starts_at, s.ends_at, s.room
       from projects p
       join milestones m on m.id = $1 and m.academic_year_id = p.academic_year_id
       join topics t on t.id = p.topic_id
       join thesis_types tt on tt.code = t.thesis_type
       left join users adv on adv.id = p.advisor_id
       left join schedule_slots s on s.milestone_id = m.id and s.project_id = p.id
      where p.status = 'approved'
        and ($2::bigint is null or p.advisor_id = $2 or exists (select 1 from committee_members c where c.milestone_id = m.id and c.user_id = $2))
      order by s.starts_at nulls last, tt.name, t.title`,
    [milestoneId, onlyFor ?? null],
  )
  return rows
}

async function loadCriteria(q: Queryable, milestoneId: number): Promise<Criterion[]> {
  const { rows } = await q.query<Criterion>(
    `select c.id, c.thesis_type, c.name, c.max_score::float as max_score, c.sort_order,
            coalesce((select json_agg(json_build_object('label', l.label, 'min_score', l.min_score::float, 'max_score', l.max_score::float, 'description', l.description)
                                      order by l.max_score desc) from rubric_levels l where l.criterion_id = c.id), '[]') as levels
       from criteria c where c.milestone_id = $1 order by c.thesis_type, c.sort_order`,
    [milestoneId],
  )
  return rows
}

const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: APP_TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false })
const slotTime = (a: string | Date | null, b: string | Date | null) => (a && b ? `${timeFmt.format(new Date(a))}-${timeFmt.format(new Date(b))}` : '')

/** «Н.Саранчимэг» → «Саранчимэг»: тэнхимийн файлд хуудас багшийн нэрээр нэрлэгддэг */
const shortName = (full: string) => full.replace(/^[^\s.]+\.\s*/, '').split(/\s+/).pop() || full

export function notebookRouter(db: Database, config: Config): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)
  const staff = requireRole('advisor', 'head', 'secretary', 'reviewer')

  // ---------------------------------------------------------------- тэмдэглэлийн дэвтэр
  r.get('/milestones/:id/notebook', auth, staff, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const u = req.user!
    const data = await asUser(db, req, async (q) => {
      const milestone = await loadMilestone(q, id)
      const projects = await loadProjects(q, id, u.id)
      const criteria = await loadCriteria(q, id)
      const evals = (
        await q.query<{ project_id: number; status: string; feedback: string; updated_at: string; scores: { criterion_id: number; score: number; comment: string }[] }>(
          `select e.project_id, e.status, e.feedback, e.updated_at,
                  coalesce((select json_agg(json_build_object('criterion_id', s.criterion_id, 'score', s.score::float, 'comment', s.comment))
                              from evaluation_scores s where s.evaluation_id = e.id), '[]') as scores
             from evaluations e where e.milestone_id = $1 and e.evaluator_id = $2 and e.external_evaluator is null`,
          [id, u.id],
        )
      ).rows
      const mine = new Map(evals.map((e) => [e.project_id, e]))
      const committee = (await q.query(`select 1 from committee_members where milestone_id = $1 and user_id = $2`, [id, u.id])).rows.length > 0
      return {
        milestone,
        can_report: committee || u.role === 'head' || u.role === 'secretary',
        projects: projects.map((p) => ({ ...p, time: slotTime(p.starts_at, p.ends_at), evaluation: mine.get(p.project_id) ?? null })),
        criteria,
      }
    })
    res.json(data)
  })

  // ---------------------------------------------------------------- тайлан (.xlsx)
  r.get('/milestones/:id/report.xlsx', auth, staff, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const u = req.user!
    const { wb, fileName } = await asUser(db, req, async (q) => {
      const m = await loadMilestone(q, id)
      const committee = (await q.query(`select 1 from committee_members where milestone_id = $1 and user_id = $2`, [id, u.id])).rows.length > 0
      if (!committee && u.role !== 'head' && u.role !== 'secretary') throw forbidden('Тайланг комиссын гишүүн, нарийн бичиг, эрхлэгч гаргана.')
      const projects = await loadProjects(q, id)
      const criteria = await loadCriteria(q, id)
      const evals = (
        await q.query<{ id: number; project_id: number; evaluator_id: number; evaluator_name: string; external: string | null; feedback: string }>(
          `select e.id, e.project_id, e.evaluator_id, coalesce(e.external_evaluator, us.full_name) as evaluator_name, e.external_evaluator as external, e.feedback
             from evaluations e join users us on us.id = e.evaluator_id
            where e.milestone_id = $1 and e.status = 'submitted'
            order by (e.external_evaluator is not null), us.full_name`,
          [id],
        )
      ).rows
      const scores = (
        await q.query<{ evaluation_id: number; criterion_id: number; score: number; comment: string }>(
          `select s.evaluation_id, s.criterion_id, s.score::float as score, s.comment
             from evaluation_scores s join evaluations e on e.id = s.evaluation_id where e.milestone_id = $1 and e.status = 'submitted'`,
          [id],
        )
      ).rows
      return { wb: buildReport(m, projects, criteria, evals, scores), fileName: `${m.name} - ${m.year_name} ${m.semester === 1 ? 'I' : 'II'} sem.xlsx` }
    })
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename="report.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName)}`)
    await wb.xlsx.write(res)
    res.end()
  })

  return r
}

// ------------------------------------------------------------------ Excel загвар

const thin = { style: 'thin' as const, color: { argb: 'FF000000' } }
const BORDER = { top: thin, left: thin, bottom: thin, right: thin }
const ORANGE = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFED7D31' } }
const YELLOW = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFFFF00' } }
const LEVELS = ['Маш сайн (9–10)', 'Сайн (7–8)', 'Дунд (5–6)', 'Хангалтгүй (0–4)']

function colLetter(n: number) {
  let s = ''
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
const sheetSafe = (name: string) => name.replace(/[[\]:*?/\\']/g, ' ').trim().slice(0, 31) || 'Үнэлэгч'
const who = (p: ProjectRow) => p.members.map((x) => `${x.code} ${x.name}`).join(', ')

function buildReport(
  m: Milestone,
  projects: ProjectRow[],
  criteria: Criterion[],
  evals: { id: number; project_id: number; evaluator_id: number; evaluator_name: string; external: string | null; feedback: string }[],
  scores: { evaluation_id: number; criterion_id: number; score: number; comment: string }[],
) {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'ДТЯУС'
  wb.created = new Date()

  // Үнэлэгч бүр (гадны үнэлгээг нэрээр нь салгана)
  const evaluators: { key: string; name: string; sheet: string }[] = []
  const used = new Set<string>(['Санал зөвлөмж', 'Нэгтгэсэн дүн'])
  for (const e of evals) {
    const key = `${e.evaluator_id}:${e.external ?? ''}`
    if (evaluators.some((x) => x.key === key)) continue
    let sheet = sheetSafe(e.external ?? shortName(e.evaluator_name))
    for (let i = 2; used.has(sheet); i++) sheet = sheetSafe(`${shortName(e.evaluator_name)} ${i}`)
    used.add(sheet)
    evaluators.push({ key, name: e.external ?? e.evaluator_name, sheet })
  }
  const evalOf = new Map(evals.map((e) => [`${e.evaluator_id}:${e.external ?? ''}:${e.project_id}`, e]))
  const scoreOf = new Map(scores.map((s) => [`${s.evaluation_id}:${s.criterion_id}`, s]))
  const types = [...new Map(projects.map((p) => [p.thesis_type, p.thesis_type_name])).entries()]
  const critMax = (type: string) => criteria.filter((c) => c.thesis_type === type).reduce((a, c) => a + c.max_score, 0)
  /** «Нийт дүн» нүд: үнэлэгч → төсөл → хаяг (нэгтгэсэн дүнгийн томьёонд) */
  const totalCell = new Map<string, { ref: string; value: number | null }>()

  // 1. Багш тус бүрийн рубрик хуудас: төсөл төрөл бүр тусдаа хүснэгт, оюутан бүр нэг багана
  for (const ev of evaluators) {
    const ws = wb.addWorksheet(ev.sheet)
    ws.columns = [{ width: 4 }, { width: 26 }, { width: 34 }, { width: 30 }, { width: 28 }, { width: 28 }]
    let row = 1
    for (const [type, typeName] of types) {
      const crit = criteria.filter((c) => c.thesis_type === type)
      const list = projects.filter((p) => p.thesis_type === type)
      if (!crit.length || !list.length) continue
      ws.mergeCells(row, 2, row, 6)
      Object.assign(ws.getCell(row, 2), { value: typeName, font: { bold: true, size: 16 } })
      row += 2
      const head = ws.getRow(row)
      const levelHead = crit[0].levels.length === 4 ? crit[0].levels.map((l) => `${l.label} (${l.min_score}–${l.max_score})`) : LEVELS
      ;['№', 'Шалгуур', ...levelHead, ...list.map(who)].forEach((v, i) => {
        const c = head.getCell(i + 1)
        Object.assign(c, { value: v, font: { bold: true, size: 12 }, border: BORDER, alignment: { wrapText: true, vertical: 'middle' } })
      })
      list.forEach((_, i) => (ws.getColumn(7 + i).width = Math.max(ws.getColumn(7 + i).width ?? 0, 18)))
      const first = row + 1
      crit.forEach((c, ci) => {
        const rr = ws.getRow(first + ci)
        const desc = [0, 1, 2, 3].map((k) => c.levels[k]?.description ?? '')
        ;[ci + 1, `${c.name} (${c.max_score})`, ...desc].forEach((v, i) => {
          const cell = rr.getCell(i + 1)
          Object.assign(cell, { value: v, border: BORDER, alignment: { wrapText: true, vertical: 'top' } })
          if (i === 1) Object.assign(cell, { font: { bold: true, size: 11 }, fill: YELLOW })
        })
        list.forEach((p, pi) => {
          const e = evalOf.get(`${ev.key}:${p.project_id}`)
          const s = e ? scoreOf.get(`${e.id}:${c.id}`) : undefined
          const cell = rr.getCell(7 + pi)
          Object.assign(cell, { value: s ? s.score : null, border: BORDER, alignment: { horizontal: 'center', vertical: 'middle' } })
          if (s?.comment) cell.note = s.comment
        })
      })
      const last = first + crit.length - 1
      const tot = ws.getRow(last + 1)
      Object.assign(tot.getCell(1), { value: 'Нийт дүн', font: { bold: true } })
      list.forEach((p, pi) => {
        const col = colLetter(7 + pi)
        const e = evalOf.get(`${ev.key}:${p.project_id}`)
        const value = e ? crit.reduce((a, c) => a + (scoreOf.get(`${e.id}:${c.id}`)?.score ?? 0), 0) : null
        Object.assign(tot.getCell(7 + pi), {
          value: { formula: `IF(COUNT(${col}${first}:${col}${last})=0,"",SUM(${col}${first}:${col}${last}))`, result: value ?? '' },
          font: { bold: true },
          alignment: { horizontal: 'center' },
        })
        totalCell.set(`${ev.key}:${p.project_id}`, { ref: `'${ev.sheet}'!${col}${last + 1}`, value })
      })
      row = last + 3
    }
  }

  // 2. Санал зөвлөмж: үнэлэгч бүрийн дүгнэлт ба шалгуурын тайлбар
  const fb = wb.addWorksheet('Санал зөвлөмж')
  const fbHead = ['№', 'Оюутны код', 'Оюутны нэр', 'Дипломын сэдэв', 'Дипломын төслийн төрөл', 'Удирдагч багш', ...evaluators.map((e) => e.name)]
  fb.addRow(fbHead)
  projects.forEach((p, i) => {
    fb.addRow([
      i + 1,
      p.members.map((x) => x.code).join(', '),
      p.members.map((x) => x.name).join(', '),
      p.title,
      p.thesis_type_name,
      p.advisor_name ?? '',
      ...evaluators.map((ev) => {
        const e = evalOf.get(`${ev.key}:${p.project_id}`)
        if (!e) return ''
        const notes = criteria
          .filter((c) => c.thesis_type === p.thesis_type)
          .map((c) => ({ c, s: scoreOf.get(`${e.id}:${c.id}`) }))
          .filter((x) => x.s?.comment)
          .map((x) => `• ${x.c.name}: ${x.s!.comment}`)
        return [e.feedback, ...notes].filter(Boolean).join('\n')
      }),
    ])
  })
  fb.columns = [{ width: 5 }, { width: 14 }, { width: 18 }, { width: 48 }, { width: 24 }, { width: 16 }, ...evaluators.map(() => ({ width: 44 }))]
  fb.eachRow((rr, n) =>
    rr.eachCell({ includeEmpty: true }, (c) => {
      c.border = BORDER
      c.alignment = { wrapText: true, vertical: 'top' }
      if (n === 1) Object.assign(c, { font: { bold: true }, fill: ORANGE })
    }),
  )
  fb.views = [{ state: 'frozen', ySplit: 1, xSplit: 3 }]

  // 3. Нэгтгэсэн дүн: хуваарь, багш бүрийн нийт оноо (хуудас руу холбоостой), нийт, оноогоор
  const sum = wb.addWorksheet('Нэгтгэсэн дүн')
  sum.columns = [{ width: 5 }, { width: 14 }, { width: 18 }, { width: 60 }, { width: 27 }, { width: 17 }, { width: 14 }, ...evaluators.map(() => ({ width: 14 })), { width: 9 }, { width: 11 }]
  sum.mergeCells(1, 1, 1, 7)
  Object.assign(sum.getCell(1, 1), { value: `${m.name} — ${m.year_name}`, font: { bold: true, size: 14 }, alignment: { horizontal: 'center' } })
  const head = ['№', 'Оюутны код', 'Оюутны нэр', 'Дипломын сэдэв', 'Дипломын төслийн төрөл', 'Удирдагч багш', 'Цаг', ...evaluators.map((e) => shortName(e.name)), 'Нийт', `Оноогоор (${m.max_score})`]
  const hr = sum.getRow(2)
  head.forEach((v, i) => Object.assign(hr.getCell(i + 1), { value: v, font: { bold: true }, fill: ORANGE, border: BORDER, alignment: { wrapText: true, vertical: 'middle' } }))
  hr.height = 30
  const nEv = evaluators.length
  const firstEv = 8
  const totCol = firstEv + nEv
  let row = 3
  let prevEnd: Date | null = null
  projects.forEach((p, i) => {
    // Хуваарийн дунд 30+ минутын зай байвал «Завсарлага» мөр (тэнхимийн файлтай адил)
    if (prevEnd && p.starts_at && new Date(p.starts_at).getTime() - prevEnd.getTime() >= 30 * 60_000) {
      sum.mergeCells(row, 1, row, 6)
      Object.assign(sum.getCell(row, 1), { value: 'Завсарлага', font: { bold: true }, alignment: { horizontal: 'center' } })
      Object.assign(sum.getCell(row, 7), { value: slotTime(prevEnd, p.starts_at), font: { bold: true } })
      for (let c = 1; c <= 7; c++) Object.assign(sum.getCell(row, c), { fill: YELLOW, border: BORDER })
      row++
    }
    if (p.ends_at) prevEnd = new Date(p.ends_at)
    const vals = evaluators.map((ev) => totalCell.get(`${ev.key}:${p.project_id}`))
    const got = vals.filter((v) => v?.value != null).map((v) => v!.value!)
    const cm = critMax(p.thesis_type)
    const total = got.reduce((a, b) => a + b, 0)
    const points = got.length && cm ? Math.round(((m.max_score * (total / got.length)) / cm) * 100) / 100 : null
    const evRange = nEv ? `${colLetter(firstEv)}${row}:${colLetter(totCol - 1)}${row}` : ''
    const rr = sum.getRow(row)
    const cells: ExcelJS.CellValue[] = [
      i + 1,
      p.members.map((x) => x.code).join(', '),
      p.members.map((x) => x.name).join(', '),
      p.title,
      p.thesis_type_name,
      p.advisor_name ?? '',
      slotTime(p.starts_at, p.ends_at),
      ...vals.map((v) => (v ? { formula: v.ref, result: v.value ?? '' } : null)),
      nEv ? { formula: `IF(COUNT(${evRange})=0,"",SUM(${evRange}))`, result: got.length ? total : '' } : null,
      nEv && cm ? { formula: `IFERROR(ROUND(${m.max_score}*AVERAGE(${evRange})/${cm},2),"")`, result: points ?? '' } : null,
    ]
    cells.forEach((v, ci) => {
      const c = rr.getCell(ci + 1)
      Object.assign(c, { value: v, border: BORDER, alignment: { wrapText: true, vertical: 'middle', horizontal: ci >= 7 ? 'center' : undefined } })
    })
    rr.getCell(7).font = { bold: true }
    Object.assign(rr.getCell(totCol + 1), { fill: YELLOW, font: { bold: true }, numFmt: '0.0' })
    row++
  })
  sum.views = [{ state: 'frozen', ySplit: 2 }]
  // Нэгтгэсэн дүнг эхэнд нь харуулна
  wb.views = [{ x: 0, y: 0, width: 20000, height: 12000, firstSheet: 0, activeTab: wb.worksheets.length - 1, visibility: 'visible' }]
  return wb
}

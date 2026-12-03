// Нарийн бичгийн ажлын самбар (SRS бүлэг 4, FR-HYN-03) ба хамгаалалтын бэлтгэл (FR-BEL-01, 02).
// «Дипломын нарийн бичгийн даргын ажлын дараалал»-ын хүрээнд орсон 20 ажлын төлөвийг өгөгдлөөс тооцно.
import { Router } from 'express'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear, assertCanViewProject, notify, projectMemberIds } from '../lib/access.ts'
import { notFound } from '../lib/errors.ts'
import { idParam } from './schemas.ts'

type TaskStatus = 'done' | 'progress' | 'todo' | 'waiting' | 'auto'
type Phase = 'prep' | 'inspection' | 'defense' | 'closing'

interface BoardTask {
  no: number
  phase: Phase
  title: string
  automation: 'full' | 'semi'
  status: TaskStatus
  done: number | null
  total: number | null
  detail: string
  link: string
}

const pct = (done: number, total: number): TaskStatus => (total === 0 ? 'waiting' : done >= total ? 'done' : done > 0 ? 'progress' : 'todo')

export interface ReadinessRow {
  project_id: number
  title: string
  students: string
  advisor_name: string | null
  final_submitted: boolean
  review_submitted: boolean
  reference_done: boolean
  plagiarism_checked: boolean
  similarity_pct: number | null
  ready: boolean
}

/** FR-BEL-01: урьдчилсан хамгаалалтад тэнцсэн төсөл бүрийн бэлтгэлийн нөхцөл */
export async function readiness(q: Queryable, yearId: number, projectId?: number): Promise<ReadinessRow[]> {
  const { rows } = await q.query<ReadinessRow>(
    `select p.id as project_id, t.title,
            (select string_agg(u.full_name, ', ' order by u.full_name) from project_members pm join users u on u.id = pm.student_id where pm.project_id = p.id) as students,
            a.full_name as advisor_name,
            exists (select 1 from submissions s join milestones m on m.id = s.milestone_id
                     where s.project_id = p.id and m.code = 'final_defense') as final_submitted,
            exists (select 1 from reviews r where r.project_id = p.id and r.status = 'submitted') as review_submitted,
            p.advisor_reference_at is not null as reference_done,
            p.plagiarism_checked_at is not null as plagiarism_checked,
            p.similarity_pct::float as similarity_pct
       from projects p
       join topics t on t.id = p.topic_id
       left join users a on a.id = p.advisor_id
      where p.academic_year_id = $1 and p.status = 'approved' and p.pre_defense_result = 'passed'
        and ($2::bigint is null or p.id = $2)
      order by t.title`,
    [yearId, projectId ?? null],
  )
  return rows.map((r) => ({ ...r, ready: r.final_submitted && r.review_submitted && r.reference_done && r.plagiarism_checked }))
}

async function board(q: Queryable, yearId: number) {
  const one = async <T>(sql: string, params: unknown[] = [yearId]) => (await q.query<T & object>(sql, params)).rows[0] as T
  const c = await one<{
    topics: number
    topics_pending: number
    registered: number
    placed: number
    projects: number
    plans_approved: number
    milestones: number
    milestones_dated: number
    criteria_ms: number
    scoring_ms: number
    passed: number
    decided: number
    reviews_assigned: number
    reviews_submitted: number
    reviews_overdue: number
    references: number
    grades_status: string
    graded: number
    secretary_name: string | null
  }>(
    `with p as (select * from projects where academic_year_id = $1 and status = 'approved')
     select (select count(*)::int from topics where academic_year_id = $1) as topics,
            (select count(*)::int from projects where academic_year_id = $1 and status = 'submitted') as topics_pending,
            (select count(*)::int from registrations where academic_year_id = $1 and status = 'confirmed') as registered,
            (select count(*)::int from project_members pm join p on p.id = pm.project_id) as placed,
            (select count(*)::int from p) as projects,
            (select count(*)::int from project_plans pp join p on p.id = pp.project_id where pp.status = 'approved') as plans_approved,
            (select count(*)::int from milestones where academic_year_id = $1) as milestones,
            (select count(*)::int from milestones where academic_year_id = $1 and due_date is not null) as milestones_dated,
            (select count(*)::int from milestones m where academic_year_id = $1 and code <> 'review'
                and exists (select 1 from criteria c where c.milestone_id = m.id)) as criteria_ms,
            (select count(*)::int from milestones where academic_year_id = $1 and code <> 'review') as scoring_ms,
            (select count(*)::int from p where pre_defense_result = 'passed') as passed,
            (select count(*)::int from p where pre_defense_result is not null) as decided,
            (select count(*)::int from reviews r join p on p.id = r.project_id where p.pre_defense_result = 'passed') as reviews_assigned,
            (select count(*)::int from reviews r join p on p.id = r.project_id where p.pre_defense_result = 'passed' and r.status = 'submitted') as reviews_submitted,
            (select count(*)::int from reviews r join p on p.id = r.project_id where r.status = 'draft' and r.due_date < current_date) as reviews_overdue,
            (select count(*)::int from p where pre_defense_result = 'passed' and advisor_reference_at is not null) as references,
            (select grades_status from academic_years where id = $1) as grades_status,
            (select count(*)::int from v_student_grades where academic_year_id = $1 and final_score is not null) as graded,
            (select u.full_name from academic_years y join users u on u.id = y.secretary_id where y.id = $1) as secretary_name`,
  )

  // Үе шат бүрийн хуваарь, самбар, бүрэн үнэлгээ, протокол
  const ms = (
    await q.query<{
      code: string
      name: string
      due_date: string | null
      past: boolean
      committee: number
      quorum: number
      slots: number
      scored: number
      partial: number
      divergent: number
      protocols: number
      eligible: number
    }>(
      `with p as (select * from projects where academic_year_id = $1 and status = 'approved'),
            y as (select divergence_delta from academic_years where id = $1)
       select m.code, m.name, m.due_date, coalesce(m.due_date < current_date, false) as past,
              (select count(*)::int from committee_members cm where cm.milestone_id = m.id) as committee,
              milestone_quorum(m.code, m.quorum) as quorum,
              (select count(*)::int from schedule_slots s join p on p.id = s.project_id where s.milestone_id = m.id
                  and (m.code <> 'final_defense' or p.pre_defense_result = 'passed')) as slots,
              (select count(*)::int from v_milestone_scores v join p on p.id = v.project_id where v.milestone_id = m.id and v.status = 'ok'
                  and (m.code <> 'final_defense' or p.pre_defense_result = 'passed')) as scored,
              (select count(*)::int from v_milestone_scores v join p on p.id = v.project_id where v.milestone_id = m.id and v.status = 'ok' and v.evaluator_count < v.quorum) as partial,
              (select count(*)::int from v_milestone_scores v join p on p.id = v.project_id, y where v.milestone_id = m.id and v.spread > y.divergence_delta) as divergent,
              (select count(distinct n.project_id)::int from protocol_notes n join p on p.id = n.project_id where n.milestone_id = m.id) as protocols,
              (select count(*)::int from p where m.code <> 'final_defense' or p.pre_defense_result = 'passed') as eligible
         from milestones m where m.academic_year_id = $1 and m.code <> 'review' order by m.sort_order`,
      [yearId],
    )
  ).rows
  const insp = ms.filter((m) => m.code !== 'final_defense')
  const fin = ms.find((m) => m.code === 'final_defense')
  const sum = (xs: typeof ms, f: (m: (typeof ms)[number]) => number) => xs.reduce((a, m) => a + f(m), 0)
  const pastInsp = insp.filter((m) => m.past)

  const ready = (await readiness(q, yearId)).filter((r) => r.ready).length
  const fullCommittee = (m: (typeof ms)[number]) => (m.committee >= m.quorum ? 1 : 0)

  const tasks: BoardTask[] = [
    {
      no: 1, phase: 'prep', automation: 'full', title: 'Санал болгож буй сэдвийг удирдагчийн хамт цуглуулах',
      done: c.topics, total: null, status: c.topics > 0 ? 'done' : 'todo',
      detail: c.topics ? `${c.topics} сэдэв нийтлэгдсэн` : 'Багш нар сэдэв оруулаагүй байна', link: '/topics',
    },
    {
      no: 2, phase: 'prep', automation: 'full', title: 'Сэдвийг оюутнуудад сонгуулах, баг бүрдүүлэх',
      done: c.placed, total: Math.max(c.registered, c.placed), status: c.topics_pending > 0 ? 'progress' : pct(c.placed, Math.max(c.registered, c.placed)),
      detail: `${c.placed} оюутан батлагдсан төсөлд${c.topics_pending ? ` · ${c.topics_pending} хүсэлт хүлээгдэж буй` : ''}`, link: '/projects',
    },
    {
      no: 3, phase: 'prep', automation: 'semi', title: 'Хамгаалуулах хуваарь, төлөвлөгөө боловсруулах',
      done: c.milestones_dated, total: c.milestones, status: pct(c.milestones_dated, c.milestones),
      detail: `${c.milestones_dated}/${c.milestones} үе шатны огноо тохирсон`, link: '/settings',
    },
    {
      no: 4, phase: 'prep', automation: 'semi', title: 'Оюутны ажлын хуваарийг удирдагчаар батлуулах',
      done: c.plans_approved, total: c.projects, status: pct(c.plans_approved, c.projects),
      detail: `${c.plans_approved}/${c.projects} төлөвлөгөө батлагдсан`, link: '/projects',
    },
    {
      no: 5, phase: 'inspection', automation: 'full', title: 'Явцын үзлэгийн хуваарь товлох',
      done: sum(insp, (m) => m.slots), total: sum(insp, (m) => m.eligible), status: pct(sum(insp, (m) => m.slots), sum(insp, (m) => m.eligible)),
      detail: insp.map((m) => `${m.name}: ${m.slots}/${m.eligible}`).join(' · '), link: '/schedule',
    },
    {
      no: 6, phase: 'inspection', automation: 'full', title: 'Үзлэгт суух багшийг товлож хуваарь хүргэх',
      done: sum(insp, fullCommittee), total: insp.length, status: pct(sum(insp, fullCommittee), insp.length),
      detail: insp.map((m) => `${m.name}: ${m.committee} багш (квор ${m.quorum})`).join(' · '), link: '/schedule',
    },
    {
      no: 7, phase: 'inspection', automation: 'full', title: 'Үзлэгийн үнэлгээний хуудас (рубрик) бэлдэх',
      done: c.criteria_ms, total: c.scoring_ms, status: pct(c.criteria_ms, c.scoring_ms),
      detail: `${c.criteria_ms}/${c.scoring_ms} үе шатанд шалгуур тохирсон`, link: '/settings',
    },
    {
      no: 8, phase: 'inspection', automation: 'semi', title: 'Үзлэгийн үеэр протокол хөтлөх',
      done: sum(pastInsp, (m) => m.protocols), total: sum(pastInsp, (m) => m.eligible),
      status: pastInsp.length ? pct(sum(pastInsp, (m) => m.protocols), sum(pastInsp, (m) => m.eligible)) : 'waiting',
      detail: pastInsp.length ? `Болж өнгөрсөн ${pastInsp.length} үзлэгийн тэмдэглэл` : 'Үзлэг болоогүй байна', link: '/schedule',
    },
    {
      no: 9, phase: 'inspection', automation: 'full', title: 'Үзлэгийн үнэлгээг нэгтгэх',
      done: sum(insp, (m) => m.scored), total: sum(insp, (m) => m.eligible), status: 'auto',
      detail:
        `Үнэлэгдсэн ${sum(insp, (m) => m.scored)}/${sum(insp, (m) => m.eligible)}` +
        (sum(insp, (m) => m.partial) ? ` · квороос цөөн ${sum(insp, (m) => m.partial)}` : '') +
        (sum(insp, (m) => m.divergent) ? ` · зөрүүтэй ${sum(insp, (m) => m.divergent)}` : ''),
      link: '/gradebook',
    },
    {
      no: 10, phase: 'defense', automation: 'semi', title: 'Жинхэнэ хамгаалалтын хуваарь, комиссыг томилох',
      done: (fin?.slots ?? 0) + (fin && fin.committee >= fin.quorum ? 1 : 0), total: c.passed + 1,
      status: c.passed === 0 ? 'waiting' : pct((fin?.slots ?? 0) + (fin && fin.committee >= fin.quorum ? 1 : 0), c.passed + 1),
      detail: `Комисс ${fin?.committee ?? 0} гишүүн (квор ${fin?.quorum ?? 3}) · хуваарьт ${fin?.slots ?? 0}/${c.passed}`, link: '/schedule',
    },
    {
      no: 11, phase: 'defense', automation: 'full', title: 'Шүүмж бичих хүмүүсийг товлож ажлыг хүргүүлэх',
      done: c.reviews_assigned, total: c.passed, status: c.passed === 0 ? 'waiting' : pct(c.reviews_assigned, c.passed),
      detail: `${c.reviews_assigned}/${c.passed} төсөлд шүүмжлэгч томилогдсон`, link: '/tasks#reviewers',
    },
    {
      no: 12, phase: 'defense', automation: 'full', title: 'Шүүмжийг хамгаалалтаас 3 өдрийн өмнө авч оюутанд өгөх',
      done: c.reviews_submitted, total: c.passed, status: c.passed === 0 ? 'waiting' : pct(c.reviews_submitted, c.passed),
      detail: `Шүүмж ${c.reviews_submitted}/${c.passed}` + (c.reviews_overdue ? ` · ${c.reviews_overdue} хугацаа хэтэрсэн` : ''), link: '/reviews',
    },
    {
      no: 13, phase: 'defense', automation: 'semi', title: 'Удирдагчийн тодорхойлолт гаргуулах',
      done: c.references, total: c.passed, status: c.passed === 0 ? 'waiting' : pct(c.references, c.passed),
      detail: `${c.references}/${c.passed} тодорхойлолт`, link: '/tasks#readiness',
    },
    {
      no: 14, phase: 'defense', automation: 'full', title: 'Өмнөх үзлэгүүдийн дүнг нэгтгэж урьдчилсан шийдвэр гаргах',
      done: c.decided, total: c.projects, status: pct(c.decided, c.projects),
      detail: `${c.decided}/${c.projects} төсөлд урьдчилсан хамгаалалтын шийдвэр`, link: '/gradebook',
    },
    {
      no: 15, phase: 'defense', automation: 'full', title: 'Жинхэнэ хамгаалалтын үнэлгээний хуудас бэлдэх',
      done: fin && c.criteria_ms ? 1 : 0, total: 1, status: 'auto',
      detail: 'Комиссын рубрикээс автоматаар үүснэ', link: '/settings',
    },
    {
      no: 16, phase: 'defense', automation: 'semi', title: 'Жинхэнэ хамгаалалтын зохион байгуулалт (бэлтгэлийн жагсаалт)',
      done: ready, total: c.passed, status: c.passed === 0 ? 'waiting' : pct(ready, c.passed),
      detail: `${ready}/${c.passed} төсөл бэлэн (материал, шүүмж, тодорхойлолт, Turnitin)`, link: '/tasks#readiness',
    },
    {
      no: 17, phase: 'defense', automation: 'semi', title: 'Жинхэнэ хамгаалалтын протокол бичих',
      done: fin?.protocols ?? 0, total: c.passed, status: !fin?.past || c.passed === 0 ? 'waiting' : pct(fin.protocols, c.passed),
      detail: fin?.past ? `${fin.protocols}/${c.passed} төслийн протокол` : 'Хамгаалалт болоогүй байна', link: '/schedule',
    },
    {
      no: 18, phase: 'closing', automation: 'full', title: 'Дүнг нэгтгэж танилцуулах (эрхлэгч батлах)',
      done: c.graded, total: c.placed,
      status: c.grades_status === 'approved' ? 'done' : c.grades_status === 'checked' ? 'progress' : c.graded ? 'progress' : 'waiting',
      detail: c.grades_status === 'approved' ? 'Эрхлэгч баталсан' : c.grades_status === 'checked' ? 'Тулгасан, батлахыг хүлээж буй' : `${c.graded} оюутны эцсийн дүн бэлэн`,
      link: '/gradebook',
    },
    {
      no: 19, phase: 'closing', automation: 'full', title: 'Дүнгийн тайланг сургалтын албанд өгөх',
      done: null, total: null, status: c.grades_status === 'approved' ? 'done' : 'waiting',
      detail: c.grades_status === 'approved' ? 'XLSX / CSV файл бэлэн' : 'Дүн батлагдсаны дараа', link: '/gradebook',
    },
    {
      no: 20, phase: 'closing', automation: 'full', title: 'Багш нарын цагийн тооцоо',
      done: null, total: null, status: 'auto', detail: 'Оролцооны бүртгэлээс автоматаар', link: '/gradebook',
    },
  ]

  const alerts: { tone: 'red' | 'amber'; text: string; link: string }[] = []
  if (c.reviews_overdue) alerts.push({ tone: 'red', text: `${c.reviews_overdue} шүүмжийн хугацаа хэтэрсэн`, link: '/reviews' })
  const partial = sum(ms, (m) => (m.past ? m.partial : 0))
  if (partial) alerts.push({ tone: 'amber', text: `Хугацаа өнгөрсөн үзлэгт ${partial} төслийг квороос цөөн багш үнэлсэн`, link: '/gradebook' })
  const divergent = sum(ms, (m) => m.divergent)
  if (divergent) alerts.push({ tone: 'amber', text: `${divergent} тохиолдолд үнэлгээчдийн зөрүү их — хэлэлцэх`, link: '/gradebook' })
  if (c.passed > 0 && c.reviews_assigned < c.passed) {
    alerts.push({ tone: 'amber', text: `${c.passed - c.reviews_assigned} төсөлд шүүмжлэгч томилоогүй`, link: '/tasks#reviewers' })
  }

  return { secretary_name: c.secretary_name, tasks, alerts }
}

export function secretaryRouter(db: Database, config: Config): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)
  const managers = requireRole('head', 'secretary')

  r.get('/secretary/board', auth, managers, async (req, res) => {
    const data = await asUser(db, req, async (q) => board(q, (await activeYear(q)).id))
    res.json(data)
  })

  r.get('/secretary/readiness', auth, managers, async (req, res) => {
    const rows = await asUser(db, req, async (q) => readiness(q, (await activeYear(q)).id))
    res.json({ rows })
  })

  // FR-BEL-02: нөхцөлүүдийг оюутан, удирдагч өөрийн төсөл дээр харна
  r.get('/projects/:id/readiness', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const row = await asUser(db, req, async (q) => {
      await assertCanViewProject(q, req, id)
      const p = await q.query<{ academic_year_id: number }>(`select academic_year_id from projects where id = $1`, [id])
      if (!p.rows[0]) throw notFound('Төсөл олдсонгүй.')
      return (await readiness(q, p.rows[0].academic_year_id, id))[0] ?? null
    })
    res.json({ readiness: row })
  })

  // FR-BEL-01: хуулбарлалтын (Turnitin) шалгалтын үр дүн. null бол бүртгэлийг цуцална.
  r.post('/projects/:id/plagiarism', auth, managers, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = z.object({ similarity_pct: z.number().min(0).max(100).nullable() }).parse(req.body)
    await asUser(db, req, async (q) => {
      const { rows } = await q.query(
        `update projects set similarity_pct = $2,
                plagiarism_checked_at = case when $2::numeric is null then null else now() end,
                plagiarism_checked_by = case when $2::numeric is null then null else $3::bigint end
          where id = $1 returning id`,
        [id, v.similarity_pct, req.user!.id],
      )
      if (!rows[0]) throw notFound('Төсөл олдсонгүй.')
      if (v.similarity_pct !== null) {
        await notify(q, await projectMemberIds(q, id), {
          kind: 'readiness',
          title: `Хуулбарлалтын шалгалт хийгдлээ (ижил төстэй байдал ${v.similarity_pct}%)`,
          link: `/projects/${id}`,
        }, req.user!.id)
      }
    })
    res.status(204).end()
  })

  return r
}

// Хугацааны сануулга (SRS A-9). Сануулга бүр нэг л удаа очно (reminder_log), систем доторх мэдэгдэл + имэйлийн дараалал.
//   * Оюутан: үе шатны материал илгээх хугацаанаас 7, 3, 1 хоногийн өмнө (илгээгээгүй бол)
//   * Шүүмжлэгч: шүүмжийн хугацаанаас 3, 1 хоногийн өмнө; хэтэрвэл нарийн бичиг, эрхлэгчид нэг удаа
//   * Удирдагч: эцсийн хамгаалалтаас 5, 3 хоногийн өмнө тодорхойлолтоо оруулаагүй бол
import type { Database, Queryable } from '../db/index.ts'
import { enqueueEmail, genitive, managerIds } from './access.ts'

const STUDENT_DAYS = [7, 3, 1] as const
const REVIEW_DAYS = [3, 1] as const
const REFERENCE_DAYS = [5, 3] as const
/** reminder_log-д «хугацаа хэтэрсэн» гэж тэмдэглэх утга */
const OVERDUE = -1

const inDays = (days: number) => (days === 0 ? 'өнөөдөр' : days === 1 ? 'маргааш' : `${days} хоногийн дараа`)
/** Үлдсэн хоногт тохирох хамгийн бага босго (сервер тэр өдөр унтарсан байсан ч дараагийн шалгалтаар очно) */
const bucket = (left: number, thresholds: readonly number[]) => (left < 0 ? null : ([...thresholds].sort((a, b) => a - b).find((t) => left <= t) ?? null))

async function send(q: Queryable, userIds: number[], milestoneId: number, days: number, n: { kind: string; title: string; link: string }) {
  let sent = 0
  for (const uid of userIds) {
    const log = await q.query(
      `insert into reminder_log (milestone_id, user_id, days_before) values ($1, $2, $3) on conflict do nothing returning 1`,
      [milestoneId, uid, days],
    )
    if (!log.rows.length) continue
    await q.query(`insert into notifications (user_id, kind, title, link) values ($1, $2, $3, $4)`, [uid, n.kind, n.title, n.link])
    await enqueueEmail(q, [uid], n)
    sent++
  }
  return sent
}

export async function runReminders(db: Database, today = new Date()): Promise<number> {
  const day = today.toISOString().slice(0, 10)
  return db.tx({ userId: null, role: 'secretary' }, async (q) => {
    let sent = 0

    // 1. Оюутан: материал илгээх хугацаа
    const students = await q.query<{ milestone_id: number; name: string; student_id: number; project_id: number; left_days: number }>(
      `select m.id as milestone_id, m.name, pm.student_id, p.id as project_id, (m.due_date - $1::date)::int as left_days
         from milestones m
         join academic_years y on y.id = m.academic_year_id and y.is_active
         join projects p on p.academic_year_id = m.academic_year_id and p.status = 'approved'
         join project_members pm on pm.project_id = p.id
        where m.is_open and m.code <> 'review' and m.due_date is not null
          and m.due_date - $1::date between 0 and $2
          and not (m.code = 'final_defense' and p.pre_defense_result = 'failed')
          and not exists (select 1 from submissions s where s.project_id = p.id and s.milestone_id = m.id)`,
      [day, Math.max(...STUDENT_DAYS)],
    )
    for (const r of students.rows) {
      const t = bucket(r.left_days, STUDENT_DAYS)
      if (t === null) continue
      sent += await send(q, [r.student_id], r.milestone_id, t, {
        kind: 'reminder',
        title: `${genitive(r.name)} материал илгээх хугацаа ${inDays(r.left_days)} дуусна`,
        link: `/work/${r.project_id}/${r.milestone_id}`,
      })
    }

    // 2. Шүүмжлэгч: хугацаа ойртсон, эсвэл хэтэрсэн
    const reviews = await q.query<{ reviewer_id: number; title: string; left_days: number; milestone_id: number }>(
      `select r.reviewer_id, t.title, (r.due_date - $1::date)::int as left_days, m.id as milestone_id
         from reviews r
         join projects p on p.id = r.project_id
         join topics t on t.id = p.topic_id
         join academic_years y on y.id = p.academic_year_id and y.is_active
         join milestones m on m.academic_year_id = y.id and m.code = 'review'
        where r.status = 'draft' and r.due_date is not null`,
      [day],
    )
    for (const r of reviews.rows) {
      const t = bucket(r.left_days, REVIEW_DAYS)
      if (t !== null) {
        sent += await send(q, [r.reviewer_id], r.milestone_id, t, {
          kind: 'reminder',
          title: `«${r.title}» сэдвийн шүүмж илгээх хугацаа ${inDays(r.left_days)} дуусна`,
          link: '/reviews',
        })
      } else if (r.left_days < 0) {
        // Хугацаа хэтэрсэн шүүмжийн талаар удирдлагад нэг удаа (шүүмжлэгч тус бүрээр)
        const log = await q.query(
          `insert into reminder_log (milestone_id, user_id, days_before) values ($1, $2, $3) on conflict do nothing returning 1`,
          [r.milestone_id, r.reviewer_id, OVERDUE],
        )
        if (log.rows.length) {
          const managers = await managerIds(q)
          for (const id of managers) {
            await q.query(`insert into notifications (user_id, kind, title, link) values ($1, 'reminder', $2, '/tasks')`, [id, `«${r.title}» сэдвийн шүүмжийн хугацаа хэтэрлээ`])
          }
          await enqueueEmail(q, managers, { kind: 'reminder', title: `«${r.title}» сэдвийн шүүмжийн хугацаа хэтэрлээ`, link: '/tasks' })
          sent++
        }
      }
    }

    // 3. Удирдагч: тодорхойлолт
    const refs = await q.query<{ advisor_id: number; milestone_id: number; n: number; left_days: number }>(
      `select p.advisor_id, m.id as milestone_id, count(*)::int as n, (m.due_date - $1::date)::int as left_days
         from projects p
         join academic_years y on y.id = p.academic_year_id and y.is_active
         join milestones m on m.academic_year_id = y.id and m.code = 'final_defense'
        where p.status = 'approved' and p.advisor_id is not null and p.pre_defense_result = 'passed'
          and p.advisor_reference_at is null and m.due_date - $1::date between 0 and $2
        group by p.advisor_id, m.id, m.due_date`,
      [day, Math.max(...REFERENCE_DAYS)],
    )
    for (const r of refs.rows) {
      const t = bucket(r.left_days, REFERENCE_DAYS)
      if (t === null) continue
      sent += await send(q, [r.advisor_id], r.milestone_id, t, {
        kind: 'reminder',
        title: `Удирдагчийн тодорхойлолт (${r.n} оюутан) оруулах хугацаа ${inDays(r.left_days)} дуусна`,
        link: '/projects',
      })
    }
    return sent
  })
}

/** Сервер ажиллаж байх хугацаанд цаг тутам шалгана. */
export function scheduleReminders(db: Database) {
  const tick = () => runReminders(db).catch((e) => console.error('Сануулга илгээхэд алдаа:', e))
  void tick()
  return setInterval(tick, 60 * 60 * 1000)
}

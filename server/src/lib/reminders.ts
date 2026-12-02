// Хугацааны сануулга (тайлангийн 1.5: «Хугацааны сануулга байхгүй»).
// Нээлттэй үе шатны хугацаа 3 ба 1 хоногийн дараа дуусах үед материалаа илгээгээгүй оюутанд нэг удаа мэдэгдэнэ.
// Имэйл тохируулсны дараа ижил газраас имэйл илгээнэ.
import type { Database } from '../db/index.ts'
import { enqueueEmail, genitive } from './access.ts'

const THRESHOLDS = [3, 1] as const

export async function runReminders(db: Database, today = new Date()): Promise<number> {
  const day = today.toISOString().slice(0, 10)
  return db.tx({ userId: null, role: 'secretary' }, async (q) => {
    let sent = 0
    for (const days of THRESHOLDS) {
      const { rows } = await q.query<{ milestone_id: number; name: string; student_id: number; project_id: number }>(
        `select m.id as milestone_id, m.name, pm.student_id, p.id as project_id
           from milestones m
           join academic_years y on y.id = m.academic_year_id and y.is_active
           join projects p on p.academic_year_id = m.academic_year_id and p.status = 'approved'
           join project_members pm on pm.project_id = p.id
          where m.is_open and m.code <> 'review' and m.due_date is not null
            and m.due_date - $1::date between 0 and $2
            and not (m.code = 'final_defense' and p.pre_defense_result = 'failed')
            and not exists (select 1 from submissions s where s.project_id = p.id and s.milestone_id = m.id)
            and not exists (select 1 from reminder_log r where r.milestone_id = m.id and r.user_id = pm.student_id and r.days_before = $2)`,
        [day, days],
      )
      for (const r of rows) {
        await q.query(`insert into reminder_log (milestone_id, user_id, days_before) values ($1, $2, $3) on conflict do nothing`, [r.milestone_id, r.student_id, days])
        const title = `${genitive(r.name)} материал илгээх хугацаа ${days === 1 ? 'маргааш' : `${days} хоногийн дараа`} дуусна`
        const link = `/work/${r.project_id}/${r.milestone_id}`
        await q.query(`insert into notifications (user_id, kind, title, link) values ($1, 'reminder', $2, $3)`, [r.student_id, title, link])
        await enqueueEmail(q, [r.student_id], { kind: 'reminder', title, link })
        sent++
      }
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

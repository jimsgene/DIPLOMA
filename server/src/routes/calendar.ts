// Хуанли (Moodle-ийн Calendar шиг): огноотой бүх ажлыг нэг дор харуулна.
// Автомат эх сурвалж: үзлэгийн эхлэх/дуусах огноо, үзлэг/хамгаалалтын хуваарь, шүүмжийн хугацаа,
// ажлын төлөвлөгөөний ажлууд. Үүн дээр хэрэглэгч өөрөө үйл явдал нэмнэ (calendar_events).
import { Router, type Request } from 'express'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import { asUser, requireAuth } from '../auth/middleware.ts'
import { genitive, isManager, isTeacher, notify, projectMemberIds } from '../lib/access.ts'
import { forbidden, notFound } from '../lib/errors.ts'
import { idParam } from './schemas.ts'

export type CalendarCategory = 'department' | 'defense' | 'review' | 'plan' | 'project' | 'personal'
export type Audience = 'personal' | 'project' | 'staff' | 'all'

export interface CalendarEvent {
  id: string
  kind: 'milestone_open' | 'milestone_due' | 'slot' | 'review' | 'plan' | 'custom'
  category: CalendarCategory
  title: string
  /** Төслийн сэдэв, үе шатын нэр зэрэг нэмэлт мөр */
  detail: string | null
  /** all_day бол 'YYYY-MM-DD', үгүй бол ISO цаг */
  starts_at: string
  ends_at: string | null
  all_day: boolean
  location: string | null
  link: string | null
  done?: boolean
  // Зөвхөн хэрэглэгчийн нэмсэн үйл явдалд
  event_id?: number
  description?: string
  audience?: Audience
  project_id?: number | null
  creator_name?: string
  can_edit?: boolean
}

const MAX_RANGE_DAYS = 100
const DAY = 86_400_000

const rangeSchema = z
  .object({ from: z.iso.date({ error: 'Эхлэх огноо буруу байна.' }), to: z.iso.date({ error: 'Дуусах огноо буруу байна.' }) })
  .refine((v) => v.from <= v.to, { error: 'Эхлэх огноо дуусахаасаа өмнө байна.' })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / DAY <= MAX_RANGE_DAYS, { error: `Нэг удаад ${MAX_RANGE_DAYS} хоногоос ихгүй хугацаа.` })

const eventSchema = z
  .object({
    title: z.string({ error: 'Гарчиг бичнэ үү.' }).trim().min(2, { error: 'Гарчиг бичнэ үү.' }).max(200, { error: '200 тэмдэгтээс ихгүй байна.' }),
    description: z.string().trim().max(2000, { error: '2000 тэмдэгтээс ихгүй байна.' }).default(''),
    location: z.string().trim().max(200, { error: '200 тэмдэгтээс ихгүй байна.' }).nullable().optional(),
    starts_at: z.iso.datetime({ error: 'Эхлэх цаг буруу байна.', offset: true }),
    ends_at: z.iso.datetime({ error: 'Дуусах цаг буруу байна.', offset: true }).nullable().optional(),
    all_day: z.boolean().default(false),
    audience: z.enum(['personal', 'project', 'staff', 'all'], { error: 'Хэнд харагдахыг сонгоно уу.' }).default('personal'),
    project_id: z.number().int().positive().nullable().optional(),
  })
  .refine((v) => !v.ends_at || Date.parse(v.ends_at) >= Date.parse(v.starts_at), { error: 'Дуусах цаг эхлэхээсээ хойш байна.', path: ['ends_at'] })
  .refine((v) => v.audience !== 'project' || !!v.project_id, { error: 'Төслөө сонгоно уу.', path: ['project_id'] })

type EventInput = z.infer<typeof eventSchema>

/** Үйл явдлыг хэн нэмж/засах эрхтэйг шалгана. */
async function assertCanPublish(q: Queryable, req: Request, v: Pick<EventInput, 'audience' | 'project_id'>) {
  const u = req.user!
  if (v.audience === 'personal') return
  if (v.audience === 'staff' || v.audience === 'all') {
    if (!isManager(u.role)) throw forbidden('Тэнхимийн нийтийн үйл явдлыг эрхлэгч эсвэл нарийн бичиг нэмнэ.')
    return
  }
  const { rows } = await q.query<{ advisor_id: number | null; status: string }>(`select advisor_id, status from projects where id = $1`, [v.project_id])
  if (!rows[0]) throw notFound('Төсөл олдсонгүй.')
  if (!isManager(u.role) && rows[0].advisor_id !== u.id) throw forbidden('Зөвхөн өөрийн удирдаж буй төсөлд үйл явдал нэмнэ.')
}

const CUSTOM_CATEGORY: Record<Audience, CalendarCategory> = { personal: 'personal', project: 'project', staff: 'department', all: 'department' }

export function calendarRouter(db: Database, config: Config): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)

  r.get('/calendar', auth, async (req, res) => {
    const { from, to } = rangeSchema.parse(req.query)
    const u = req.user!
    const manager = isManager(u.role)
    const student = u.role === 'student'
    // timestamptz-ийг цагийн бүсийн зөрүүнд өртөхгүйгээр өргөн авч, байршлыг client локал огноогоор тавина
    const fromTs = new Date(Date.parse(from) - DAY).toISOString()
    const toTs = new Date(Date.parse(to) + 2 * DAY).toISOString()

    const data = await asUser(db, req, async (q) => {
      const events: CalendarEvent[] = []
      const year = (await q.query<{ id: number }>(`select id from academic_years where is_active limit 1`)).rows[0]

      if (year) {
        // 1. Үзлэг, хамгаалалтын эхлэх/дуусах огноо (тэнхимийн бүх хүнд)
        const ms = await q.query<{ id: number; code: string; name: string; start_date: string | null; due_date: string | null; room: string | null }>(
          `select id, code, name, start_date, due_date, room from milestones
            where academic_year_id = $1 and (start_date between $2 and $3 or due_date between $2 and $3)
            order by sort_order`,
          [year.id, from, to],
        )
        const msLink = u.role === 'reviewer' ? '/reviews' : '/assignments'
        for (const m of ms.rows) {
          if (m.start_date && m.start_date >= from && m.start_date <= to && m.start_date !== m.due_date) {
            events.push({
              id: `ms-${m.id}-open`, kind: 'milestone_open', category: 'department',
              title: `${m.name} эхэлнэ`, detail: m.code === 'review' ? 'Шүүмжлэгчид ажлаа хүлээлгэн өгнө' : 'Материал хүлээн авч эхэлнэ', starts_at: m.start_date, ends_at: null, all_day: true,
              location: m.room, link: msLink,
            })
          }
          if (m.due_date && m.due_date >= from && m.due_date <= to) {
            events.push({
              id: `ms-${m.id}-due`, kind: 'milestone_due', category: 'department',
              title: `${genitive(m.name)} эцсийн хугацаа`, detail: m.code === 'review' ? 'Шүүмж илгээх сүүлийн өдөр' : 'Материал илгээх сүүлийн өдөр', starts_at: m.due_date, ends_at: null, all_day: true,
              location: m.room, link: msLink,
            })
          }
        }

        // 2. Үзлэг/хамгаалалтын хуваарь: эрхлэгч, нарийн бичиг бүгдийг; бусад нь өөрийн оролцох төслийг
        const slots = await q.query<{
          id: number; starts_at: string; ends_at: string; room: string | null; ms_name: string; project_id: number; title: string; members: string | null
        }>(
          `select s.id, s.starts_at, s.ends_at, coalesce(s.room, ms.room) as room, ms.name as ms_name, p.id as project_id, t.title,
                  (select string_agg(su.full_name, ', ' order by pm.is_leader desc) from project_members pm join users su on su.id = pm.student_id where pm.project_id = p.id) as members
             from schedule_slots s
             join milestones ms on ms.id = s.milestone_id
             join projects p on p.id = s.project_id
             join topics t on t.id = p.topic_id
            where ms.academic_year_id = $1 and s.starts_at < $3 and s.ends_at >= $2
              and (ms.code <> 'final_defense' or p.pre_defense_result is distinct from 'failed')
              and ($5
                   or p.advisor_id = $4
                   or exists (select 1 from project_members m where m.project_id = p.id and m.student_id = $4)
                   or exists (select 1 from reviews rv where rv.project_id = p.id and rv.reviewer_id = $4)
                   or exists (select 1 from committee_members c where c.milestone_id = ms.id and c.user_id = $4))
            order by s.starts_at`,
          [year.id, fromTs, toTs, u.id, manager],
        )
        for (const s of slots.rows) {
          events.push({
            id: `slot-${s.id}`, kind: 'slot', category: 'defense',
            title: student ? `${s.ms_name}: таны ээлж` : s.ms_name, detail: student ? s.title : `${s.title}${s.members ? ` — ${s.members}` : ''}`,
            starts_at: new Date(s.starts_at).toISOString(), ends_at: new Date(s.ends_at).toISOString(), all_day: false,
            location: s.room, link: student ? '/my-thesis' : `/projects/${s.project_id}`,
          })
        }

        // 3. Шүүмж бичих хугацаа (шүүмжлэгчид өөрийнх, эрхлэгч/нарийн бичигт бүгд)
        if (!student) {
          const reviews = await q.query<{ id: number; due_date: string; status: string; project_id: number; title: string; reviewer_name: string; mine: boolean }>(
            `select r.id, r.due_date, r.status, p.id as project_id, t.title, ru.full_name as reviewer_name, r.reviewer_id = $4 as mine
               from reviews r join projects p on p.id = r.project_id join topics t on t.id = p.topic_id join users ru on ru.id = r.reviewer_id
              where p.academic_year_id = $1 and r.due_date between $2 and $3 and ($5 or r.reviewer_id = $4)
              order by r.due_date`,
            [year.id, from, to, u.id, manager],
          )
          for (const rv of reviews.rows) {
            events.push({
              id: `review-${rv.id}`, kind: 'review', category: 'review',
              title: rv.mine ? 'Шүүмж бичих хугацаа' : `Шүүмж: ${rv.reviewer_name}`, detail: rv.title,
              starts_at: rv.due_date, ends_at: null, all_day: true, location: null,
              link: rv.mine ? `/reviews/${rv.project_id}` : '/reviews', done: rv.status === 'submitted',
            })
          }
        }

        // 4. Ажлын төлөвлөгөөний ажлууд (оюутанд өөрийнх, удирдагчид удирдаж буй төслүүдийнх)
        if (student || u.role === 'advisor' || manager) {
          const plans = await q.query<{ project_id: number; title: string; items: { title: string; due?: string | null; done?: boolean }[]; status: string }>(
            `select p.id as project_id, t.title, pp.items, pp.status
               from project_plans pp join projects p on p.id = pp.project_id join topics t on t.id = p.topic_id
              where p.academic_year_id = $1
                and (exists (select 1 from project_members m where m.project_id = p.id and m.student_id = $2)
                     or (p.advisor_id = $2 and pp.status <> 'draft'))`,
            [year.id, u.id],
          )
          for (const p of plans.rows) {
            p.items.forEach((it, i) => {
              if (!it.due || it.due < from || it.due > to) return
              events.push({
                id: `plan-${p.project_id}-${i}`, kind: 'plan', category: 'plan',
                title: it.title, detail: student ? 'Ажлын төлөвлөгөө' : p.title, starts_at: it.due, ends_at: null, all_day: true,
                location: null, link: student ? '/my-thesis' : `/projects/${p.project_id}`, done: !!it.done,
              })
            })
          }
        }
      }

      // 5. Хэрэглэгчийн нэмсэн үйл явдал
      const custom = await q.query<{
        id: number; title: string; description: string; location: string | null; starts_at: string; ends_at: string | null; all_day: boolean
        audience: Audience; project_id: number | null; created_by: number; creator_name: string; project_title: string | null
      }>(
        `select e.id, e.title, e.description, e.location, e.starts_at, e.ends_at, e.all_day, e.audience, e.project_id, e.created_by,
                cu.full_name as creator_name, t.title as project_title
           from calendar_events e
           join users cu on cu.id = e.created_by
           left join projects p on p.id = e.project_id
           left join topics t on t.id = p.topic_id
          where e.starts_at < $2 and coalesce(e.ends_at, e.starts_at) >= $1
            and (e.created_by = $3
                 or e.audience = 'all'
                 or (e.audience = 'staff' and $4)
                 or (e.audience = 'project' and (p.advisor_id = $3
                     or exists (select 1 from project_members m where m.project_id = e.project_id and m.student_id = $3))))
          order by e.starts_at`,
        [fromTs, toTs, u.id, isTeacher(u.role)],
      )
      for (const e of custom.rows) {
        events.push({
          id: `ev-${e.id}`, kind: 'custom', category: CUSTOM_CATEGORY[e.audience],
          title: e.title, detail: e.project_title, starts_at: new Date(e.starts_at).toISOString(),
          ends_at: e.ends_at ? new Date(e.ends_at).toISOString() : null, all_day: e.all_day, location: e.location,
          link: e.project_id ? (student ? '/my-thesis' : `/projects/${e.project_id}`) : null,
          event_id: e.id, description: e.description, audience: e.audience, project_id: e.project_id, creator_name: e.creator_name,
          can_edit: e.created_by === u.id || (manager && e.audience !== 'personal'),
        })
      }

      // Удирдагч/эрхлэгч төслийн үйл явдал нэмэхэд сонгох төслүүд
      let projects: { id: number; title: string }[] = []
      if (year && (u.role === 'advisor' || manager)) {
        projects = (
          await q.query<{ id: number; title: string }>(
            `select p.id, t.title from projects p join topics t on t.id = p.topic_id
              where p.academic_year_id = $1 and p.status = 'approved' and ($3 or p.advisor_id = $2)
              order by t.title`,
            [year.id, u.id, manager],
          )
        ).rows
      }
      return { events, projects }
    })
    res.json(data)
  })

  r.post('/calendar/events', auth, async (req, res) => {
    const v = eventSchema.parse(req.body)
    const u = req.user!
    const event = await asUser(db, req, async (q) => {
      await assertCanPublish(q, req, v)
      const { rows } = await q.query<{ id: number }>(
        `insert into calendar_events (title, description, location, starts_at, ends_at, all_day, audience, project_id, created_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [v.title, v.description, v.location || null, v.starts_at, v.ends_at ?? null, v.all_day, v.audience, v.audience === 'project' ? v.project_id : null, u.id],
      )
      if (v.audience === 'project' && v.project_id) {
        const when = new Date(v.starts_at).toLocaleString('mn-MN', { timeZone: 'Asia/Ulaanbaatar', month: 'long', day: 'numeric', ...(v.all_day ? {} : { hour: '2-digit', minute: '2-digit' }) })
        await notify(q, await projectMemberIds(q, v.project_id), { kind: 'calendar', title: `Хуанлид нэмэгдлээ: ${v.title}`, body: when, link: '/calendar' }, u.id)
      }
      return { id: rows[0].id }
    })
    res.status(201).json(event)
  })

  async function loadOwned(q: Queryable, req: Request, id: number) {
    const { rows } = await q.query<{ created_by: number; audience: Audience }>(`select created_by, audience from calendar_events where id = $1`, [id])
    const e = rows[0]
    const u = req.user!
    // Бусдын хувийн үйл явдлыг байгаа эсэхийг ч ялгахгүй
    if (!e || (e.audience === 'personal' && e.created_by !== u.id)) throw notFound('Үйл явдал олдсонгүй.')
    if (e.created_by !== u.id && !isManager(u.role)) throw forbidden('Зөвхөн өөрийн нэмсэн үйл явдлыг засна.')
    return e
  }

  r.put('/calendar/events/:id', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = eventSchema.parse(req.body)
    await asUser(db, req, async (q) => {
      await loadOwned(q, req, id)
      await assertCanPublish(q, req, v)
      await q.query(
        `update calendar_events set title = $2, description = $3, location = $4, starts_at = $5, ends_at = $6, all_day = $7, audience = $8, project_id = $9
          where id = $1`,
        [id, v.title, v.description, v.location || null, v.starts_at, v.ends_at ?? null, v.all_day, v.audience, v.audience === 'project' ? v.project_id : null],
      )
    })
    res.status(204).end()
  })

  r.delete('/calendar/events/:id', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    await asUser(db, req, async (q) => {
      await loadOwned(q, req, id)
      await q.query(`delete from calendar_events where id = $1`, [id])
    })
    res.status(204).end()
  })

  return r
}


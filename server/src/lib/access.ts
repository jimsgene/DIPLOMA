// Эрх, идэвхтэй улирал, мэдэгдлийн туслах функцууд
import type { Request } from 'express'
import type { Queryable, Role } from '../db/index.ts'
import { forbidden, HttpError, notFound } from './errors.ts'

export const MANAGERS: Role[] = ['head', 'secretary']
export const STAFF: Role[] = ['advisor', 'head', 'secretary', 'reviewer']
export const isManager = (role: Role) => MANAGERS.includes(role)
export const isStaff = (role: Role) => STAFF.includes(role)
/** Багш, тэнхимийн эрхлэгч, нарийн бичиг (гадны шүүмжлэгчгүй) */
export const isTeacher = (role: Role) => role === 'advisor' || role === 'head' || role === 'secretary'

export interface YearRow {
  id: number
  name: string
  semester: number
  registration_open: boolean
}

export async function activeYear(q: Queryable): Promise<YearRow> {
  const { rows } = await q.query<YearRow>(
    `select id, name, semester, registration_open from academic_years where is_active limit 1`,
  )
  if (!rows[0]) throw new HttpError(409, 'no_active_year', 'Идэвхтэй хичээлийн жил тохируулаагүй байна.')
  return rows[0]
}

export async function assertCanViewProject(q: Queryable, req: Request, projectId: number) {
  const { rows } = await q.query<{ ok: boolean | null }>(
    `select can_view_project(p.id, $2, $3) as ok from projects p where p.id = $1`,
    [projectId, req.user!.id, req.user!.role],
  )
  if (!rows[0]) throw notFound('Төсөл олдсонгүй.')
  if (!rows[0].ok) throw forbidden('Энэ төслийг харах эрх танд байхгүй.')
}

/** Мэдэгдэл үүсгэнэ (Teams-ийн Activity feed-ийн оронд). */
export async function notify(
  q: Queryable,
  userIds: number[],
  n: { kind: string; title: string; body?: string; link?: string },
  exceptUserId?: number,
) {
  const ids = [...new Set(userIds)].filter((id) => id && id !== exceptUserId)
  if (!ids.length) return
  await q.query(
    `insert into notifications (user_id, kind, title, body, link)
     select unnest($1::bigint[]), $2, $3, $4, $5`,
    [ids, n.kind, n.title, n.body ?? '', n.link ?? null],
  )
  if (EMAIL_KINDS.has(n.kind)) await enqueueEmail(q, ids, n)
}

/** Имэйлээр давхар очих мэдэгдлийн төрөл (сэтгэгдэл, таалагдлаа зэргийг имэйлээр явуулахгүй) */
export const EMAIL_KINDS = new Set(['reminder', 'decision', 'grades', 'schedule', 'pre_defense', 'review', 'secretary', 'plan', 'grade', 'registration'])

/** Имэйлийн дараалалд нэмнэ; илгээгч (server/src/lib/mailer.ts) тусад нь ажиллана. Зохиомол @example.com хаягт явуулахгүй. */
export async function enqueueEmail(q: Queryable, userIds: number[], n: { kind: string; title: string; body?: string; link?: string }) {
  await q.query(
    `insert into email_outbox (user_id, to_email, kind, subject, body_html)
     select u.id, u.email, $2, $3, $4
       from users u
      where u.id = any($1::bigint[]) and u.is_active and lower(u.email) not like '%@example.com'`,
    [userIds, n.kind, n.title, JSON.stringify({ body: n.body ?? '', link: n.link ?? null })],
  )
}

export async function projectMemberIds(q: Queryable, projectId: number): Promise<number[]> {
  const { rows } = await q.query<{ student_id: number }>(`select student_id from project_members where project_id = $1`, [projectId])
  return rows.map((r) => r.student_id)
}

export async function managerIds(q: Queryable): Promise<number[]> {
  const { rows } = await q.query<{ id: number }>(`select id from users where role in ('head', 'secretary') and is_active`)
  return rows.map((r) => r.id)
}

/** Монгол үгийн илийн тийн ялгал (үзлэг → үзлэгийн, хамгаалалт → хамгаалалтын, шүүмж → шүүмжийн). */
export function genitive(name: string): string {
  const back = /[аоуы]/i.test(name.split(/\s+/).pop() ?? '')
  if (name.endsWith('н')) return name + (back ? 'ы' : 'ий')
  return name + (back ? 'ын' : 'ийн')
}

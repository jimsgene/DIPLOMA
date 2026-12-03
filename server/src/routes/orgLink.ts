// Байгууллагад илгээх сэдвийн сангийн холбоос: тэнхим үүсгэнэ, байгууллага нэвтрэлтгүйгээр харж, сэдэв санал болгоно
import { randomBytes } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import type { Config } from '../config.ts'
import { ANONYMOUS, type Database, type Queryable } from '../db/index.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear, managerIds, notify } from '../lib/access.ts'
import { HttpError, notFound } from '../lib/errors.ts'

const req = (msg: string, min = 1, max = 300) =>
  z.string({ error: msg }).trim().min(min, { error: msg }).max(max, { error: `${max} тэмдэгтээс ихгүй байна.` })

const proposalSchema = z.object({
  organization: req('Байгууллагын нэрийг оруулна уу.', 2, 200),
  contact_name: req('Холбоо барих хүний нэрийг оруулна уу.', 2, 120),
  contact_email: z.email({ error: 'Имэйл хаяг буруу байна.' }).max(200),
  contact_phone: z.string().trim().max(40).default(''),
  thesis_type: req('Дипломын төрлийг сонгоно уу.'),
  title: req('Сэдвийн нэр хамгийн багадаа 5 тэмдэгт байна.', 5, 300),
  problem: z.string().trim().max(4000).default(''),
  expected_result: z.string().trim().max(4000).default(''),
  // Робот бөглөдөг далд талбар
  website: z.string().max(200).optional(),
})

/** IP тутамд цагт 10 санал (санах ойд; нэг сервер) */
const HOUR = 60 * 60 * 1000
function createLimiter(max = 10) {
  const hits = new Map<string, number[]>()
  return (key: string) => {
    const now = Date.now()
    const list = (hits.get(key) ?? []).filter((t) => now - t < HOUR)
    if (list.length >= max) throw new HttpError(429, 'too_many', 'Хэт олон санал илгээлээ. Түр хүлээгээд дахин оролдоно уу.')
    list.push(now)
    hits.set(key, list)
  }
}

async function activeLink(q: Queryable, token: string) {
  const { rows } = await q.query<{ token: string; academic_year_id: number; created_by: number; year_name: string }>(
    `select l.token, l.academic_year_id, l.created_by, y.name as year_name
       from org_links l join academic_years y on y.id = l.academic_year_id
      where l.token = $1 and l.revoked_at is null and y.is_active`,
    [token],
  )
  if (!rows[0]) throw notFound('Холбоос хүчингүй эсвэл хаагдсан байна. Тэнхимээс шинэ холбоос авна уу.')
  return rows[0]
}

export function orgLinkRouter(db: Database, config: Config): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)
  const manager = requireRole('head', 'secretary')
  const limit = createLimiter()

  // ---------------------------------------------------------------- тэнхим: холбоос удирдах
  r.get('/topics-org-link', auth, manager, async (req, res) => {
    const token = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const { rows } = await q.query<{ token: string }>(`select token from org_links where academic_year_id = $1 and revoked_at is null`, [year.id])
      return rows[0]?.token ?? null
    })
    res.json({ token })
  })

  // Шинэ холбоос (хуучин нь хүчингүй болно)
  r.post('/topics-org-link', auth, manager, async (req, res) => {
    const token = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      await q.query(`update org_links set revoked_at = now() where academic_year_id = $1 and revoked_at is null`, [year.id])
      const t = randomBytes(18).toString('base64url')
      await q.query(`insert into org_links (token, academic_year_id, created_by) values ($1, $2, $3)`, [t, year.id, req.user!.id])
      return t
    })
    res.status(201).json({ token })
  })

  r.delete('/topics-org-link', auth, manager, async (req, res) => {
    await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      await q.query(`update org_links set revoked_at = now() where academic_year_id = $1 and revoked_at is null`, [year.id])
    })
    res.status(204).end()
  })

  // ---------------------------------------------------------------- байгууллага: нэвтрэлтгүй
  r.get('/public/org/:token', async (req, res) => {
    const data = await db.tx(ANONYMOUS, async (q) => {
      const link = await activeLink(q, req.params.token)
      const types = (await q.query(`select code, name from thesis_types order by name`)).rows
      // Багш нарт зориулсан (staff_only) ба сонгогдсон сэдвийг харуулахгүй
      const topics = (
        await q.query(
          `select t.id, t.title, tt.name as thesis_type_name, t.direction, t.organization
             from topics t join thesis_types tt on tt.code = t.thesis_type
            where t.academic_year_id = $1 and t.status = 'open' and not t.staff_only and t.selected_students = ''
              and not exists (select 1 from projects p where p.topic_id = t.id)
            order by t.created_at desc`,
          [link.academic_year_id],
        )
      ).rows
      return { year: link.year_name, thesis_types: types, topics }
    })
    res.json(data)
  })

  r.post('/public/org/:token/topics', async (req, res) => {
    const v = proposalSchema.parse(req.body)
    if (v.website) return void res.status(201).json({ ok: true })
    limit(req.ip ?? 'unknown')
    await db.tx(ANONYMOUS, async (q) => {
      const link = await activeLink(q, req.params.token)
      const ok = await q.query(`select 1 from thesis_types where code = $1`, [v.thesis_type])
      if (!ok.rows[0]) throw new HttpError(400, 'validation', 'Дипломын төрлийг сонгоно уу.', { thesis_type: 'Дипломын төрлийг сонгоно уу.' })
      const contact = [v.contact_name, v.contact_email, v.contact_phone].filter(Boolean).join(' · ')
      const { rows } = await q.query<{ id: number }>(
        `insert into topics (academic_year_id, thesis_type, title, problem, expected_result, organization, proposed_by, status, org_contact, org_link)
         values ($1, $2, $3, $4, $5, $6, $7, 'proposed', $8, $9) returning id`,
        [link.academic_year_id, v.thesis_type, v.title, v.problem, v.expected_result, v.organization, link.created_by, contact, link.token],
      )
      await notify(q, await managerIds(q), {
        kind: 'topic',
        title: `${v.organization} байгууллага сэдэв санал болголоо: «${v.title}»`,
        link: `/topics/${rows[0].id}`,
      })
    })
    res.status(201).json({ ok: true })
  })

  return r
}

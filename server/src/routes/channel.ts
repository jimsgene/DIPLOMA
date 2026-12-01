// Үндсэн суваг: багш нарын мэдэгдэл, үзлэгийн даалгаврын пост, хавсралт, сэтгэгдэл, таалагдлаа
// (Teams channel, Facebook group-ийн оронд). Оюутны файл нь /projects/:id/milestones/:mid/submissions-ээр орж AI-аар шалгагдана.
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import { sniffMime } from '../ai/extract.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { activeYear, isManager, notify } from '../lib/access.ts'
import { forbidden, HttpError, notFound } from '../lib/errors.ts'
import { MAX_UPLOAD_BYTES } from './work.ts'
import { idParam } from './schemas.ts'

const postSchema = z
  .object({
    kind: z.enum(['announcement', 'assignment'], { error: 'Постын төрөл буруу байна.' }).default('announcement'),
    title: z.string({ error: 'Гарчиг бичнэ үү.' }).trim().min(2, { error: 'Гарчиг бичнэ үү.' }).max(200),
    body: z.string().trim().max(10000).default(''),
    milestone_id: z.coerce.number().int().positive().optional(),
    pinned: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),
  })
  .refine((v) => v.kind !== 'assignment' || v.milestone_id, { error: 'Даалгаврыг аль үзлэгт холбохыг сонгоно уу.', path: ['milestone_id'] })

const commentSchema = z.object({ body: z.string({ error: 'Сэтгэгдлээ бичнэ үү.' }).trim().min(1, { error: 'Сэтгэгдлээ бичнэ үү.' }).max(4000) })

async function myProjectId(q: Queryable, userId: number, yearId: number): Promise<number | null> {
  const { rows } = await q.query<{ id: number }>(
    `select p.id from projects p join project_members m on m.project_id = p.id where m.student_id = $1 and p.academic_year_id = $2`,
    [userId, yearId],
  )
  return rows[0]?.id ?? null
}

export function channelRouter(db: Database, config: Config): Router {
  const r = Router()
  const auth = requireAuth(db, config.jwtSecret)
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 5 } })

  r.get('/channel', auth, async (req, res) => {
    const u = req.user!
    const data = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const projectId = u.role === 'student' ? await myProjectId(q, u.id, year.id) : null
      const { rows } = await q.query(
        `select p.id, p.kind, p.title, p.body, p.pinned, p.created_at, p.updated_at,
                p.author_id, a.full_name as author_name, a.role as author_role, a.position as author_position,
                p.milestone_id, m.name as milestone_name, m.code as milestone_code, m.due_date, m.is_open, m.max_score,
                (select count(*)::int from criteria c where c.milestone_id = p.milestone_id) as criteria_count,
                coalesce((select json_agg(json_build_object('id', f.id, 'file_name', f.file_name, 'mime_type', f.mime_type, 'size_bytes', f.size_bytes) order by f.id)
                            from post_attachments f where f.post_id = p.id), '[]'::json) as attachments,
                (select count(*)::int from post_comments c where c.post_id = p.id) as comment_count,
                (select count(*)::int from post_reactions x where x.post_id = p.id) as reaction_count,
                exists (select 1 from post_reactions x where x.post_id = p.id and x.user_id = $2) as reacted
           from posts p
           join users a on a.id = p.author_id
           left join milestones m on m.id = p.milestone_id
          where p.academic_year_id = $1
          order by p.pinned desc, p.created_at desc
          limit 60`,
        [year.id, u.id],
      )
      const milestoneIds = [...new Set(rows.map((p) => (p as { milestone_id: number | null }).milestone_id).filter(Boolean))] as number[]
      let mine: Record<number, unknown> = {}
      let stats: Record<number, unknown> = {}
      if (milestoneIds.length && u.role === 'student' && projectId) {
        const s = await q.query<{ milestone_id: number }>(
          `select m.id as milestone_id, ls.id as submission_id, ls.version, ls.file_name, ls.created_at as submitted_at,
                  (ls.created_at::date > m.due_date) as is_late, a.status as ai_status, a.overall_percent as ai_percent,
                  v.points, v.evaluator_count, pr.status as project_status
             from milestones m
             join projects pr on pr.id = $2
             left join lateral (select s.* from submissions s where s.project_id = $2 and s.milestone_id = m.id order by s.version desc limit 1) ls on true
             left join ai_checks a on a.submission_id = ls.id
             left join v_milestone_scores v on v.project_id = $2 and v.milestone_id = m.id
            where m.id = any($1::bigint[])`,
          [milestoneIds, projectId],
        )
        mine = Object.fromEntries(s.rows.map((x) => [x.milestone_id, x]))
      }
      if (milestoneIds.length && u.role !== 'student') {
        const s = await q.query<{ milestone_id: number }>(
          `select m.id as milestone_id,
                  count(distinct p.id)::int as project_count,
                  count(distinct s.project_id)::int as submitted_count,
                  count(distinct e.project_id) filter (where e.evaluator_id = $2 and e.status = 'submitted')::int as graded_by_me,
                  count(distinct e.project_id) filter (where e.status = 'submitted')::int as graded_count,
                  round(avg(a.overall_percent), 1) as avg_ai_percent
             from milestones m
             left join projects p on p.academic_year_id = m.academic_year_id and p.status = 'approved' and can_view_project(p.id, $2, $3)
             left join submissions s on s.project_id = p.id and s.milestone_id = m.id
             left join ai_checks a on a.submission_id = s.id and a.status = 'done'
             left join evaluations e on e.project_id = p.id and e.milestone_id = m.id
            where m.id = any($1::bigint[])
            group by m.id`,
          [milestoneIds, u.id, u.role],
        )
        stats = Object.fromEntries(s.rows.map((x) => [x.milestone_id, x]))
      }
      return {
        project_id: projectId,
        posts: rows.map((p) => {
          const mid = (p as { milestone_id: number | null }).milestone_id
          return { ...p, my_submission: mid ? (mine[mid] ?? null) : null, stats: mid ? (stats[mid] ?? null) : null }
        }),
      }
    })
    res.json(data)
  })

  r.post('/channel', auth, requireRole('advisor', 'head', 'secretary'), upload.array('files', 5), async (req, res) => {
    const v = postSchema.parse(req.body)
    const u = req.user!
    if (v.pinned && !isManager(u.role)) throw forbidden('Постыг зөвхөн тэнхим дээр нь тогтооно.')
    const files = (req.files as Express.Multer.File[] | undefined) ?? []
    const prepared = files.map((f) => {
      const fileName = Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 200)
      const mime = sniffMime(f.buffer, fileName, { allowXlsx: true })
      if (!mime) throw new HttpError(400, 'validation', `«${fileName}»: зөвхөн PDF, DOCX, PPTX, XLSX файл хавсаргана.`, { files: 'Зөвхөн PDF, DOCX, PPTX, XLSX.' })
      return { f, fileName, mime, key: `posts/${randomUUID()}.${fileName.toLowerCase().split('.').pop()}` }
    })
    if (prepared.length) await mkdir(join(config.uploadDir, 'posts'), { recursive: true })
    for (const p of prepared) await writeFile(join(config.uploadDir, p.key), p.f.buffer)

    const id = await asUser(db, req, async (q) => {
      const year = await activeYear(q)
      const { rows } = await q.query<{ id: number }>(
        `insert into posts (academic_year_id, author_id, kind, title, body, milestone_id, pinned) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [year.id, u.id, v.kind, v.title, v.body, v.kind === 'assignment' ? v.milestone_id : (v.milestone_id ?? null), v.pinned],
      )
      for (const p of prepared) {
        await q.query(`insert into post_attachments (post_id, file_name, storage_key, mime_type, size_bytes) values ($1, $2, $3, $4, $5)`, [
          rows[0].id,
          p.fileName,
          p.key,
          p.mime,
          p.f.size,
        ])
      }
      const audience = await q.query<{ id: number }>(
        v.kind === 'assignment'
          ? `select id from users where is_active and role = 'student'`
          : `select id from users where is_active`,
      )
      await notify(
        q,
        audience.rows.map((x) => x.id),
        { kind: 'post', title: `${u.full_name}: ${v.kind === 'assignment' ? 'шинэ даалгавар — ' : ''}${v.title}`, body: v.body.slice(0, 140), link: `/channel#post-${rows[0].id}` },
        u.id,
      )
      return rows[0].id
    })
    res.status(201).json({ post: { id } })
  })

  r.patch('/channel/:id', auth, requireRole('advisor', 'head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = z.object({ title: z.string().trim().min(2).max(200), body: z.string().trim().max(10000), pinned: z.boolean() }).partial().parse(req.body)
    await asUser(db, req, async (q) => {
      const { rows } = await q.query<{ author_id: number }>(`select author_id from posts where id = $1`, [id])
      if (!rows[0]) throw notFound('Пост олдсонгүй.')
      if (v.pinned !== undefined && !isManager(req.user!.role)) throw forbidden('Постыг зөвхөн тэнхим дээр нь тогтооно.')
      if ((v.title !== undefined || v.body !== undefined) && rows[0].author_id !== req.user!.id) throw forbidden('Зөвхөн зохиогч засна.')
      const sets: string[] = []
      const params: unknown[] = []
      for (const [k, val] of Object.entries(v)) {
        params.push(val)
        sets.push(`${k} = $${params.length}`)
      }
      if (!sets.length) return
      params.push(id)
      await q.query(`update posts set ${sets.join(', ')} where id = $${params.length}`, params)
    })
    res.status(204).end()
  })

  r.delete('/channel/:id', auth, requireRole('advisor', 'head', 'secretary'), async (req, res) => {
    const id = idParam.parse(req.params.id)
    await asUser(db, req, async (q) => {
      const { rows } = await q.query<{ author_id: number }>(`select author_id from posts where id = $1`, [id])
      if (!rows[0]) throw notFound('Пост олдсонгүй.')
      if (rows[0].author_id !== req.user!.id && !isManager(req.user!.role)) throw forbidden('Зөвхөн зохиогч эсвэл тэнхим устгана.')
      // Оюутны илгээмж submissions-д хадгалагдсан хэвээр үлдэнэ
      await q.query(`delete from posts where id = $1`, [id])
    })
    res.status(204).end()
  })

  r.get('/channel/:id/comments', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const rows = await asUser(db, req, async (q) =>
      (
        await q.query(
          `select c.id, c.body, c.created_at, c.author_id, a.full_name as author_name, a.role as author_role
             from post_comments c join users a on a.id = c.author_id where c.post_id = $1 order by c.created_at`,
          [id],
        )
      ).rows,
    )
    res.json({ comments: rows })
  })

  r.post('/channel/:id/comments', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const { body } = commentSchema.parse(req.body)
    const u = req.user!
    const row = await asUser(db, req, async (q) => {
      const post = await q.query<{ author_id: number; title: string }>(`select author_id, title from posts where id = $1`, [id])
      if (!post.rows[0]) throw notFound('Пост олдсонгүй.')
      const { rows } = await q.query(
        `insert into post_comments (post_id, author_id, body) values ($1, $2, $3) returning id, body, created_at, author_id`,
        [id, u.id, body],
      )
      await notify(q, [post.rows[0].author_id], { kind: 'post_comment', title: `${u.full_name} «${post.rows[0].title}» постод сэтгэгдэл бичлээ`, body: body.slice(0, 140), link: `/channel#post-${id}` }, u.id)
      return { ...rows[0], author_name: u.full_name, author_role: u.role }
    })
    res.status(201).json({ comment: row })
  })

  r.post('/channel/:id/react', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const result = await asUser(db, req, async (q) => {
      const del = await q.query(`delete from post_reactions where post_id = $1 and user_id = $2 returning post_id`, [id, req.user!.id])
      if (!del.rows.length) await q.query(`insert into post_reactions (post_id, user_id) values ($1, $2)`, [id, req.user!.id])
      const c = await q.query<{ n: number }>(`select count(*)::int n from post_reactions where post_id = $1`, [id])
      return { reacted: del.rows.length === 0, reaction_count: c.rows[0].n }
    })
    res.json(result)
  })

  r.get('/channel/attachments/:id/file', auth, async (req, res) => {
    const id = idParam.parse(req.params.id)
    const f = await asUser(db, req, async (q) => {
      const { rows } = await q.query<{ file_name: string; storage_key: string; mime_type: string }>(
        `select file_name, storage_key, mime_type from post_attachments where id = $1`,
        [id],
      )
      if (!rows[0]) throw notFound('Файл олдсонгүй.')
      return rows[0]
    })
    const buffer = await readFile(join(config.uploadDir, f.storage_key)).catch(() => {
      throw notFound('Файл серверт олдсонгүй.')
    })
    res.setHeader('Content-Type', f.mime_type)
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.file_name)}`)
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(buffer)
  })

  return r
}

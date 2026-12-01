// UC1 — хэрэглэгч удирдах: жагсаах, үүсгэх, эрх/мэдээлэл өөрчлөх, нууц үг шинэчлэх (FR-02, FR-03)
// Зөвхөн нарийн бичиг ба тэнхимийн эрхлэгч.
import { Router } from 'express'
import type { Config } from '../config.ts'
import type { Database } from '../db/index.ts'
import { forbidden, notFound } from '../lib/errors.ts'
import { asUser, requireAuth, requireRole } from '../auth/middleware.ts'
import { hashPassword } from '../auth/tokens.ts'
import { createUserSchema, idParam, listUsersQuery, resetPasswordSchema, updateUserSchema, USER_COLUMNS } from './schemas.ts'

export function usersRouter(db: Database, config: Config): Router {
  const r = Router()
  r.use(requireAuth(db, config.jwtSecret), requireRole('secretary', 'head'))

  r.get('/', async (req, res) => {
    const f = listUsersQuery.parse(req.query)
    const where: string[] = []
    const params: unknown[] = []
    if (f.role) {
      params.push(f.role)
      where.push(`role = $${params.length}`)
    }
    if (f.active) {
      params.push(f.active === 'true')
      where.push(`is_active = $${params.length}`)
    }
    if (f.q) {
      params.push(`%${f.q.toLowerCase()}%`)
      where.push(`(lower(full_name) like $${params.length} or lower(email) like $${params.length} or lower(coalesce(student_code, '')) like $${params.length})`)
    }
    const sql = `select ${USER_COLUMNS} from users ${where.length ? `where ${where.join(' and ')}` : ''} order by role, full_name`
    const { rows } = await asUser(db, req, (q) => q.query(sql, params))
    res.json({ users: rows })
  })

  r.post('/', async (req, res) => {
    const v = createUserSchema.parse(req.body)
    const hash = await hashPassword(v.password, config.bcryptCost)
    const { rows } = await asUser(db, req, (q) =>
      q.query(
        `insert into users (email, password_hash, full_name, role, student_code, phone, position, organization)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning ${USER_COLUMNS}`,
        [v.email, hash, v.full_name, v.role, v.role === 'student' ? v.student_code : (v.student_code ?? null), v.phone ?? null, v.position ?? null, v.organization ?? null],
      ),
    )
    res.status(201).json({ user: rows[0] })
  })

  r.patch('/:id', async (req, res) => {
    const id = idParam.parse(req.params.id)
    const v = updateUserSchema.parse(req.body)
    if (id === req.user!.id && (v.role !== undefined || v.is_active === false)) {
      throw forbidden('Өөрийн эрх, идэвхтэй байдлыг өөрчлөх боломжгүй.')
    }
    const sets: string[] = []
    const params: unknown[] = []
    for (const [key, value] of Object.entries(v)) {
      params.push(value)
      sets.push(`${key} = $${params.length}`)
    }
    params.push(id)
    const { rows } = await asUser(db, req, (q) =>
      q.query(`update users set ${sets.join(', ')} where id = $${params.length} returning ${USER_COLUMNS}`, params),
    )
    if (!rows[0]) throw notFound('Хэрэглэгч олдсонгүй.')
    res.json({ user: rows[0] })
  })

  r.post('/:id/reset-password', async (req, res) => {
    const id = idParam.parse(req.params.id)
    const { password } = resetPasswordSchema.parse(req.body)
    const hash = await hashPassword(password, config.bcryptCost)
    const { rows } = await asUser(db, req, (q) => q.query(`update users set password_hash = $1 where id = $2 returning id`, [hash, id]))
    if (!rows[0]) throw notFound('Хэрэглэгч олдсонгүй.')
    res.status(204).end()
  })

  return r
}

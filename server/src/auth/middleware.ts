import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { ANONYMOUS, type Database, type Queryable, type Role } from '../db/index.ts'
import { forbidden, unauthorized } from '../lib/errors.ts'
import { verifyToken } from './tokens.ts'

export interface AuthUser {
  id: number
  email: string
  full_name: string
  role: Role
  student_code: string | null
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser
  }
}

/** Bearer токеныг шалгаж, хэрэглэгчийг DB-ээс (идэвхтэй эсэх, одоогийн эрх) ачаална. */
export function requireAuth(db: Database, jwtSecret: string): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : ''
    const payload = token ? verifyToken(jwtSecret, token) : null
    if (!payload) return next(unauthorized())
    const { rows } = await db.tx(ANONYMOUS, (q) =>
      q.query<AuthUser & { is_active: boolean }>(
        `select id, email, full_name, role, student_code, is_active from users where id = $1`,
        [Number(payload.sub)],
      ),
    )
    const u = rows[0]
    if (!u || !u.is_active) return next(unauthorized('Таны бүртгэл идэвхгүй эсвэл устгагдсан байна.'))
    // Эрх өөрчлөгдсөн бол хуучин токен хүчингүй (FR-03)
    if (u.role !== payload.role) return next(unauthorized('Таны эрх өөрчлөгдсөн тул дахин нэвтэрнэ үү.'))
    req.user = { id: u.id, email: u.email, full_name: u.full_name, role: u.role, student_code: u.student_code }
    next()
  }
}

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized())
    if (!roles.includes(req.user.role)) return next(forbidden())
    next()
  }
}

/** Нэвтэрсэн хэрэглэгчийн нэрээр транзакц ажиллуулна (аудит, trigger-ийн эрх). */
export function asUser<T>(db: Database, req: Request, fn: (q: Queryable) => Promise<T>): Promise<T> {
  if (!req.user) throw unauthorized()
  return db.tx({ userId: req.user.id, role: req.user.role }, fn)
}

import type { ErrorRequestHandler, RequestHandler } from 'express'
import { ZodError } from 'zod'

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message)
  }
}

export const unauthorized = (msg = 'Нэвтрэх шаардлагатай.') => new HttpError(401, 'unauthorized', msg)
export const forbidden = (msg = 'Энэ үйлдлийг хийх эрх танд байхгүй.') => new HttpError(403, 'forbidden', msg)
export const notFound = (msg = 'Бүртгэл олдсонгүй.') => new HttpError(404, 'not_found', msg)

interface PgLikeError {
  code?: string
  message?: string
  constraint?: string
}

/** PostgreSQL-ийн алдааг HTTP хариу болгоно. Trigger-ийн монгол мессежийг хэвээр дамжуулна. */
function fromPg(err: PgLikeError): HttpError | null {
  switch (err.code) {
    case '23505':
      return new HttpError(409, 'conflict', 'Ийм бүртгэл аль хэдийн байна.')
    case '23503':
      return new HttpError(400, 'invalid_reference', 'Холбогдох бүртгэл олдсонгүй.')
    case '23514':
      return err.constraint
        ? new HttpError(400, 'rule_violation', 'Өгөгдөл дүрэм зөрчсөн байна.', { constraint: err.constraint })
        : new HttpError(400, 'rule_violation', err.message ?? 'Өгөгдөл дүрэм зөрчсөн байна.')
    case '42501':
      return new HttpError(403, 'forbidden', err.message ?? 'Энэ үйлдлийг хийх эрх танд байхгүй.')
    case 'P0002':
      return new HttpError(404, 'not_found', err.message ?? 'Бүртгэл олдсонгүй.')
    default:
      return null
  }
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(notFound('Ийм хаяг алга.'))

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let httpErr: HttpError | null = null
  if (err instanceof HttpError) httpErr = err
  else if (err instanceof ZodError) {
    const fields: Record<string, string> = {}
    for (const issue of err.issues) fields[issue.path.join('.') || '_'] ??= issue.message
    httpErr = new HttpError(400, 'validation', 'Оруулсан мэдээллээ шалгана уу.', fields)
  } else if (err && typeof err === 'object' && 'name' in err && err.name === 'MulterError') {
    const code = (err as { code?: string }).code
    httpErr =
      code === 'LIMIT_FILE_SIZE'
        ? new HttpError(413, 'file_too_large', 'Файлын хэмжээ 20 MB-аас хэтэрсэн байна.', { file: 'Файлын хэмжээ 20 MB-аас хэтэрсэн байна.' })
        : new HttpError(400, 'upload', 'Файл илгээхэд алдаа гарлаа. Нэг файл сонгоно уу.')
  } else if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.parse.failed') {
    httpErr = new HttpError(400, 'bad_json', 'Хүсэлтийн өгөгдөл буруу байна.')
  } else if (err && typeof err === 'object') httpErr = fromPg(err as PgLikeError)

  if (!httpErr) {
    console.error(err)
    httpErr = new HttpError(500, 'internal', 'Серверийн алдаа гарлаа. Дахин оролдоно уу.')
  }
  res.status(httpErr.status).json({ error: { code: httpErr.code, message: httpErr.message, fields: httpErr.fields } })
}

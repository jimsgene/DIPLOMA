import { existsSync } from 'node:fs'
import { join } from 'node:path'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import type { Config } from './config.ts'
import type { Database } from './db/index.ts'
import { createDbLoginLimiter, type LoginLimiter } from './auth/loginLimiter.ts'
import { errorHandler, notFoundHandler } from './lib/errors.ts'
import { authRouter } from './routes/auth.ts'
import { usersRouter } from './routes/users.ts'
import { metaRouter } from './routes/meta.ts'
import { topicsRouter } from './routes/topics.ts'
import { orgLinkRouter } from './routes/orgLink.ts'
import { notebookRouter } from './routes/notebook.ts'
import { workRouter } from './routes/work.ts'
import { adminRouter } from './routes/admin.ts'
import { channelRouter } from './routes/channel.ts'
import { reportsRouter } from './routes/reports.ts'
import { processRouter } from './routes/process.ts'
import { secretaryRouter } from './routes/secretary.ts'
import { calendarRouter } from './routes/calendar.ts'
import { selfAssessmentRouter } from './routes/selfAssessment.ts'
import { createAiQueue, type AiQueue } from './ai/analyze.ts'
import { microsoftRouter } from './routes/microsoft.ts'
import { createMicrosoftAuth, type MicrosoftAuth } from './lib/m365.ts'
import { createMailer, type Mailer } from './lib/mailer.ts'

export interface AppDeps {
  db: Database
  config: Config
  limiter?: LoginLimiter
  ai?: AiQueue
  /** Microsoft 365 нэвтрэлт (тестэд хуурамчаар орлуулна); null — идэвхгүй */
  microsoft?: MicrosoftAuth | null
  /** Имэйл илгээгч (Microsoft-оор нэвтрэх OTP); null — илгээхгүй */
  mailer?: Mailer | null
}

export function createApp({ db, config, limiter = createDbLoginLimiter(db), ai = createAiQueue(db, config), microsoft = createMicrosoftAuth(config), mailer = createMailer(config) }: AppDeps) {
  const app = express()
  app.disable('x-powered-by')
  app.use(
    helmet({
      contentSecurityPolicy: {
        // Илгээсэн PDF-ийг blob: URL-аар iframe-д, зургийг blob:-оор харуулна
        directives: { 'img-src': ["'self'", 'data:', 'blob:'], 'frame-src': ["'self'", 'blob:'], 'object-src': ["'none'"] },
      },
    }),
  )
  app.use(cors({ origin: config.corsOrigin }))
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' })
  })
  app.use('/api/auth', authRouter(db, config, limiter))
  app.use('/api/auth', microsoftRouter(db, config, microsoft, mailer))
  app.use('/api/users', usersRouter(db, config))
  app.use('/api', metaRouter(db, config))
  app.use('/api', orgLinkRouter(db, config))
  app.use('/api', topicsRouter(db, config))
  app.use('/api', workRouter(db, config, ai))
  app.use('/api', notebookRouter(db, config))
  app.use('/api', adminRouter(db, config))
  app.use('/api', channelRouter(db, config))
  app.use('/api', reportsRouter(db, config))
  app.use('/api', processRouter(db, config))
  app.use('/api', secretaryRouter(db, config))
  app.use('/api', calendarRouter(db, config))
  app.use('/api', selfAssessmentRouter(db, config))

  // Cloud-д нэг сервер: бэлэн frontend (npm run build → dist/)-ийг энэ API өөрөө дамжуулна
  if (config.webDir && existsSync(join(config.webDir, 'index.html'))) {
    const webDir = config.webDir
    app.use(express.static(webDir, { index: false, maxAge: '1h' }))
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(webDir, 'index.html')))
  }

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

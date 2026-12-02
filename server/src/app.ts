import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import type { Config } from './config.ts'
import type { Database } from './db/index.ts'
import { createLoginLimiter, type LoginLimiter } from './auth/loginLimiter.ts'
import { errorHandler, notFoundHandler } from './lib/errors.ts'
import { authRouter } from './routes/auth.ts'
import { usersRouter } from './routes/users.ts'
import { metaRouter } from './routes/meta.ts'
import { topicsRouter } from './routes/topics.ts'
import { workRouter } from './routes/work.ts'
import { adminRouter } from './routes/admin.ts'
import { channelRouter } from './routes/channel.ts'
import { reportsRouter } from './routes/reports.ts'
import { processRouter } from './routes/process.ts'
import { createAiQueue, type AiQueue } from './ai/analyze.ts'

export interface AppDeps {
  db: Database
  config: Config
  limiter?: LoginLimiter
  ai?: AiQueue
}

export function createApp({ db, config, limiter = createLoginLimiter(), ai = createAiQueue(db, config) }: AppDeps) {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  app.use(cors({ origin: config.corsOrigin }))
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' })
  })
  app.use('/api/auth', authRouter(db, config, limiter))
  app.use('/api/users', usersRouter(db, config))
  app.use('/api', metaRouter(db, config))
  app.use('/api', topicsRouter(db, config))
  app.use('/api', workRouter(db, config, ai))
  app.use('/api', adminRouter(db, config))
  app.use('/api', channelRouter(db, config))
  app.use('/api', reportsRouter(db, config))
  app.use('/api', processRouter(db, config))

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

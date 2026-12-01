import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import type { Config } from './config.ts'
import type { Database } from './db/index.ts'
import { createLoginLimiter, type LoginLimiter } from './auth/loginLimiter.ts'
import { errorHandler, notFoundHandler } from './lib/errors.ts'
import { authRouter } from './routes/auth.ts'
import { usersRouter } from './routes/users.ts'

export interface AppDeps {
  db: Database
  config: Config
  limiter?: LoginLimiter
}

export function createApp({ db, config, limiter = createLoginLimiter() }: AppDeps) {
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

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

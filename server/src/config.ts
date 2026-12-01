import 'dotenv/config'

export interface Config {
  port: number
  jwtSecret: string
  jwtExpiresIn: string
  databaseUrl: string | null
  pgliteDir: string
  corsOrigin: string
  bcryptCost: number
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = env.JWT_SECRET ?? ''
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET орчны хувьсагч 32-оос доошгүй тэмдэгттэй байх ёстой (.env файлыг шалгана уу).')
  }
  return {
    port: Number(env.PORT ?? 4000),
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN ?? '8h',
    databaseUrl: env.DATABASE_URL || null,
    pgliteDir: env.PGLITE_DIR ?? 'server/.data/pglite',
    corsOrigin: env.CORS_ORIGIN ?? 'http://localhost:5173',
    bcryptCost: Number(env.BCRYPT_COST ?? 10),
  }
}

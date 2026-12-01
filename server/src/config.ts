import 'dotenv/config'

export interface Config {
  port: number
  jwtSecret: string
  jwtExpiresIn: string
  databaseUrl: string | null
  /** PostgreSQL ашиглах эсэх: DATABASE_URL эсвэл PGHOST/PGPASSWORD тохируулсан бол */
  usePostgres: boolean
  pgliteDir: string
  corsOrigin: string
  bcryptCost: number
  /** Илгээсэн материал хадгалах хавтас */
  uploadDir: string
  /** 'claude' — Claude API (ANTHROPIC_API_KEY шаардлагатай), 'heuristic' — локал түлхүүр үгийн шалгалт */
  aiEngine: 'claude' | 'heuristic'
  aiModel: string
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
    usePostgres: Boolean(env.DATABASE_URL || env.PGPASSWORD || env.PGHOST),
    pgliteDir: env.PGLITE_DIR ?? 'server/.data/pglite',
    corsOrigin: env.CORS_ORIGIN ?? 'http://localhost:5173',
    bcryptCost: Number(env.BCRYPT_COST ?? 10),
    uploadDir: env.UPLOAD_DIR ?? 'server/.data/uploads',
    // AI_ENGINE тохируулаагүй бол ANTHROPIC_API_KEY байгаа эсэхээр шийднэ
    aiEngine: (env.AI_ENGINE ?? (env.ANTHROPIC_API_KEY ? 'claude' : 'heuristic')) === 'claude' ? 'claude' : 'heuristic',
    aiModel: env.AI_MODEL ?? 'claude-opus-5-5',
  }
}

import 'dotenv/config'
import { resolve } from 'node:path'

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
  /** SERVE_WEB=1 үед API нь dist/ (бэлэн frontend)-ийг дамжуулна — cloud-д нэг сервер */
  webDir: string | null
  /** Хэрэглэгчийн хөтчөөс нээх сайтын хаяг (имэйлийн холбоос, Microsoft-оос буцах) */
  appUrl: string
  /** Microsoft 365 (Entra ID) нэвтрэлт — бүх утга өгөгдсөн үед л идэвхжинэ */
  microsoft: {
    clientId: string
    clientSecret: string
    /** СЭЗИС-ийн tenant ID (GUID) — зөвхөн тэр байгууллагын бүртгэлээр нэвтрүүлнэ */
    tenantId: string
    redirectUri: string
    /** Зөвшөөрөх имэйлийн домэйн (жишээ: ufe.edu.mn) */
    allowedDomains: string[]
  } | null
  /**
   * Имэйл: outlook — холбосон Outlook хайрцгаас (Graph, delegated Mail.Send; `npm run mail:connect`),
   * graph — тэнхимийн хайрцгаас (application Mail.Send, админы зөвшөөрөлтэй), log — консолд хэвлэнэ, none — илгээхгүй
   */
  mail: { provider: 'outlook' | 'graph' | 'log' | 'none'; from: string; tokenFile: string }
  /** Файл: local — сервер дээрх хавтас, azure — Azure Blob Storage */
  storage: { provider: 'local' | 'azure'; azureConnectionString: string; azureContainer: string }
  /** Оюутан өөрөө бүртгүүлэхэд зөвшөөрөх сургуулийн имэйлийн домэйн. Хоосон бол өөрийн бүртгэл хаалттай. */
  signupDomains: string[]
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
    webDir: env.SERVE_WEB === '1' ? resolve(env.WEB_DIR ?? 'dist') : null,
    appUrl: (env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
    microsoft:
      env.MS_CLIENT_ID && env.MS_CLIENT_SECRET && env.MS_TENANT_ID
        ? {
            clientId: env.MS_CLIENT_ID,
            clientSecret: env.MS_CLIENT_SECRET,
            tenantId: env.MS_TENANT_ID,
            redirectUri: env.MS_REDIRECT_URI ?? `${(env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, '')}/api/auth/microsoft/callback`,
            allowedDomains: (env.MS_ALLOWED_DOMAINS ?? 'ufe.edu.mn')
              .split(',')
              .map((d) => d.trim().toLowerCase())
              .filter(Boolean),
          }
        : null,
    mail: {
      provider: env.MAIL_PROVIDER === 'outlook' || env.MAIL_PROVIDER === 'graph' || env.MAIL_PROVIDER === 'log' ? env.MAIL_PROVIDER : 'none',
      from: env.MAIL_FROM ?? '',
      tokenFile: env.MAIL_TOKEN_FILE ?? 'server/.data/mail-token.json',
    },
    storage: {
      provider: env.STORAGE_PROVIDER === 'azure' ? 'azure' : 'local',
      azureConnectionString: env.AZURE_STORAGE_CONNECTION_STRING ?? '',
      azureContainer: env.AZURE_STORAGE_CONTAINER ?? 'dtpms',
    },
    signupDomains: (env.SIGNUP_DOMAINS ?? 'ufenu.edu.mn,ufe.edu.mn')
      .split(',')
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean),
  }
}

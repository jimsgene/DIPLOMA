// Microsoft 365 (Entra ID) — сургуулийн бүртгэлээр нэвтрэх (OIDC authorization code + PKCE) ба Graph-ийн токен.
// Нууц утгууд (.env): MS_CLIENT_ID, MS_CLIENT_SECRET, MS_TENANT_ID. Authenticator зэрэг MFA-г Microsoft өөрөө шаардана.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { ConfidentialClientApplication, CryptoProvider, PublicClientApplication, type ICachePlugin } from '@azure/msal-node'
import type { Config } from '../config.ts'

export interface MicrosoftIdentity {
  oid: string
  tenantId: string
  email: string
  name: string
}

/** Тестэд орлуулах боломжтой интерфэйс */
export interface MicrosoftAuth {
  /** Microsoft-ын нэвтрэх хуудасны хаяг ба (өгөгдлийн санд хадгалах) PKCE verifier */
  startLogin(state: string): Promise<{ url: string; verifier: string }>
  /** Буцаж ирсэн code-ыг токенээр солиж, хэрэглэгчийн мэдээллийг буцаана */
  finishLogin(code: string, verifier: string): Promise<MicrosoftIdentity>
}

export function createMicrosoftAuth(config: Config): MicrosoftAuth | null {
  const ms = config.microsoft
  if (!ms) return null
  const cca = new ConfidentialClientApplication({
    auth: { clientId: ms.clientId, clientSecret: ms.clientSecret, authority: `https://login.microsoftonline.com/${ms.tenantId}` },
  })
  const crypto = new CryptoProvider()
  const scopes = ['openid', 'profile', 'email']
  return {
    async startLogin(state) {
      const { verifier, challenge } = await crypto.generatePkceCodes()
      const url = await cca.getAuthCodeUrl({
        scopes,
        redirectUri: ms.redirectUri,
        state,
        codeChallenge: challenge,
        codeChallengeMethod: 'S256',
        prompt: 'select_account',
        domainHint: ms.allowedDomains[0],
      })
      return { url, verifier }
    },
    async finishLogin(code, verifier) {
      const result = await cca.acquireTokenByCode({ code, scopes, redirectUri: ms.redirectUri, codeVerifier: verifier })
      const claims = (result.idTokenClaims ?? {}) as Record<string, unknown>
      const email = String(claims.email ?? claims.preferred_username ?? result.account?.username ?? '').toLowerCase()
      return {
        oid: String(claims.oid ?? result.account?.localAccountId ?? ''),
        tenantId: String(claims.tid ?? result.account?.tenantId ?? ''),
        email,
        name: String(claims.name ?? result.account?.name ?? ''),
      }
    },
  }
}

/** Microsoft Graph-ийн аппын токен (имэйл илгээхэд, Mail.Send application эрх) */
export function createGraphTokenProvider(config: Config): (() => Promise<string>) | null {
  const ms = config.microsoft
  if (!ms) return null
  const cca = new ConfidentialClientApplication({
    auth: { clientId: ms.clientId, clientSecret: ms.clientSecret, authority: `https://login.microsoftonline.com/${ms.tenantId}` },
  })
  return async () => {
    const r = await cca.acquireTokenByClientCredential({ scopes: ['https://graph.microsoft.com/.default'] })
    if (!r?.accessToken) throw new Error('Microsoft Graph-ийн токен авч чадсангүй.')
    return r.accessToken
  }
}

// ---------------------------------------------------------------------
// Outlook хайрцгаас илгээх (delegated Mail.Send). Админы зөвшөөрөл шаардахгүй:
// хайрцгийн эзэн `npm run mail:connect`-ээр нэг удаа нэвтэрч, токены кэш файлд хадгалагдана.
// Нууц үг хэзээ ч хадгалагдахгүй; refresh token-оор автоматаар шинэчилнэ.
// ---------------------------------------------------------------------
export const OUTLOOK_SCOPES = ['https://graph.microsoft.com/Mail.Send', 'offline_access']

function fileCache(path: string): ICachePlugin {
  return {
    async beforeCacheAccess(ctx) {
      try {
        ctx.tokenCache.deserialize(await readFile(path, 'utf8'))
      } catch {
        /* холбогдоогүй байна */
      }
    },
    async afterCacheAccess(ctx) {
      if (!ctx.cacheHasChanged) return
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, ctx.tokenCache.serialize(), { mode: 0o600 })
    },
  }
}

export function createOutlookClient(config: Config): PublicClientApplication | null {
  const ms = config.microsoft
  if (!ms) return null
  return new PublicClientApplication({
    auth: { clientId: ms.clientId, authority: `https://login.microsoftonline.com/${ms.tenantId}` },
    cache: { cachePlugin: fileCache(config.mail.tokenFile) },
  })
}

/** Холбосон Outlook хайрцгийн delegated токен */
export function createOutlookTokenProvider(config: Config): (() => Promise<{ token: string; account: string }>) | null {
  const pca = createOutlookClient(config)
  if (!pca) return null
  return async () => {
    const accounts = await pca.getTokenCache().getAllAccounts()
    const account = (config.mail.from && accounts.find((a) => a.username.toLowerCase() === config.mail.from.toLowerCase())) || accounts[0]
    if (!account) throw new Error('Outlook хайрцаг холбогдоогүй байна. `npm run mail:connect` ажиллуулна уу.')
    const r = await pca.acquireTokenSilent({ account, scopes: OUTLOOK_SCOPES })
    if (!r?.accessToken) throw new Error('Outlook-ийн токен авч чадсангүй. `npm run mail:connect`-ийг дахин ажиллуулна уу.')
    return { token: r.accessToken, account: account.username }
  }
}

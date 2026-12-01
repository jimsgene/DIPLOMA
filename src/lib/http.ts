// Express API-тай харилцах client. Токеныг localStorage-д хадгалж Authorization толгойгоор илгээнэ.
// Dev горимд Vite нь /api хүсэлтийг http://localhost:4000 руу дамжуулна (vite.config.ts).

const TOKEN_KEY = 'dtpms.token'
export const UNAUTHORIZED_EVENT = 'dtpms:unauthorized'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message)
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export async function api<T>(path: string, options: { method?: Method; body?: unknown; form?: FormData } = {}): Promise<T> {
  const token = tokenStore.get()
  const headers: Record<string, string> = {}
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? (options.form ? 'POST' : 'GET'),
      headers,
      body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    })
  } catch {
    throw new ApiError(0, 'network', 'Сервертэй холбогдож чадсангүй. Интернэт эсвэл API серверийг шалгана уу.')
  }

  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const e = data?.error
    if (res.status === 401 && token) {
      tokenStore.clear()
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    }
    if (!e && res.status >= 500) {
      throw new ApiError(res.status, 'api_down', 'API сервер ажиллахгүй байна. Терминалд «npm run api:dev» ажиллуулна уу.')
    }
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? `Алдаа гарлаа (${res.status}).`, e?.fields)
  }
  return data as T
}

/** ApiError-ийн талбарын алдааг формд харуулахад */
export function fieldErrors(err: unknown): Record<string, string> {
  return err instanceof ApiError && err.fields ? err.fields : {}
}

/** Нэвтрэлттэй файл татаж blob URL болгоно (PDF урьдчилан харах, татах). */
export async function fetchFileUrl(path: string): Promise<{ url: string; type: string }> {
  const token = tokenStore.get()
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, data?.error?.code ?? 'error', data?.error?.message ?? 'Файл татахад алдаа гарлаа.')
  }
  const blob = await res.blob()
  return { url: URL.createObjectURL(blob), type: blob.type }
}

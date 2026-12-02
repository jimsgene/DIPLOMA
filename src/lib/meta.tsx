// Идэвхтэй улирал, үзлэг, дипломын төрөл, багш нарын лавлахыг нэг удаа ачаалж бүх хуудсанд түгээнэ.
import { createContext, useContext, type ReactNode } from 'react'
import { api } from './http'
import type { Meta } from './types'
import { useAsync } from './useAsync'

const MetaContext = createContext<{ meta: Meta | undefined; reload: () => Promise<void> } | null>(null)

export function MetaProvider({ children }: { children: ReactNode }) {
  const { data, reload } = useAsync(() => api<Meta>('/meta'), [])
  return <MetaContext.Provider value={{ meta: data, reload }}>{children}</MetaContext.Provider>
}

export function useMeta() {
  const ctx = useContext(MetaContext)
  if (!ctx) throw new Error('useMeta must be used inside MetaProvider')
  return ctx
}

/** Ирэх хугацаа хүртэлх өдрийн тоо: сөрөг бол хоцорсон. */
export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null
  const due = new Date(`${date.slice(0, 10)}T23:59:59`)
  return Math.ceil((due.getTime() - Date.now()) / 86_400_000)
}

export function dueLabel(date: string | null | undefined): string {
  const d = daysUntil(date)
  if (d === null) return 'Хугацаагүй'
  if (d < 0) return `${-d} хоног хэтэрсэн`
  if (d === 0) return 'Өнөөдөр дуусна'
  if (d === 1) return 'Маргааш дуусна'
  return `${d} хоног үлдсэн`
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function timeAgo(value: string): string {
  const s = Math.round((Date.now() - new Date(value).getTime()) / 1000)
  if (s < 60) return 'дөнгөж сая'
  if (s < 3600) return `${Math.floor(s / 60)} минутын өмнө`
  if (s < 86400) return `${Math.floor(s / 3600)} цагийн өмнө`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} өдрийн өмнө`
  return new Date(value).toLocaleDateString('mn-MN')
}

/** «2026-2027 · Өвлийн төгсөлт» */
export function cohortLabel(year: { name: string; semester: number } | null | undefined): string {
  if (!year) return ''
  return `${year.name} · ${year.semester === 1 ? 'Өвлийн' : 'Хаврын'} төгсөлт`
}

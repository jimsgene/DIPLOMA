import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const MN_MONTHS = ['1-р сар', '2-р сар', '3-р сар', '4-р сар', '5-р сар', '6-р сар', '7-р сар', '8-р сар', '9-р сар', '10-р сар', '11-р сар', '12-р сар']

/** 2026-12-01 → "2026.12.01" */
export function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${formatDate(value)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatLongDate(d = new Date()) {
  return `${d.getFullYear()} оны ${MN_MONTHS[d.getMonth()]}ын ${d.getDate()}`
}

/** 8 → "8", 7.5 → "7.5" */
export function formatScore(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  if (Number.isNaN(n)) return '—'
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '')
}

export function percent(value: number, max: number) {
  if (!max) return 0
  return Math.max(0, Math.min(100, Math.round((value / max) * 100)))
}

export function todayISO() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Supabase/Postgres алдааг хэрэглэгчид ойлгомжтой монгол мессеж болгоно */
export function errorMessage(err: unknown): string {
  if (!err) return 'Тодорхойгүй алдаа гарлаа.'
  const anyErr = err as { message?: string; code?: string }
  const msg = anyErr.message ?? String(err)
  if (/Invalid login credentials/i.test(msg)) return 'Имэйл эсвэл нууц үг буруу байна.'
  if (/Email not confirmed/i.test(msg)) return 'Имэйл хаяг баталгаажаагүй байна. Ирсэн захидлын холбоосоор баталгаажуулна уу.'
  if (/User already registered/i.test(msg)) return 'Энэ имэйл хаягаар бүртгэл аль хэдийн үүссэн байна.'
  if (/Password should be at least/i.test(msg)) return 'Нууц үг хамгийн багадаа 6 тэмдэгт байна.'
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Сервертэй холбогдож чадсангүй. Интернэт холболтоо шалгана уу.'
  if (/row-level security|permission denied/i.test(msg)) return 'Энэ үйлдлийг хийх эрх танд байхгүй байна.'
  if (/Database error saving new user/i.test(msg)) return 'Бүртгэл үүсгэж чадсангүй. Энэ оюутны код өөр хэрэглэгчид бүртгэгдсэн байж магадгүй.'
  if (/duplicate key/i.test(msg)) return 'Ийм бүртгэл аль хэдийн байна.'
  if (/violates check constraint "thesis_projects_title_not_blank"/.test(msg)) return 'Сэдвийн нэр хамгийн багадаа 5 тэмдэгт байна.'
  return msg
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const escape = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + rows.map((r) => r.map(escape).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

/** Монгол үгийн илийн тийн ялгал (I үзлэг → I үзлэгийн, Жинхэнэ хамгаалалт → Жинхэнэ хамгаалалтын). */
export function genitive(name: string): string {
  const back = /[аоуы]/i.test(name.split(/\s+/).pop() ?? '')
  if (name.endsWith('н')) return name + (back ? 'ы' : 'ий')
  return name + (back ? 'ын' : 'ийн')
}

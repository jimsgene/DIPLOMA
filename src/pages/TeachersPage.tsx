// Тэнхимийн багш нар: судалгааны чиглэл, заадаг хичээл, удирдаж буй төсөл — оюутан удирдагч сонгоход
import { useMemo, useState } from 'react'
import { BookOpen, DoorOpen, FlaskConical, Mail, Search, Users } from 'lucide-react'
import { PersonAvatar } from '@/components/PersonAvatar'
import { Badge, Card, Dialog, EmptyState, ErrorState, Input, LoadingState, PageHeader } from '@/components/ui'
import { api } from '@/lib/http'
import type { AppRole } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn } from '@/lib/utils'

interface Teacher {
  id: number
  full_name: string
  role: AppRole
  position: string | null
  degree: string | null
  office: string | null
  email: string
  bio: string | null
  research: string[]
  courses: string[]
  has_photo: boolean
  advisee_count: number
  open_topic_count: number
}

/** Шошгыг нэг хэв маягт: эхний үсэг том, давхардлыг (том жижиг үсэг үл хамааран) хасна */
function normalizeTags(list: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const t = raw.trim().replace(/\s+/g, ' ')
    if (!t || seen.has(t.toLowerCase())) continue
    seen.add(t.toLowerCase())
    out.push(t[0].toLocaleUpperCase('mn') + t.slice(1))
  }
  return out
}

export function TeachersPage() {
  const { data, loading, error, reload } = useAsync(
    () => api<{ teachers: Teacher[] }>('/teachers').then((r) => r.teachers.map((t) => ({ ...t, research: normalizeTags(t.research), courses: normalizeTags(t.courses) }))),
    [],
  )
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Teacher | null>(null)
  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data ?? []).filter((t) => !term || `${t.full_name} ${t.research.join(' ')} ${t.courses.join(' ')} ${t.position ?? ''}`.toLowerCase().includes(term))
  }, [data, q])

  return (
    <>
      <PageHeader
        title="Багш нар"
        actions={
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Нэр, судалгааны чиглэл, хичээл…" className="h-10 pl-9" aria-label="Багш хайх" />
          </div>
        }
      />
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState icon={<Users className="size-5" />} title="Багш олдсонгүй" />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((t, i) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setOpen(t)}
              className="group flex animate-rise flex-col rounded-b-[5px] border-t-[5px] border-t-brand-600 bg-white text-left shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <div className="flex items-center gap-4 px-5 pt-5">
                <PersonAvatar id={t.id} name={t.full_name} hasPhoto={t.has_photo} size="xl" className="ring-4 ring-brand-50" />
                <div className="min-w-0">
                  <p className="truncate text-base font-bold text-heading group-hover:text-brand-600">{t.full_name}</p>
                  <p className="mt-0.5 text-[13px] text-slate-600">{t.position}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {t.degree && <span className="rounded border border-brand-200 px-1.5 py-px text-[11px] font-semibold text-brand-600">{t.degree}</span>}
                    {t.role === 'head' && t.position !== 'Тэнхимийн эрхлэгч' && <Badge tone="amber">Тэнхимийн эрхлэгч</Badge>}
                  </div>
                </div>
              </div>
              <div className="flex min-h-[84px] flex-wrap content-start gap-1.5 px-5 pt-4 pb-4">
                {t.research.slice(0, 4).map((r) => (
                  <span key={r} className="rounded bg-brand-50 px-2 py-1 text-xs text-brand-700">
                    {r}
                  </span>
                ))}
                {t.research.length > 4 && <span className="self-center text-xs text-slate-400">+{t.research.length - 4}</span>}
              </div>
              <div className="mt-auto grid grid-cols-2 divide-x divide-line border-t border-line">
                {(
                  [
                    [t.advisee_count, 'Оюутан удирдаж буй', Users],
                    [t.open_topic_count, 'Нээлттэй сэдэв', FlaskConical],
                  ] as const
                ).map(([n, label, Icon]) => (
                  <div key={label} className="flex items-center gap-2 px-5 py-3 whitespace-nowrap">
                    <Icon className={cn('size-4', n > 0 ? 'text-brand-600' : 'text-slate-400')} aria-hidden />
                    <span className={cn('text-base font-bold tabular', n > 0 ? 'text-brand-600' : 'text-slate-400')}>{n}</span>
                    <span className="text-xs text-slate-500">{label}</span>
                  </div>
                ))}
              </div>
            </button>
          ))}
        </div>
      )}
      <Dialog open={Boolean(open)} onClose={() => setOpen(null)} size="lg" title={open?.full_name ?? ''} description={[open?.position, open?.degree].filter(Boolean).join(' · ')}>
        {open && (
          <div className="space-y-5 text-[14px]">
            <div className="flex flex-wrap items-center gap-5">
              <PersonAvatar id={open.id} name={open.full_name} hasPhoto={open.has_photo} size="xl" />
              <div className="space-y-1.5 text-[13px] text-slate-600">
                <a href={`mailto:${open.email}`} className="flex items-center gap-2 hover:text-brand-700">
                  <Mail className="size-4 text-slate-400" /> {open.email}
                </a>
                {open.office && (
                  <p className="flex items-center gap-2">
                    <DoorOpen className="size-4 text-slate-400" /> {open.office}
                  </p>
                )}
              </div>
            </div>
            {open.bio && <p className="leading-relaxed text-slate-700">{open.bio}</p>}
            {open.research.length > 0 && (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">
                  <FlaskConical className="size-3.5" /> Судалгааны чиглэл
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {open.research.map((r) => (
                    <span key={r} className="rounded-full bg-brand-50 px-2.5 py-1 text-[12.5px] text-brand-700">
                      {r}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {open.courses.length > 0 && (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">
                  <BookOpen className="size-3.5" /> Заадаг хичээл
                </p>
                <ul className="grid gap-1 text-slate-700 sm:grid-cols-2">
                  {open.courses.map((c) => (
                    <li key={c}>· {c}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </>
  )
}

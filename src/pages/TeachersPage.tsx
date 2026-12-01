// Тэнхимийн багш нар: судалгааны чиглэл, заадаг хичээл, удирдаж буй төсөл — оюутан удирдагч сонгоход
import { useMemo, useState } from 'react'
import { BookOpen, DoorOpen, FlaskConical, Mail, Search, Users } from 'lucide-react'
import { PersonAvatar } from '@/components/PersonAvatar'
import { Badge, Card, Dialog, EmptyState, ErrorState, Input, LoadingState, PageHeader } from '@/components/ui'
import { api } from '@/lib/http'
import type { AppRole } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'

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

export function TeachersPage() {
  const { data, loading, error, reload } = useAsync(() => api<{ teachers: Teacher[] }>('/teachers').then((r) => r.teachers), [])
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Teacher | null>(null)
  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data ?? []).filter((t) => !term || `${t.full_name} ${t.research.join(' ')} ${t.courses.join(' ')} ${t.position ?? ''}`.toLowerCase().includes(term))
  }, [data, q])

  return (
    <>
      <PageHeader
        eyebrow="Тэнхим"
        title="Багш нар"
        description="Удирдагч багшаа сонгохдоо судалгааны чиглэл, заадаг хичээлээр нь хайж болно."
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
              className="group flex animate-rise flex-col rounded-2xl border border-line bg-white p-5 text-left shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <div className="flex items-center gap-4">
                <PersonAvatar id={t.id} name={t.full_name} hasPhoto={t.has_photo} size="xl" className="ring-4 ring-paper" />
                <div className="min-w-0">
                  <p className="font-display text-[16px] font-semibold text-navy-900 group-hover:text-brand-700">{t.full_name}</p>
                  <p className="text-[13px] text-slate-600">{t.position}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {t.degree && <Badge tone="navy">{t.degree}</Badge>}
                    {t.role === 'head' && t.position !== 'Тэнхимийн эрхлэгч' && <Badge tone="amber">Тэнхимийн эрхлэгч</Badge>}
                  </div>
                </div>
              </div>
              {t.research.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {t.research.slice(0, 4).map((r) => (
                    <span key={r} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11.5px] text-brand-700">
                      {r}
                    </span>
                  ))}
                  {t.research.length > 4 && <span className="text-[11.5px] text-slate-400">+{t.research.length - 4}</span>}
                </div>
              )}
              <div className="mt-auto flex items-center gap-4 pt-4 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3.5" /> {t.advisee_count} оюутан удирдаж буй
                </span>
                <span className="inline-flex items-center gap-1">
                  <FlaskConical className="size-3.5" /> {t.open_topic_count} нээлттэй сэдэв
                </span>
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

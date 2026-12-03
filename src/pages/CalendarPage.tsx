// Хуанли (Moodle-ийн Calendar шиг): үзлэгийн хугацаа, хуваарь, шүүмж, төлөвлөгөө, өөрийн нэмсэн үйл явдлыг нэг дор харуулна.
import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  ListChecks,
  MapPin,
  PenLine,
  PlayCircle,
  Plus,
  Presentation,
  Trash2,
  User as UserIcon,
  Users,
} from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, Notice, PageHeader, Select, Tabs, Textarea, type Tone } from '@/components/ui'
import { api, ApiError } from '@/lib/http'
import { MANAGER_ROLES } from '@/lib/labels'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage } from '@/lib/utils'

// ------------------------------------------------------------------ төрөл
type Category = 'department' | 'defense' | 'review' | 'plan' | 'project' | 'personal'
type Audience = 'personal' | 'project' | 'staff' | 'all'
type Kind = 'milestone_open' | 'milestone_due' | 'slot' | 'review' | 'plan' | 'custom'

interface CalEvent {
  id: string
  kind: Kind
  category: Category
  title: string
  detail: string | null
  starts_at: string
  ends_at: string | null
  all_day: boolean
  location: string | null
  link: string | null
  done?: boolean
  event_id?: number
  description?: string
  audience?: Audience
  project_id?: number | null
  creator_name?: string
  can_edit?: boolean
}
interface CalendarData {
  events: CalEvent[]
  projects: { id: number; title: string }[]
}

const CATEGORY: Record<Category, { label: string; hint: string; tone: Tone; chip: string; bar: string; dot: string }> = {
  department: { label: 'Тэнхимийн хугацаа', hint: 'Үзлэг эхлэх, дуусах өдөр; тэнхимийн хурал', tone: 'blue', chip: 'bg-brand-50 text-brand-700 hover:bg-brand-100', bar: 'bg-brand-600', dot: 'bg-brand-600' },
  defense: { label: 'Үзлэг, хамгаалалт', hint: 'Хуваарьт орсон ээлж', tone: 'amber', chip: 'bg-accent-50 text-accent-600 hover:bg-accent-100', bar: 'bg-accent-500', dot: 'bg-accent-500' },
  review: { label: 'Шүүмж', hint: 'Шүүмж бичих эцсийн хугацаа', tone: 'ai', chip: 'bg-ai-50 text-ai-600 hover:bg-ai-100', bar: 'bg-ai-500', dot: 'bg-ai-500' },
  plan: { label: 'Ажлын төлөвлөгөө', hint: 'Төлөвлөгөөнд тусгасан ажлын хугацаа', tone: 'green', chip: 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100', bar: 'bg-emerald-500', dot: 'bg-emerald-500' },
  project: { label: 'Төслийн уулзалт', hint: 'Удирдагчийн товлосон уулзалт', tone: 'slate', chip: 'bg-cyan-50 text-cyan-800 hover:bg-cyan-100', bar: 'bg-cyan-600', dot: 'bg-cyan-600' },
  personal: { label: 'Хувийн', hint: 'Зөвхөн танд харагдана', tone: 'slate', chip: 'bg-slate-100 text-slate-700 hover:bg-slate-200', bar: 'bg-slate-400', dot: 'bg-slate-400' },
}
const CATEGORY_ORDER: Category[] = ['department', 'defense', 'review', 'plan', 'project', 'personal']

const KIND_ICON: Record<Kind, ComponentType<{ className?: string }>> = {
  milestone_open: PlayCircle,
  milestone_due: Flag,
  slot: Presentation,
  review: PenLine,
  plan: ListChecks,
  custom: CalendarDays,
}
const customIcon = (a?: Audience) => (a === 'personal' ? UserIcon : a === 'project' ? Users : CalendarDays)

const AUDIENCE_LABEL: Record<Audience, string> = {
  personal: 'Зөвхөн би',
  project: 'Миний удирдаж буй төсөл',
  staff: 'Тэнхимийн бүх багш',
  all: 'Тэнхимийн бүх хэрэглэгч',
}

// ------------------------------------------------------------------ огнооны туслах
const WEEKDAYS = ['Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба', 'Ням']
const WEEKDAYS_SHORT = ['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня']
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
/** Даваа гарагаас эхэлсэн 0–6 */
const weekdayIndex = (d: Date) => (d.getDay() + 6) % 7
const monthTitle = (d: Date) => `${d.getFullYear()} оны ${d.getMonth() + 1}-р сар`
const dayTitle = (key: string) => {
  const d = parseYmd(key)
  return `${d.getMonth() + 1}-р сарын ${d.getDate()}, ${WEEKDAYS[weekdayIndex(d)]} гараг`
}
const hm = (iso: string) => {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** Үйл явдлын эхлэх өдөр (локал) */
const startKey = (e: CalEvent) => (e.starts_at.length === 10 ? e.starts_at : ymd(new Date(e.starts_at)))
const endKey = (e: CalEvent) => (e.ends_at ? (e.ends_at.length === 10 ? e.ends_at : ymd(new Date(e.ends_at))) : startKey(e))
function timeLabel(e: CalEvent) {
  if (e.all_day) return 'Өдөржин'
  return e.ends_at ? `${hm(e.starts_at)}–${hm(e.ends_at)}` : hm(e.starts_at)
}
const sortEvents = (a: CalEvent, b: CalEvent) =>
  Number(b.all_day) - Number(a.all_day) || a.starts_at.localeCompare(b.starts_at) || a.title.localeCompare(b.title)

// ------------------------------------------------------------------ шүүлт (localStorage)
const HIDDEN_KEY = 'dtpms.calendar.hidden'
function useHiddenCategories() {
  const [hidden, setHidden] = useState<Category[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]') as Category[]
    } catch {
      return []
    }
  })
  useEffect(() => localStorage.setItem(HIDDEN_KEY, JSON.stringify(hidden)), [hidden])
  const toggle = (c: Category) => setHidden((h) => (h.includes(c) ? h.filter((x) => x !== c) : [...h, c]))
  return { hidden, toggle }
}

// ------------------------------------------------------------------ хуудас
export function CalendarPage() {
  const profile = useProfile()
  const isManager = MANAGER_ROLES.includes(profile.role)
  const today = ymd(new Date())
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [view, setView] = useState<'month' | 'list'>('month')
  const [selected, setSelected] = useState(today)
  const [openEvent, setOpenEvent] = useState<CalEvent | null>(null)
  const [form, setForm] = useState<{ event?: CalEvent; date: string } | null>(null)
  const { hidden, toggle } = useHiddenCategories()

  // 6 долоо хоногийн тор (Даваагаас эхэлнэ)
  const gridStart = useMemo(() => addDays(month, -weekdayIndex(month)), [month])
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)), [gridStart])
  const from = ymd(days[0])
  const to = ymd(days[41])

  const { data, error, loading, reload } = useAsync(() => api<CalendarData>(`/calendar?from=${from}&to=${to}`), [from, to])

  // Өнөөдрөөс хойш 60 хоногийн үйл явдал (харж буй сараас үл хамааран)
  const upcomingTo = ymd(addDays(parseYmd(today), UPCOMING_DAYS))
  const upcoming = useAsync(() => api<CalendarData>(`/calendar?from=${today}&to=${upcomingTo}`), [today, upcomingTo])
  const upcomingList = useMemo(
    () =>
      (upcoming.data?.events ?? [])
        .filter((e) => !hidden.includes(e.category) && !e.done && endKey(e) >= today)
        .sort((a, b) => startKey(a).localeCompare(startKey(b)) || sortEvents(a, b))
        .slice(0, UPCOMING_MAX),
    [upcoming.data, hidden, today],
  )
  const reloadAll = async () => {
    await Promise.all([reload(), upcoming.reload()])
  }

  const visible = useMemo(() => (data?.events ?? []).filter((e) => !hidden.includes(e.category)), [data, hidden])
  const byDay = useMemo(() => {
    const map = new Map<string, CalEvent[]>()
    for (const e of visible) {
      let d = parseYmd(startKey(e))
      const end = endKey(e)
      for (let i = 0; i < 31 && ymd(d) <= end; i++, d = addDays(d, 1)) {
        const k = ymd(d)
        map.set(k, [...(map.get(k) ?? []), e])
      }
    }
    for (const list of map.values()) list.sort(sortEvents)
    return map
  }, [visible])
  const counts = useMemo(() => {
    const c = Object.fromEntries(CATEGORY_ORDER.map((k) => [k, 0])) as Record<Category, number>
    for (const e of data?.events ?? []) c[e.category]++
    return c
  }, [data])

  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1))
  const goToday = () => {
    const d = new Date()
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
    setSelected(ymd(d))
  }
  const monthKey = `${month.getFullYear()}-${pad(month.getMonth() + 1)}`
  const monthDays = [...byDay.keys()].filter((k) => k.startsWith(monthKey)).sort()

  return (
    <div>
      <PageHeader
        title="Хуанли"
        actions={
          <Button icon={<CalendarPlus className="size-4" />} onClick={() => setForm({ date: selected })}>
            Үйл явдал нэмэх
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-5">
          <Card className="min-w-0 overflow-hidden">
            {/* Хэрэгслийн мөр */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5">
              <div className="flex items-center gap-1">
                <Button variant="secondary" size="sm" onClick={() => shift(-1)} aria-label="Өмнөх сар" icon={<ChevronLeft className="size-4" />} />
                <Button variant="secondary" size="sm" onClick={goToday}>
                  Өнөөдөр
                </Button>
                <Button variant="secondary" size="sm" onClick={() => shift(1)} aria-label="Дараах сар" icon={<ChevronRight className="size-4" />} />
              </div>
              <h2 className="order-first w-full text-center text-base font-bold text-heading sm:order-none sm:w-auto" aria-live="polite">
                {monthTitle(month)}
              </h2>
              <Tabs
                value={view}
                onChange={setView}
                items={[
                  { value: 'month', label: 'Сар' },
                  { value: 'list', label: 'Жагсаалт' },
                ]}
              />
            </div>
  
            {error ? (
              <div className="p-5">
                <ErrorState error={error} onRetry={() => void reload()} />
              </div>
            ) : view === 'month' ? (
              <MonthGrid
                days={days}
                month={month}
                today={today}
                selected={selected}
                byDay={byDay}
                loading={loading && !data}
                onSelect={setSelected}
                onOpen={setOpenEvent}
                onAdd={(date) => setForm({ date })}
              />
            ) : (
              <AgendaList keys={monthDays} byDay={byDay} today={today} onOpen={setOpenEvent} loading={loading && !data} />
            )}
          </Card>
          <UpcomingCard events={upcomingList} today={today} loading={upcoming.loading && !upcoming.data} onOpen={setOpenEvent} />
        </div>

        <aside className="space-y-5">
          <DayPanel dateKey={selected} today={today} events={byDay.get(selected) ?? []} onOpen={setOpenEvent} onAdd={() => setForm({ date: selected })} />
          <Card>
            <div className="px-4 pt-4 pb-2">
              <h2 className="text-sm font-bold text-navy-900">Үйл явдлын төрөл</h2>
              <p className="text-xs text-slate-500">Дарж нууж, харуулна.</p>
            </div>
            <ul className="space-y-0.5 px-2 pb-3">
              {CATEGORY_ORDER.map((c) => {
                const off = hidden.includes(c)
                const Icon = off ? EyeOff : Eye
                return (
                  <li key={c}>
                    <button
                      type="button"
                      onClick={() => toggle(c)}
                      aria-pressed={!off}
                      aria-label={`${CATEGORY[c].label}: ${off ? 'нуусан' : 'харуулж байна'}, ${counts[c]}`}
                      className={cn('flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-muted', off && 'opacity-50')}
                    >
                      <span className={cn('size-2.5 shrink-0 rounded-full', CATEGORY[c].dot)} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className={cn('block text-[13px] font-medium text-navy-900', off && 'line-through')}>{CATEGORY[c].label}</span>
                        <span className="block truncate text-[11.5px] text-slate-500">{CATEGORY[c].hint}</span>
                      </span>
                      <span className="text-[11px] text-slate-400 tabular">{counts[c]}</span>
                      <Icon className="size-3.5 text-slate-400" aria-hidden />
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>
        </aside>
      </div>

      <EventDialog event={openEvent} onClose={() => setOpenEvent(null)} onEdit={(e) => { setOpenEvent(null); setForm({ event: e, date: startKey(e) }) }} onChanged={reloadAll} />
      {form && (
        <EventForm
          initial={form}
          projects={data?.projects ?? []}
          isManager={isManager}
          isStudent={profile.role === 'student'}
          onClose={() => setForm(null)}
          onSaved={(date) => {
            setForm(null)
            setSelected(date)
            const d = parseYmd(date)
            setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
            void reloadAll()
          }}
        />
      )}
    </div>
  )
}

// ------------------------------------------------------------------ удахгүй болох
const UPCOMING_DAYS = 60
const UPCOMING_MAX = 8

/** «2 хоногийн дараа» гэх мэт */
function inDays(key: string, today: string): string {
  const n = Math.round((parseYmd(key).getTime() - parseYmd(today).getTime()) / 86_400_000)
  if (n <= 0) return 'Өнөөдөр'
  if (n === 1) return 'Маргааш'
  return `${n} хоногийн дараа`
}

function UpcomingCard({ events, today, loading, onOpen }: { events: CalEvent[]; today: string; loading: boolean; onOpen: (e: CalEvent) => void }) {
  return (
    <Card>
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-base font-bold text-heading">Удахгүй болох</h2>
      </div>
      {loading ? (
        <p className="px-5 py-4 text-sm text-slate-500">Ачаалж байна…</p>
      ) : events.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">Ойрын {UPCOMING_DAYS} хоногт үйл явдал алга.</p>
      ) : (
        <ol className="divide-y divide-line">
          {events.map((e) => {
            const k = startKey(e) < today ? today : startKey(e)
            const d = parseYmd(k)
            return (
              <li key={e.id} className="flex items-center gap-4 px-5 py-2">
                <div className="w-12 shrink-0 text-center">
                  <p className={cn('text-[11px] font-semibold', k === today ? 'text-brand-600' : 'text-slate-500')}>{d.getMonth() + 1}-р сар</p>
                  <p className={cn('mx-auto flex size-8 items-center justify-center rounded-md text-base font-bold tabular', k === today ? 'bg-brand-600 text-white' : 'text-navy-900')}>
                    {d.getDate()}
                  </p>
                </div>
                <div className="min-w-0 flex-1">
                  <EventRow event={e} onOpen={onOpen} />
                </div>
                <span className={cn('hidden shrink-0 text-xs font-medium sm:block', k === today ? 'text-brand-600' : 'text-slate-500')}>{inDays(k, today)}</span>
              </li>
            )
          })}
        </ol>
      )}
    </Card>
  )
}

// ------------------------------------------------------------------ сарын тор
const MAX_CHIPS = 2

function MonthGrid({
  days,
  month,
  today,
  selected,
  byDay,
  loading,
  onSelect,
  onOpen,
  onAdd,
}: {
  days: Date[]
  month: Date
  today: string
  selected: string
  byDay: Map<string, CalEvent[]>
  loading: boolean
  onSelect: (k: string) => void
  onOpen: (e: CalEvent) => void
  onAdd: (k: string) => void
}) {
  return (
    <div className={cn('transition-opacity', loading && 'opacity-60')} aria-busy={loading}>
      <div className="grid grid-cols-7 border-b border-line bg-paper">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={cn('px-2 py-1.5 text-center text-xs font-semibold text-slate-500', i >= 5 && 'text-slate-400')}>
            <span className="hidden md:inline">{w}</span>
            <span className="md:hidden">{WEEKDAYS_SHORT[i]}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7" role="grid" aria-label={monthTitle(month)}>
        {days.map((d, i) => {
          const k = ymd(d)
          const inMonth = d.getMonth() === month.getMonth()
          const list = byDay.get(k) ?? []
          const isToday = k === today
          const isSel = k === selected
          return (
            <div
              key={k}
              role="gridcell"
              aria-selected={isSel}
              onClick={() => onSelect(k)}
              className={cn(
                'group relative min-h-[56px] cursor-pointer border-line p-1 transition-colors sm:min-h-[84px]',
                i % 7 !== 6 && 'border-r',
                i < 35 && 'border-b',
                inMonth ? 'bg-surface hover:bg-paper' : 'bg-paper/70 hover:bg-muted',
                isSel && 'bg-brand-50/60 ring-2 ring-brand-500 ring-inset hover:bg-brand-50/60',
              )}
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation()
                    onAdd(k)
                  }}
                  className="hidden size-6 items-center justify-center rounded-md text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-surface hover:text-brand-700 focus-visible:opacity-100 sm:inline-flex"
                  aria-label={`Үйл явдал нэмэх: ${dayTitle(k)}`}
                  title="Үйл явдал нэмэх"
                >
                  <Plus className="size-3.5" />
                </button>
                <span
                  className={cn(
                    'ml-auto inline-flex size-6 items-center justify-center rounded-md text-xs tabular',
                    isToday ? 'bg-brand-600 font-bold text-white' : inMonth ? 'font-medium text-navy-900' : 'text-slate-400',
                  )}
                  aria-label={isToday ? `${d.getDate()}, өнөөдөр` : undefined}
                >
                  {d.getDate()}
                </span>
              </div>

              {/* Жижиг дэлгэцэнд цэг */}
              {list.length > 0 && (
                <div className="mt-1 flex flex-wrap justify-center gap-1 sm:hidden" aria-label={`${list.length} үйл явдал`}>
                  {list.slice(0, 4).map((e) => (
                    <span key={e.id} className={cn('size-1.5 rounded-full', CATEGORY[e.category].dot)} />
                  ))}
                </div>
              )}

              {/* Том дэлгэцэнд нэртэй */}
              <ul className="mt-1 hidden space-y-1 sm:block">
                {list.slice(0, MAX_CHIPS).map((e) => (
                  <li key={e.id}>
                    <EventChip event={e} onOpen={onOpen} />
                  </li>
                ))}
                {list.length > MAX_CHIPS && (
                  <li>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation()
                        onSelect(k)
                      }}
                      className="w-full rounded px-1.5 text-left text-[11.5px] font-medium text-slate-500 hover:text-brand-700"
                    >
                      +{list.length - MAX_CHIPS} бусад
                    </button>
                  </li>
                )}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function EventChip({ event: e, onOpen }: { event: CalEvent; onOpen: (e: CalEvent) => void }) {
  const c = CATEGORY[e.category]
  return (
    <button
      type="button"
      onClick={(ev) => {
        ev.stopPropagation()
        onOpen(e)
      }}
      title={`${e.title}${e.detail ? ` — ${e.detail}` : ''}`}
      className={cn('flex w-full items-center gap-1 overflow-hidden rounded px-1.5 py-[3px] text-left text-[11.5px] leading-tight transition-colors', c.chip, e.done && 'opacity-60')}
    >
      {!e.all_day && <span className="shrink-0 font-semibold tabular">{hm(e.starts_at)}</span>}
      {e.kind === 'milestone_due' && <Flag className="size-3 shrink-0" aria-hidden />}
      <span className={cn('truncate font-medium', e.done && 'line-through')}>{e.title}</span>
    </button>
  )
}

// ------------------------------------------------------------------ жагсаалт, өдрийн самбар
function EventRow({ event: e, onOpen, showTime = true }: { event: CalEvent; onOpen: (e: CalEvent) => void; showTime?: boolean }) {
  const c = CATEGORY[e.category]
  const Icon = e.kind === 'custom' ? customIcon(e.audience) : KIND_ICON[e.kind]
  return (
    <button type="button" onClick={() => onOpen(e)} className="flex w-full gap-3 rounded-md p-2 text-left hover:bg-muted">
      <span className={cn('w-1 shrink-0 self-stretch rounded-full', c.bar)} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <Icon className="size-3.5 shrink-0 text-slate-500" aria-hidden />
          <span className={cn('truncate text-[13.5px] font-semibold text-navy-900', e.done && 'text-slate-500 line-through')}>{e.title}</span>
        </span>
        {e.detail && <span className="mt-0.5 block truncate text-[12px] text-slate-500">{e.detail}</span>}
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-slate-500">
          {showTime && (
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3" aria-hidden />
              {timeLabel(e)}
            </span>
          )}
          {e.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3" aria-hidden />
              {e.location}
            </span>
          )}
          {e.done && <span className="font-medium text-emerald-700">Хийгдсэн</span>}
        </span>
      </span>
    </button>
  )
}

function DayPanel({ dateKey, today, events, onOpen, onAdd }: { dateKey: string; today: string; events: CalEvent[]; onOpen: (e: CalEvent) => void; onAdd: () => void }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-2">
        <div>
          <p className="text-xs font-semibold text-brand-700">{dateKey === today ? 'Өнөөдөр' : 'Сонгосон өдөр'}</p>
          <h2 className="text-sm font-bold text-navy-900">{dayTitle(dateKey)}</h2>
        </div>
        <Button variant="ghost" size="sm" onClick={onAdd} icon={<Plus className="size-4" />} aria-label="Энэ өдөрт үйл явдал нэмэх" />
      </div>
      <div className="px-2 pb-3">
        {events.length === 0 ? (
          <p className="px-2 py-3 text-sm text-slate-500">Энэ өдөр үйл явдал алга.</p>
        ) : (
          <ul className="space-y-0.5">
            {events.map((e) => (
              <li key={e.id}>
                <EventRow event={e} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}

function AgendaList({ keys, byDay, today, onOpen, loading }: { keys: string[]; byDay: Map<string, CalEvent[]>; today: string; onOpen: (e: CalEvent) => void; loading: boolean }) {
  if (!loading && keys.length === 0) {
    return <EmptyState icon={<CalendarDays className="size-6" />} title="Энэ сард үйл явдал алга" description="Өөр сар руу шилжих эсвэл шинэ үйл явдал нэмнэ үү." />
  }
  return (
    <ol className={cn('divide-y divide-line', loading && 'opacity-60')}>
      {keys.map((k) => {
        const d = parseYmd(k)
        const past = k < today
        return (
          <li key={k} className={cn('flex gap-4 px-4 py-3', past && 'opacity-60')}>
            <div className="w-14 shrink-0 text-center">
              <p className={cn('text-[11px] font-semibold', k === today ? 'text-brand-700' : 'text-slate-500')}>{WEEKDAYS_SHORT[weekdayIndex(d)]}</p>
              <p className={cn('mx-auto mt-0.5 flex size-9 items-center justify-center rounded-md text-lg font-bold tabular', k === today ? 'bg-brand-600 text-white' : 'text-navy-900')}>
                {d.getDate()}
              </p>
            </div>
            <ul className="min-w-0 flex-1 space-y-0.5">
              {(byDay.get(k) ?? []).map((e) => (
                <li key={e.id}>
                  <EventRow event={e} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </li>
        )
      })}
    </ol>
  )
}

// ------------------------------------------------------------------ дэлгэрэнгүй
function EventDialog({ event: e, onClose, onEdit, onChanged }: { event: CalEvent | null; onClose: () => void; onEdit: (e: CalEvent) => void; onChanged: () => Promise<void> }) {
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  async function remove() {
    if (!e?.event_id) return
    setBusy(true)
    try {
      await api(`/calendar/events/${e.event_id}`, { method: 'DELETE' })
      toast.success('Үйл явдлыг устгалаа.')
      setConfirm(false)
      onClose()
      await onChanged()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const c = e ? CATEGORY[e.category] : null
  const sameDay = e ? startKey(e) === endKey(e) : true
  return (
    <>
      <Dialog
        open={!!e && !confirm}
        onClose={onClose}
        title={e?.title ?? ''}
        description={c && <Badge tone={c.tone} dot>{c.label}</Badge>}
        footer={
          e && (
            <>
              {e.can_edit && (
                <>
                  <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setConfirm(true)} className="mr-auto">
                    Устгах
                  </Button>
                  <Button variant="secondary" icon={<PenLine className="size-4" />} onClick={() => onEdit(e)}>
                    Засах
                  </Button>
                </>
              )}
              {e.link ? (
                <Link to={e.link} onClick={onClose} className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-500">
                  Нээх
                  <ExternalLink className="size-4" />
                </Link>
              ) : (
                <Button variant="secondary" onClick={onClose}>
                  Хаах
                </Button>
              )}
            </>
          )
        }
      >
        {e && (
          <dl className="space-y-3 text-sm">
            <div className="flex gap-3">
              <dt className="sr-only">Хугацаа</dt>
              <Clock className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
              <dd>
                <p className="font-medium text-navy-900">{dayTitle(startKey(e))}{!sameDay && ` — ${dayTitle(endKey(e))}`}</p>
                <p className="text-slate-500">{timeLabel(e)}</p>
              </dd>
            </div>
            {e.location && (
              <div className="flex gap-3">
                <dt className="sr-only">Байршил</dt>
                <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
                <dd className="text-navy-900">{e.location}</dd>
              </div>
            )}
            {e.detail && (
              <div className="flex gap-3">
                <dt className="sr-only">Холбоотой</dt>
                <Presentation className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
                <dd className="text-navy-900">{e.detail}</dd>
              </div>
            )}
            {e.description && <dd className="rounded-md bg-paper p-3 whitespace-pre-line text-slate-700">{e.description}</dd>}
            {e.kind === 'custom' && (
              <p className="text-xs text-slate-500">
                {e.creator_name} нэмсэн · {AUDIENCE_LABEL[e.audience ?? 'personal']}
              </p>
            )}
            {e.done && <Notice tone="green">Энэ ажил хийгдсэн гэж тэмдэглэгдсэн.</Notice>}
          </dl>
        )}
      </Dialog>
      <ConfirmDialog
        open={confirm}
        title="Үйл явдлыг устгах уу?"
        description={<>«{e?.title}» хуанлиас устна. Үүнийг буцаах боломжгүй.</>}
        confirmLabel="Устгах"
        confirmVariant="danger"
        loading={busy}
        onConfirm={() => void remove()}
        onClose={() => setConfirm(false)}
      />
    </>
  )
}

// ------------------------------------------------------------------ нэмэх / засах
function EventForm({
  initial,
  projects,
  isManager,
  isStudent,
  onClose,
  onSaved,
}: {
  initial: { event?: CalEvent; date: string }
  projects: { id: number; title: string }[]
  isManager: boolean
  isStudent: boolean
  onClose: () => void
  onSaved: (date: string) => void
}) {
  const toast = useToast()
  const e = initial.event
  const [title, setTitle] = useState(e?.title ?? '')
  const [date, setDate] = useState(e ? startKey(e) : initial.date)
  const [allDay, setAllDay] = useState(e?.all_day ?? false)
  const [start, setStart] = useState(e && !e.all_day ? hm(e.starts_at) : '10:00')
  const [end, setEnd] = useState(e?.ends_at && !e.all_day ? hm(e.ends_at) : '11:00')
  const [location, setLocation] = useState(e?.location ?? '')
  const [description, setDescription] = useState(e?.description ?? '')
  const [audience, setAudience] = useState<Audience>(e?.audience ?? 'personal')
  const [projectId, setProjectId] = useState<number | ''>(e?.project_id ?? projects[0]?.id ?? '')
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const audiences: Audience[] = ['personal', ...(projects.length && !isStudent ? (['project'] as const) : []), ...(isManager ? (['staff', 'all'] as const) : [])]

  async function save() {
    const errs: Record<string, string> = {}
    if (title.trim().length < 2) errs.title = 'Гарчиг бичнэ үү.'
    if (!date) errs.date = 'Огноо сонгоно уу.'
    if (!allDay && end && end < start) errs.end = 'Дуусах цаг эхлэхээсээ хойш байна.'
    if (audience === 'project' && !projectId) errs.project_id = 'Төслөө сонгоно уу.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    const startDate = allDay ? parseYmd(date) : new Date(`${date}T${start}`)
    const endDate = allDay ? null : end ? new Date(`${date}T${end}`) : null
    const body = {
      title: title.trim(),
      description: description.trim(),
      location: location.trim() || null,
      starts_at: startDate.toISOString(),
      ends_at: endDate ? endDate.toISOString() : null,
      all_day: allDay,
      audience,
      project_id: audience === 'project' ? Number(projectId) : null,
    }
    setSaving(true)
    try {
      if (e?.event_id) await api(`/calendar/events/${e.event_id}`, { method: 'PUT', body })
      else await api('/calendar/events', { method: 'POST', body })
      toast.success(e ? 'Өөрчлөлтийг хадгаллаа.' : audience === 'project' ? 'Нэмлээ. Төслийн оюутнуудад мэдэгдэл очлоо.' : 'Хуанлид нэмлээ.')
      onSaved(date)
    } catch (err) {
      if (err instanceof ApiError && err.fields) setErrors(err.fields)
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={e ? 'Үйл явдал засах' : 'Шинэ үйл явдал'}
      description={dayTitle(date || initial.date)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Болих
          </Button>
          <Button onClick={() => void save()} loading={saving}>
            Хадгалах
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(ev) => {
          ev.preventDefault()
          void save()
        }}
      >
        <Field label="Гарчиг" required error={errors.title}>
          {(id) => <Input id={id} value={title} onChange={(ev) => setTitle(ev.target.value)} placeholder="Жишээ нь: Удирдагчтай уулзалт" maxLength={200} autoFocus />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <Field label="Огноо" required error={errors.date}>
            {(id) => <Input id={id} type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />}
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-navy-900">
            <input type="checkbox" checked={allDay} onChange={(ev) => setAllDay(ev.target.checked)} className="size-4 rounded border-control accent-brand-600" />
            Өдөржин
          </label>
        </div>
        {!allDay && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="Эхлэх цаг">{(id) => <Input id={id} type="time" value={start} onChange={(ev) => setStart(ev.target.value)} />}</Field>
            <Field label="Дуусах цаг" error={errors.end ?? errors.ends_at}>
              {(id) => <Input id={id} type="time" value={end} onChange={(ev) => setEnd(ev.target.value)} />}
            </Field>
          </div>
        )}
        <Field label="Байршил">{(id) => <Input id={id} value={location} onChange={(ev) => setLocation(ev.target.value)} placeholder="Өрөө, Teams холбоос…" maxLength={200} />}</Field>
        {audiences.length > 1 && (
          <Field label="Хэнд харагдах" hint={audience === 'project' ? 'Төслийн оюутнуудад мэдэгдэл очно.' : undefined}>
            {(id) => (
              <Select id={id} value={audience} onChange={(ev) => setAudience(ev.target.value as Audience)}>
                {audiences.map((a) => (
                  <option key={a} value={a}>
                    {AUDIENCE_LABEL[a]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {audience === 'project' && (
          <Field label="Төсөл" required error={errors.project_id}>
            {(id) => (
              <Select id={id} value={projectId} onChange={(ev) => setProjectId(ev.target.value ? Number(ev.target.value) : '')}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label="Тайлбар">
          {(id) => <Textarea id={id} value={description} onChange={(ev) => setDescription(ev.target.value)} rows={3} maxLength={2000} placeholder="Юу бэлдэх, хэн оролцох…" />}
        </Field>
      </form>
    </Dialog>
  )
}

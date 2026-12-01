// Нүүр: эрх бүрт тохирсон хянах самбар
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  FileSignature,
  FileUp,
  FolderKanban,
  GraduationCap,
  Lightbulb,
  Sheet,
  Sparkles,
} from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingState, Notice, ProgressBar, ScoreRing, StatCard } from '@/components/ui'
import { api } from '@/lib/http'
import { MANAGER_ROLES, PROJECT_STATUS, ROLE_LABEL } from '@/lib/labels'
import { daysUntil, dueLabel, useMeta } from '@/lib/meta'
import type { Project, StaffAssignment, StudentAssignment } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, formatLongDate, formatScore } from '@/lib/utils'

function greeting() {
  const h = new Date().getHours()
  if (h < 11) return 'Өглөөний мэнд'
  if (h < 18) return 'Өдрийн мэнд'
  return 'Оройн мэнд'
}

function Hero({ title, children, aside }: { title: string; children?: React.ReactNode; aside?: React.ReactNode }) {
  const profile = useProfile()
  const { meta } = useMeta()
  return (
    <section className="relative mb-8 animate-rise overflow-hidden rounded-3xl bg-navy-950 px-6 py-8 text-white sm:px-10 sm:py-10">
      <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_85%_20%,black,transparent_70%)]" aria-hidden />
      <div className="absolute -top-28 -right-20 size-80 rounded-full bg-brand-600/35 blur-3xl" aria-hidden />
      <div className="absolute -bottom-32 left-1/3 size-72 rounded-full bg-ai-500/20 blur-3xl" aria-hidden />
      <div className="relative flex flex-wrap items-end justify-between gap-8">
        <div className="max-w-2xl">
          <p className="text-[13px] text-slate-400">
            {formatLongDate()} · {ROLE_LABEL[profile.role]}
            {meta?.year ? ` · ${meta.year.name} оны ${meta.year.semester === 1 ? 'намар' : 'хавар'}` : ''}
          </p>
          <h1 className="mt-3 font-display text-[28px] leading-tight font-semibold sm:text-[34px]">
            {greeting()}, <span className="text-accent-400">{profile.full_name.split(/[\s.]+/).filter(Boolean).slice(-1)[0]}</span>
          </h1>
          <p className="mt-2 text-[15px] text-slate-300">{title}</p>
          {children && <div className="mt-6">{children}</div>}
        </div>
        {aside}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ Оюутан
function StudentDashboard() {
  const dash = useAsync(() => api<{ project_id: number | null; registration_status: string | null }>('/dashboard'), [])
  const project = useAsync(() => api<{ project: Project | null }>('/projects/mine').then((r) => r.project), [])
  const assignments = useAsync(() => api<{ assignments: StudentAssignment[] }>('/assignments').then((r) => r.assignments), [])
  if ((dash.loading && !dash.data) || (project.loading && project.data === undefined)) return <LoadingState />
  if (dash.error) return <ErrorState error={dash.error} onRetry={dash.reload} />
  const p = project.data
  const list = assignments.data ?? []
  const next = list.find((a) => a.is_open && !a.submission_id)
  const graded = list.filter((a) => a.points !== null && (a.evaluator_count ?? 0) > 0)

  const steps = [
    { done: Boolean(dash.data?.registration_status), label: 'Төгсөгчийн бүртгэл бөглөх', to: '/registration', icon: FileSignature },
    { done: Boolean(p), label: 'Дипломын сэдэв сонгох', to: '/topics', icon: Lightbulb },
    { done: p?.status === 'approved', label: 'Сэдэв батлуулах', to: '/my-thesis', icon: CheckCircle2 },
    { done: list.some((a) => a.submission_id), label: 'Эхний үзлэгийн материал илгээх', to: '/assignments', icon: FileUp },
  ]
  const firstTodo = steps.findIndex((s) => !s.done)

  return (
    <>
      <Hero
        title={p ? p.title : 'Дипломын ажлаа эхлүүлэхэд бэлэн үү?'}
        aside={
          p && (
            <ScoreRing
              value={p.total_points ?? 0}
              max={p.max_points || 100}
              size={120}
              stroke={10}
              tone="brand"
              className="[&_circle:first-child]:text-white/10"
              label={
                <>
                  <span className="font-display text-3xl font-semibold tabular">{formatScore(p.total_points ?? 0)}</span>
                  <span className="mt-1 text-[11px] text-slate-400">/ 100 оноо</span>
                </>
              }
            />
          )
        }
      >
        {next ? (
          <Link
            to={p ? `/work/${p.id}/${next.id}` : '/assignments'}
            className="group inline-flex items-center gap-4 rounded-2xl bg-white/[0.08] py-3 pr-5 pl-3 ring-1 ring-white/15 backdrop-blur transition hover:bg-white/[0.12]"
          >
            <span className="flex size-11 items-center justify-center rounded-xl bg-accent-400 text-navy-950">
              <FileUp className="size-5" />
            </span>
            <span>
              <span className="block text-[11px] tracking-[0.14em] text-slate-400 uppercase">Дараагийн даалгавар</span>
              <span className="block font-medium">
                {next.name} · <span className={cn((daysUntil(next.due_date) ?? 9) <= 3 ? 'text-accent-400' : 'text-slate-300')}>{dueLabel(next.due_date)}</span>
              </span>
            </span>
            <ArrowRight className="size-4 text-slate-400 transition group-hover:translate-x-0.5" />
          </Link>
        ) : (
          p && <Badge tone={PROJECT_STATUS[p.status].tone} dot>{PROJECT_STATUS[p.status].label}</Badge>
        )}
      </Hero>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader eyebrow="Үе шатууд" title="Даалгавар ба оноо" actions={<Link to="/assignments" className="text-[13px] font-medium text-brand-600 hover:underline">Бүгдийг харах →</Link>} />
          <CardBody>
            {list.length === 0 ? (
              <p className="text-sm text-slate-500">Сэдэв батлагдсаны дараа үзлэгийн даалгаврууд энд харагдана.</p>
            ) : (
              <ul className="space-y-3">
                {list.map((a) => (
                  <li key={a.id}>
                    <Link to={p ? `/work/${p.id}/${a.id}` : '/assignments'} className="flex items-center gap-4 rounded-xl px-2 py-2 transition hover:bg-paper">
                      <span className={cn('size-2.5 rounded-full', a.points !== null && (a.evaluator_count ?? 0) > 0 ? 'bg-emerald-500' : a.submission_id ? 'bg-brand-500' : 'bg-slate-300')} />
                      <span className="w-40 shrink-0 text-[13.5px] font-medium text-slate-800">{a.name}</span>
                      <ProgressBar value={a.points ?? 0} max={a.max_score} className="flex-1" />
                      {a.ai_percent !== null && (
                        <span className="hidden items-center gap-1 text-xs font-semibold text-ai-600 tabular sm:inline-flex">
                          <Sparkles className="size-3" />
                          {Math.round(a.ai_percent)}%
                        </span>
                      )}
                      <span className="w-14 text-right font-display text-sm font-semibold text-navy-900 tabular">
                        {formatScore(a.points)}
                        <span className="text-[10px] text-slate-400">/{formatScore(a.max_score)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {graded.length > 0 && <p className="mt-4 text-xs text-slate-500">{graded.length} үе шат дүгнэгдсэн.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader eyebrow="Эхлэх алхам" title="Хийх ажлын жагсаалт" />
          <CardBody>
            <ol className="space-y-2">
              {steps.map((s, i) => (
                <li key={s.label}>
                  <Link
                    to={s.to}
                    className={cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] transition',
                      i === firstTodo ? 'bg-brand-50 font-medium text-brand-700 ring-1 ring-brand-100' : 'hover:bg-paper',
                      s.done && 'text-slate-400 line-through decoration-slate-300',
                    )}
                  >
                    <span className={cn('flex size-7 items-center justify-center rounded-lg', s.done ? 'bg-emerald-50 text-emerald-600' : i === firstTodo ? 'bg-brand-600 text-white' : 'bg-paper text-slate-400 ring-1 ring-line')}>
                      {s.done ? <CheckCircle2 className="size-4" /> : <s.icon className="size-4" />}
                    </span>
                    {s.label}
                  </Link>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ Багш, шүүмжлэгч
function StaffDashboard() {
  const me = useProfile()
  const dash = useAsync(() => api<{ to_grade: number; advised: number; my_topics: number }>('/dashboard'), [])
  const assignments = useAsync(() => api<{ assignments: StaffAssignment[] }>('/assignments').then((r) => r.assignments), [])
  if (dash.loading && !dash.data) return <LoadingState />
  if (dash.error || !dash.data) return <ErrorState error={dash.error} onRetry={dash.reload} />
  const d = dash.data
  return (
    <>
      <Hero title={d.to_grade ? `Танд үнэлэх ${d.to_grade} материал хүлээгдэж байна.` : 'Одоогоор үнэлэх шинэ материал алга.'}>
        <div className="flex flex-wrap gap-2">
          <Link to="/assignments" className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent-400 px-5 text-sm font-semibold text-navy-950 hover:bg-accent-500">
            <ClipboardCheck className="size-4" /> Үнэлгээ рүү
          </Link>
          {me.role !== 'reviewer' && (
            <Link to="/topics" className="inline-flex h-11 items-center gap-2 rounded-xl bg-white/10 px-5 text-sm font-medium text-white ring-1 ring-white/15 hover:bg-white/15">
              <Lightbulb className="size-4" /> Сэдэв санал болгох
            </Link>
          )}
        </div>
      </Hero>
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <StatCard label="Үнэлэх материал" value={d.to_grade} icon={<ClipboardCheck className="size-4" />} tone={d.to_grade ? 'amber' : 'slate'} />
        <StatCard label="Миний удирдаж буй төсөл" value={d.advised} icon={<FolderKanban className="size-4" />} />
        <StatCard label="Миний санал болгосон сэдэв" value={d.my_topics} icon={<Lightbulb className="size-4" />} tone="ai" />
      </div>
      <Card>
        <CardHeader eyebrow="Үзлэгүүд" title="Илгээмж ба үнэлгээний явц" />
        <CardBody>
          {assignments.loading && !assignments.data ? (
            <LoadingState />
          ) : (
            <ul className="divide-y divide-line">
              {(assignments.data ?? []).map((a) => (
                <li key={a.id}>
                  <Link to={`/board/${a.id}`} className="grid items-center gap-4 py-3 transition hover:bg-paper/50 sm:grid-cols-[180px_1fr_1fr_24px]">
                    <span>
                      <span className="block text-[14px] font-medium text-slate-900">{a.name}</span>
                      <span className="text-xs text-slate-500">{dueLabel(a.due_date)}</span>
                    </span>
                    <span>
                      <span className="mb-1 flex justify-between text-[11px] text-slate-500">
                        <span>Илгээсэн</span>
                        <span className="tabular">
                          {a.submitted_count}/{a.project_count}
                        </span>
                      </span>
                      <ProgressBar value={a.submitted_count} max={a.project_count} />
                    </span>
                    <span>
                      <span className="mb-1 flex justify-between text-[11px] text-slate-500">
                        <span>Миний үнэлсэн</span>
                        <span className="tabular">
                          {a.graded_by_me}/{a.project_count}
                        </span>
                      </span>
                      <ProgressBar value={a.graded_by_me} max={a.project_count} tone="green" />
                    </span>
                    <ArrowRight className="hidden size-4 text-slate-300 sm:block" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </>
  )
}

// ------------------------------------------------------------------ Тэнхим
interface ManagerCounts {
  students: number
  registrations: number
  topics_proposed: number
  topics_open: number
  projects_pending: number
  projects_approved: number
  submissions: number
  evaluations: number
}

function ManagerDashboard() {
  const dash = useAsync(() => api<{ counts: ManagerCounts }>('/dashboard').then((r) => r.counts), [])
  if (dash.loading && !dash.data) return <LoadingState />
  if (dash.error || !dash.data) return <ErrorState error={dash.error} onRetry={dash.reload} />
  const c = dash.data
  const funnel = [
    { label: 'Бүртгүүлсэн', value: c.registrations, of: c.students, to: '/registrations', icon: FileSignature },
    { label: 'Сэдэв батлагдсан', value: c.projects_approved, of: c.students, to: '/projects', icon: CheckCircle2 },
    { label: 'Илгээмж', value: c.submissions, to: '/assignments', icon: FileUp },
    { label: 'Илгээсэн үнэлгээ', value: c.evaluations, to: '/gradebook', icon: Sheet },
  ]
  const actions = [
    c.projects_pending > 0 && { text: `${c.projects_pending} сэдвийн хүсэлт батлагдахыг хүлээж байна`, to: '/projects', tone: 'amber' as const },
    c.topics_proposed > 0 && { text: `${c.topics_proposed} сэдэв багш нарын хэлэлцүүлэгт байна`, to: '/topics', tone: 'blue' as const },
    c.students - c.registrations > 0 && { text: `${c.students - c.registrations} оюутан төгсөгчийн бүртгэлээ бөглөөгүй`, to: '/registrations', tone: 'red' as const },
  ].filter(Boolean) as { text: string; to: string; tone: 'amber' | 'blue' | 'red' }[]

  return (
    <>
      <Hero title="Төгсөлтийн бүх урсгалын товч дүр зураг.">
        <div className="grid max-w-xl grid-cols-3 gap-3">
          {[
            ['Оюутан', c.students],
            ['Нээлттэй сэдэв', c.topics_open],
            ['Батлагдсан', c.projects_approved],
          ].map(([l, v]) => (
            <div key={l} className="rounded-2xl bg-white/[0.07] px-4 py-3 ring-1 ring-white/10">
              <p className="font-display text-2xl font-semibold tabular">{v}</p>
              <p className="text-xs text-slate-400">{l}</p>
            </div>
          ))}
        </div>
      </Hero>
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {funnel.map((f) => (
          <Link key={f.label} to={f.to} className="group rounded-2xl border border-line bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift">
            <div className="flex items-center justify-between">
              <span className="rounded-lg bg-brand-50 p-1.5 text-brand-600">
                <f.icon className="size-4" />
              </span>
              <ArrowRight className="size-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
            </div>
            <p className="mt-4 font-display text-[28px] leading-none font-semibold text-navy-900 tabular">
              {f.value}
              {f.of !== undefined && <span className="text-base text-slate-400">/{f.of}</span>}
            </p>
            <p className="mt-2 text-[13px] text-slate-500">{f.label}</p>
            {f.of !== undefined && <ProgressBar value={f.value} max={f.of} className="mt-3" />}
          </Link>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader eyebrow="Анхаарах" title="Шийдвэрлэх ажил" />
          <CardBody className="space-y-2">
            {actions.length === 0 ? (
              <Notice tone="green">Хүлээгдэж буй ажил алга. Бүх зүйл хэвийн байна.</Notice>
            ) : (
              actions.map((a) => (
                <Link key={a.text} to={a.to} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-[13.5px] transition hover:bg-paper">
                  <span className={cn('size-2 rounded-full', a.tone === 'amber' ? 'bg-accent-500' : a.tone === 'red' ? 'bg-red-500' : 'bg-brand-500')} />
                  <span className="flex-1 text-slate-800">{a.text}</span>
                  <ArrowRight className="size-4 text-slate-300" />
                </Link>
              ))
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader eyebrow="Хурдан холбоос" title="Excel, Forms, Teams-ийн оронд" />
          <CardBody className="grid grid-cols-2 gap-3">
            {[
              { to: '/registrations', icon: FileSignature, t: 'Бүртгэлийн маягт', d: 'Forms-ийн оронд' },
              { to: '/assignments', icon: BookOpenCheck, t: 'Үзлэгийн даалгавар', d: 'Teams-ийн оронд' },
              { to: '/gradebook', icon: Sheet, t: 'Дүнгийн нэгтгэл', d: 'Excel-ийн оронд' },
              { to: '/reviews', icon: GraduationCap, t: 'Шүүмж', d: 'Шүүмжлэгч хуваарилах' },
            ].map((x) => (
              <Link key={x.to} to={x.to} className="rounded-xl bg-paper p-4 ring-1 ring-line transition hover:bg-white hover:shadow-card">
                <x.icon className="size-5 text-brand-600" />
                <p className="mt-3 text-[13.5px] font-semibold text-slate-900">{x.t}</p>
                <p className="text-xs text-slate-500">{x.d}</p>
              </Link>
            ))}
          </CardBody>
        </Card>
      </div>
    </>
  )
}

export function DashboardPage() {
  const profile = useProfile()
  if (profile.role === 'student') return <StudentDashboard />
  if (MANAGER_ROLES.includes(profile.role)) return <ManagerDashboard />
  return <StaffDashboard />
}

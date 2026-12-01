// Teams-ийн assignment шиг: оюутанд үзлэг бүрийн даалгавар, багшид үзлэг бүрийн самбар
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardList, Clock3, MessageSquare, Search, Sparkles } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Badge, Card, EmptyState, ErrorState, Input, LoadingState, Notice, PageHeader, ProgressBar, ScoreRing, Table, Tabs, Td, Th } from '@/components/ui'
import { api } from '@/lib/http'
import { daysUntil, dueLabel, timeAgo } from '@/lib/meta'
import type { BoardRow, Milestone, StaffAssignment, StudentAssignment } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, formatScore } from '@/lib/utils'

const MONTHS = ['1-р сар', '2-р сар', '3-р сар', '4-р сар', '5-р сар', '6-р сар', '7-р сар', '8-р сар', '9-р сар', '10-р сар', '11-р сар', '12-р сар']

function DateBlock({ date, tone }: { date: string | null; tone: 'brand' | 'red' | 'slate' | 'green' }) {
  const d = date ? new Date(`${date.slice(0, 10)}T00:00:00`) : null
  const cls = { brand: 'bg-brand-50 text-brand-700', red: 'bg-red-50 text-red-700', slate: 'bg-paper text-slate-500', green: 'bg-emerald-50 text-emerald-700' }[tone]
  return (
    <div className={cn('flex size-16 shrink-0 flex-col items-center justify-center rounded-2xl', cls)}>
      {d ? (
        <>
          <span className="font-display text-xl leading-none font-semibold tabular">{d.getDate()}</span>
          <span className="mt-1 text-[10px] font-medium">{MONTHS[d.getMonth()]}</span>
        </>
      ) : (
        <Clock3 className="size-5" />
      )}
    </div>
  )
}

type StudentStatus = 'todo' | 'submitted' | 'graded'
function studentStatus(a: StudentAssignment): StudentStatus {
  if (a.points !== null && (a.evaluator_count ?? 0) > 0) return 'graded'
  if (a.submission_id) return 'submitted'
  return 'todo'
}

function StudentAssignments({ data }: { data: { project: { id: number; status: string } | null; assignments: StudentAssignment[] } }) {
  const [tab, setTab] = useState<'all' | StudentStatus>('all')
  if (!data.project) {
    return (
      <Card>
        <EmptyState
          icon={<ClipboardList className="size-5" />}
          title="Эхлээд дипломын сэдвээ сонгоно уу"
          description="Сэдэв тань батлагдсаны дараа I, II, III үзлэг болон хамгаалалтын даалгавар энд гарч ирнэ."
          action={
            <Link to="/topics" className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">
              Сэдвийн сан руу <ArrowRight className="size-4" />
            </Link>
          }
        />
      </Card>
    )
  }
  const rows = data.assignments.map((a) => ({ a, s: studentStatus(a) }))
  const count = (s: StudentStatus) => rows.filter((r) => r.s === s).length
  const shown = rows.filter((r) => tab === 'all' || r.s === tab)
  return (
    <>
      {data.project.status !== 'approved' && (
        <div className="mb-6">
          <Notice tone="amber" title="Сэдэв батлагдаагүй байна">
            Тэнхим таны сэдвийг баталсны дараа материал илгээх боломжтой болно.
          </Notice>
        </div>
      )}
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'all', label: 'Бүгд', count: rows.length },
          { value: 'todo', label: 'Хүлээгдэж буй', count: count('todo') },
          { value: 'submitted', label: 'Илгээсэн', count: count('submitted') },
          { value: 'graded', label: 'Дүгнэгдсэн', count: count('graded') },
        ]}
      />
      <ul className="space-y-3">
        {shown.map(({ a, s }, i) => {
          const d = daysUntil(a.due_date)
          const late = s === 'todo' && d !== null && d < 0
          return (
            <li key={a.id} className="animate-rise" style={{ animationDelay: `${i * 40}ms` }}>
              <Link
                to={`/work/${data.project!.id}/${a.id}`}
                className="group flex flex-wrap items-center gap-5 rounded-2xl border border-line bg-white p-4 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift sm:flex-nowrap"
              >
                <DateBlock date={a.due_date} tone={s === 'graded' ? 'green' : late ? 'red' : a.is_open ? 'brand' : 'slate'} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display text-[15px] font-semibold text-navy-900">{a.name}</p>
                    {s === 'graded' && <Badge tone="green" dot>Дүгнэгдсэн</Badge>}
                    {s === 'submitted' && <Badge tone="blue" dot>Илгээсэн</Badge>}
                    {s === 'todo' && <Badge tone={late ? 'red' : 'amber'} dot>{late ? 'Хоцорсон' : 'Хүлээгдэж буй'}</Badge>}
                    {!a.is_open && <Badge>Хаагдсан</Badge>}
                    {a.is_late && <Badge tone="red">Хугацаа хэтэрч илгээсэн</Badge>}
                  </div>
                  <p className="mt-1 line-clamp-1 text-[13px] text-slate-500">
                    {s === 'todo' ? dueLabel(a.due_date) : a.file_name ? `${a.file_name} · ${a.version}-р хувилбар · ${timeAgo(a.submitted_at!)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-5">
                  {a.ai_status === 'done' && a.ai_percent !== null && (
                    <div className="flex items-center gap-2" title="Шаардлагад нийцсэн хувь">
                      <ScoreRing value={a.ai_percent} size={42} stroke={4} tone="ai" label={<Sparkles className="size-3.5 text-ai-600" />} />
                      <div className="leading-tight">
                        <p className="font-display text-sm font-semibold text-navy-900 tabular">{Math.round(a.ai_percent)}%</p>
                        <p className="text-[10px] text-slate-500">нийцэл</p>
                      </div>
                    </div>
                  )}
                  <div className="w-20 text-right leading-tight">
                    <p className="font-display text-lg font-semibold text-navy-900 tabular">
                      {formatScore(a.points)}
                      <span className="text-xs text-slate-400">/{formatScore(a.max_score)}</span>
                    </p>
                    <p className="text-[10px] text-slate-500">оноо</p>
                  </div>
                  <ArrowRight className="size-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
                </div>
              </Link>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function StaffAssignments({ data }: { data: { assignments: StaffAssignment[] } }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {data.assignments.map((a, i) => {
        const d = daysUntil(a.due_date)
        return (
          <Link
            key={a.id}
            to={`/board/${a.id}`}
            className="group flex animate-rise flex-col rounded-2xl border border-line bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift"
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <div className="flex items-start justify-between gap-3">
              <DateBlock date={a.due_date} tone={!a.is_open ? 'slate' : d !== null && d < 0 ? 'red' : 'brand'} />
              <div className="flex flex-col items-end gap-1.5">
                <Badge tone={a.is_open ? 'green' : 'slate'} dot>
                  {a.is_open ? 'Нээлттэй' : 'Хаагдсан'}
                </Badge>
                {a.in_committee && <Badge tone="blue">Комисст</Badge>}
              </div>
            </div>
            <p className="mt-4 font-display text-lg font-semibold text-navy-900">{a.name}</p>
            <p className="text-[13px] text-slate-500">
              Дээд оноо {formatScore(a.max_score)} · {dueLabel(a.due_date)}
            </p>
            <div className="mt-5 space-y-3">
              <div>
                <div className="mb-1.5 flex justify-between text-xs text-slate-500">
                  <span>Материал илгээсэн</span>
                  <span className="font-medium text-slate-700 tabular">
                    {a.submitted_count}/{a.project_count}
                  </span>
                </div>
                <ProgressBar value={a.submitted_count} max={a.project_count} />
              </div>
              <div>
                <div className="mb-1.5 flex justify-between text-xs text-slate-500">
                  <span>Миний үнэлсэн</span>
                  <span className="font-medium text-slate-700 tabular">
                    {a.graded_by_me}/{a.project_count}
                  </span>
                </div>
                <ProgressBar value={a.graded_by_me} max={a.project_count} tone="green" />
              </div>
            </div>
            <span className="mt-5 inline-flex items-center gap-1 text-[13px] font-medium text-brand-600">
              Самбар нээх <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
            </span>
          </Link>
        )
      })}
    </div>
  )
}

export function AssignmentsPage() {
  const me = useProfile()
  const { data, loading, error, reload } = useAsync(
    () => api<{ project: { id: number; status: string } | null; assignments: (StudentAssignment | StaffAssignment)[] }>('/assignments'),
    [],
  )
  return (
    <>
      <PageHeader
        eyebrow="Үзлэг, даалгавар"
        title={me.role === 'student' ? 'Миний даалгаврууд' : 'Үзлэгийн самбарууд'}
        description={
          me.role === 'student'
            ? 'Үзлэг бүрт материалаа илгээж, AI-ийн нийцлийн шалгалт, багшийн feedback болон оноогоо эндээс харна.'
            : 'Үзлэг бүрийн илгээмж, AI нийцэл, таны үнэлгээний явцыг нэг дороос хянана.'
        }
      />
      {loading && !data ? (
        <LoadingState />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : me.role === 'student' ? (
        <StudentAssignments data={data as { project: { id: number; status: string } | null; assignments: StudentAssignment[] }} />
      ) : (
        <StaffAssignments data={data as { assignments: StaffAssignment[] }} />
      )}
    </>
  )
}

// ------------------------------------------------------------------ Багшийн самбар (нэг үзлэг)
type BoardFilter = 'all' | 'to_grade' | 'missing' | 'done' | 'mine'

export function BoardPage() {
  const { milestoneId } = useParams()
  const { data, loading, error, reload } = useAsync(() => api<{ milestone: Milestone; rows: BoardRow[] }>(`/milestones/${milestoneId}/board`), [milestoneId])
  const [filter, setFilter] = useState<BoardFilter>('all')
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const all = data?.rows ?? []
    const term = q.trim().toLowerCase()
    return all
      .filter((r) =>
        filter === 'to_grade'
          ? r.can_evaluate && r.submission_id && r.my_evaluation_status !== 'submitted'
          : filter === 'missing'
            ? !r.submission_id
            : filter === 'done'
              ? r.my_evaluation_status === 'submitted'
              : filter === 'mine'
                ? r.is_my_student
                : true,
      )
      .filter((r) => !term || r.title.toLowerCase().includes(term) || (r.members ?? '').toLowerCase().includes(term))
  }, [data, filter, q])

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  const all = data.rows
  const n = (f: (r: BoardRow) => boolean) => all.filter(f).length

  return (
    <>
      <Link to="/assignments" className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-navy-900">
        <ArrowLeft className="size-4" /> Бүх үзлэг
      </Link>
      <PageHeader
        eyebrow="Үзлэгийн самбар"
        title={data.milestone.name}
        description={`${dueLabel(data.milestone.due_date)} · дээд оноо ${formatScore(data.milestone.max_score)}. Мөрөн дээр дарж материалыг харж, AI тайланг шалгаад үнэлгээ өгнө.`}
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-4">
        {[
          { label: 'Нийт төсөл', value: all.length, tone: 'text-navy-900' },
          { label: 'Илгээсэн', value: n((r) => Boolean(r.submission_id)), tone: 'text-brand-600' },
          { label: 'Миний үнэлэх', value: n((r) => r.can_evaluate && Boolean(r.submission_id) && r.my_evaluation_status !== 'submitted'), tone: 'text-accent-600' },
          { label: 'Үнэлсэн', value: n((r) => r.my_evaluation_status === 'submitted'), tone: 'text-emerald-700' },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-line bg-white px-4 py-3 shadow-card">
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className={cn('mt-1 font-display text-2xl font-semibold tabular', s.tone)}>{s.value}</p>
          </div>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <Tabs
            value={filter}
            onChange={setFilter}
            items={[
              { value: 'all', label: 'Бүгд' },
              { value: 'to_grade', label: 'Үнэлэх' },
              { value: 'missing', label: 'Илгээгээгүй' },
              { value: 'done', label: 'Үнэлсэн' },
              { value: 'mine', label: 'Миний оюутан' },
            ]}
          />
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Сэдэв, оюутнаар хайх" className="h-10 pl-9" aria-label="Хайх" />
          </div>
        </div>
        {rows.length === 0 ? (
          <EmptyState title="Тохирох төсөл алга" description="Шүүлтүүрээ өөрчилж үзнэ үү." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Төсөл</Th>
                <Th>Илгээмж</Th>
                <Th className="text-center">AI нийцэл</Th>
                <Th className="text-center">Миний үнэлгээ</Th>
                <Th className="text-right">Оноо</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.project_id} className="group cursor-pointer transition-colors hover:bg-paper">
                  <Td className="max-w-[360px]">
                    <Link to={`/work/${r.project_id}/${data.milestone.id}`} className="block">
                      <p className="line-clamp-1 font-medium text-slate-900 group-hover:text-brand-700">{r.title}</p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                        {r.members}
                        {r.is_my_student && <span className="ml-1.5 text-brand-600">· миний оюутан</span>}
                      </p>
                    </Link>
                  </Td>
                  <Td>
                    {r.submission_id ? (
                      <div className="text-xs">
                        <p className="line-clamp-1 font-medium text-slate-700">{r.file_name}</p>
                        <p className="mt-0.5 flex items-center gap-2 text-slate-500">
                          v{r.version} · {timeAgo(r.submitted_at!)}
                          {r.is_late && <Badge tone="red">Хоцорсон</Badge>}
                          {r.comment_count > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <MessageSquare className="size-3" />
                              {r.comment_count}
                            </span>
                          )}
                        </p>
                      </div>
                    ) : (
                      <Badge tone="slate">Илгээгээгүй</Badge>
                    )}
                  </Td>
                  <Td className="text-center">
                    {r.ai_status === 'done' && r.ai_percent !== null ? (
                      <span
                        className={cn(
                          'inline-flex min-w-14 justify-center rounded-full px-2 py-0.5 text-xs font-semibold tabular',
                          r.ai_percent >= 75 ? 'bg-emerald-50 text-emerald-700' : r.ai_percent >= 40 ? 'bg-accent-50 text-accent-600' : 'bg-red-50 text-red-700',
                        )}
                      >
                        {Math.round(r.ai_percent)}%
                      </span>
                    ) : r.ai_status === 'running' || r.ai_status === 'pending' ? (
                      <span className="text-xs text-ai-600">шалгаж байна…</span>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </Td>
                  <Td className="text-center">
                    {r.my_evaluation_status === 'submitted' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="size-4" /> {formatScore(r.my_total)}
                      </span>
                    ) : r.my_evaluation_status === 'draft' ? (
                      <Badge tone="amber">Ноорог</Badge>
                    ) : r.submission_id && r.can_evaluate ? (
                      <Badge tone="blue">Үнэлэх</Badge>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </Td>
                  <Td className="text-right">
                    <span className="font-display font-semibold text-navy-900 tabular">{formatScore(r.points)}</span>
                    <span className="text-xs text-slate-400">/{formatScore(data.milestone.max_score)}</span>
                    {(r.evaluator_count ?? 0) > 0 && <p className="text-[10px] text-slate-400">{r.evaluator_count} үнэлэгч</p>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}

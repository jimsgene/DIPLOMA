// Teams-ийн assignment шиг: үзлэгүүдийг хугацааны тэнхлэг (timeline) дээр дарааллаар нь харуулна.
// Үзлэгийг дэлгэхэд тэр дор нь: оюутанд материал илгээх, AI, үнэлгээ; багшид самбар (төсөл дээр дарвал ажил нь цонхонд нээгдэнэ).
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, ClipboardList, Clock3, MessageSquare, Search, Sparkles } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Badge, Card, Dialog, EmptyState, ErrorState, Input, LoadingState, Notice, PageHeader, ProgressBar, ScoreRing, Table, Tabs, Td, Th } from '@/components/ui'
import { api } from '@/lib/http'
import { daysUntil, dueLabel, timeAgo } from '@/lib/meta'
import type { BoardRow, Milestone, StaffAssignment, StudentAssignment } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, formatScore } from '@/lib/utils'
import { WorkView } from '@/pages/WorkPage'

const MONTHS = ['1-р сар', '2-р сар', '3-р сар', '4-р сар', '5-р сар', '6-р сар', '7-р сар', '8-р сар', '9-р сар', '10-р сар', '11-р сар', '12-р сар']

type NodeTone = 'done' | 'current' | 'late' | 'upcoming' | 'closed'

/** Тэнхлэг дээрх огнооны цэг */
function DateNode({ date, tone }: { date: string | null; tone: NodeTone }) {
  const d = date ? new Date(`${date.slice(0, 10)}T00:00:00`) : null
  const cls = {
    done: 'bg-emerald-600 text-white',
    current: 'bg-brand-600 text-white ring-4 ring-brand-100',
    late: 'bg-red-600 text-white',
    upcoming: 'bg-white text-brand-600 ring-2 ring-brand-200',
    closed: 'bg-muted text-slate-500',
  }[tone]
  return (
    <div className={cn('relative z-10 flex size-14 shrink-0 flex-col items-center justify-center rounded-full', cls)}>
      {d ? (
        <>
          <span className="text-lg leading-none font-bold tabular">{d.getDate()}</span>
          <span className="mt-0.5 text-[9.5px] font-semibold">{MONTHS[d.getMonth()]}</span>
        </>
      ) : (
        <Clock3 className="size-5" />
      )}
    </div>
  )
}

/** Тэнхлэгийн нэг алхам: толгой дээр дарахад доор нь агуулга задарна */
function TimelineStep({
  date,
  tone,
  last,
  open,
  onToggle,
  header,
  aside,
  children,
}: {
  date: string | null
  tone: NodeTone
  last: boolean
  open: boolean
  onToggle: () => void
  header: ReactNode
  aside?: ReactNode
  children?: ReactNode
}) {
  return (
    <li className={cn('relative flex gap-4', !last && 'pb-5')}>
      {!last && <span className="absolute top-14 bottom-0 left-[27px] w-0.5 bg-line" aria-hidden />}
      <DateNode date={date} tone={tone} />
      <div className="min-w-0 flex-1">
        <Card className={cn('transition-shadow', open && 'shadow-lift')}>
          <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4 text-left">
            <div className="min-w-0 flex-1">{header}</div>
            {aside}
            <ChevronDown className={cn('size-5 shrink-0 text-slate-400 transition-transform', open && 'rotate-180 text-brand-600')} aria-hidden />
          </button>
          {open && <div className="border-t border-black/5 px-5 pt-4 pb-5">{children}</div>}
        </Card>
      </div>
    </li>
  )
}

type StudentStatus = 'todo' | 'submitted' | 'graded'
function studentStatus(a: StudentAssignment): StudentStatus {
  if (a.points !== null && (a.evaluator_count ?? 0) > 0) return 'graded'
  if (a.submission_id) return 'submitted'
  return 'todo'
}

function StudentAssignments({ data, onChanged }: { data: { project: { id: number; status: string } | null; assignments: StudentAssignment[] }; onChanged: () => void }) {
  const [tab, setTab] = useState<'all' | StudentStatus>('all')
  const rows = data.assignments.map((a) => ({ a, s: studentStatus(a) }))
  // Анхдагчаар хамгийн ойрын хийх ёстой үзлэг задарсан байна
  const [openId, setOpenId] = useState<number | null>(() => rows.find((r) => r.s === 'todo' && r.a.is_open)?.a.id ?? null)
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
  const projectId = data.project.id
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
      {shown.length === 0 ? (
        <Card>
          <EmptyState title="Энэ ангилалд үзлэг алга" />
        </Card>
      ) : (
        <ol>
          {shown.map(({ a, s }, i) => {
            const d = daysUntil(a.due_date)
            const late = s === 'todo' && d !== null && d < 0
            const tone: NodeTone = s === 'graded' ? 'done' : late ? 'late' : !a.is_open ? 'closed' : s === 'todo' ? 'current' : 'upcoming'
            const open = openId === a.id
            return (
              <TimelineStep
                key={a.id}
                date={a.due_date}
                tone={tone}
                last={i === shown.length - 1}
                open={open}
                onToggle={() => setOpenId(open ? null : a.id)}
                header={
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[15px] font-bold text-heading">{a.name}</p>
                      {s === 'graded' && <Badge tone="green" dot>Дүгнэгдсэн</Badge>}
                      {s === 'submitted' && <Badge tone="blue" dot>Илгээсэн</Badge>}
                      {s === 'todo' && <Badge tone={late ? 'red' : 'amber'} dot>{late ? 'Хоцорсон' : 'Хүлээгдэж буй'}</Badge>}
                      {!a.is_open && <Badge>Хаагдсан</Badge>}
                      {a.is_late && <Badge tone="red">Хугацаа хэтэрч илгээсэн</Badge>}
                    </div>
                    <p className="mt-1 line-clamp-1 text-[13px] text-slate-500">
                      {s === 'todo' ? dueLabel(a.due_date) : a.file_name ? `${a.file_name} · ${a.version}-р хувилбар · ${timeAgo(a.submitted_at!)}` : ''}
                    </p>
                  </>
                }
                aside={
                  <div className="flex items-center gap-5">
                    {a.ai_status === 'done' && a.ai_percent !== null && (
                      <div className="flex items-center gap-2" title="Шаардлагад нийцсэн хувь">
                        <ScoreRing value={a.ai_percent} size={38} stroke={4} tone="ai" label={<Sparkles className="size-3 text-ai-600" />} />
                        <p className="text-sm font-semibold text-navy-900 tabular">{Math.round(a.ai_percent)}%</p>
                      </div>
                    )}
                    <div className="w-16 text-right leading-tight">
                      <p className="text-lg font-bold text-navy-900 tabular">
                        {formatScore(a.points)}
                        <span className="text-xs font-normal text-slate-400">/{formatScore(a.max_score)}</span>
                      </p>
                      <p className="text-[10px] text-slate-500">оноо</p>
                    </div>
                  </div>
                }
              >
                <WorkView embedded projectId={projectId} milestoneId={a.id} onChanged={onChanged} />
              </TimelineStep>
            )
          })}
        </ol>
      )}
    </>
  )
}

function StaffAssignments({ data, onChanged }: { data: { assignments: StaffAssignment[] }; onChanged: () => void }) {
  const list = data.assignments
  // Анхдагчаар хугацаа нь болоогүй хамгийн ойрын нээлттэй үзлэг задарна
  const [openId, setOpenId] = useState<number | null>(
    () => (list.find((a) => a.is_open && (daysUntil(a.due_date) ?? 0) >= 0) ?? list.find((a) => a.is_open))?.id ?? null,
  )
  if (list.length === 0) {
    return (
      <Card>
        <EmptyState icon={<ClipboardList className="size-5" />} title="Үзлэг тохируулаагүй байна" />
      </Card>
    )
  }
  return (
    <ol>
      {list.map((a, i) => {
        const d = daysUntil(a.due_date)
        const allGraded = a.project_count > 0 && a.graded_by_me >= a.project_count
        const tone: NodeTone = !a.is_open ? 'closed' : allGraded ? 'done' : d !== null && d < 0 ? 'late' : a.id === openId ? 'current' : 'upcoming'
        const open = openId === a.id
        return (
          <TimelineStep
            key={a.id}
            date={a.due_date}
            tone={tone}
            last={i === list.length - 1}
            open={open}
            onToggle={() => setOpenId(open ? null : a.id)}
            header={
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={cn('size-2.5 shrink-0 rounded-full', !a.is_open ? 'bg-slate-300' : d !== null && d < 0 ? 'bg-red-500' : 'bg-emerald-500')}
                  title={!a.is_open ? 'Хаагдсан' : 'Нээлттэй'}
                  aria-label={!a.is_open ? 'Хаагдсан' : 'Нээлттэй'}
                />
                <p className="text-[15px] font-bold text-heading">{a.name}</p>
                {a.is_open && d !== null && (
                  <span
                    className={cn('rounded px-1.5 py-0.5 text-[11px] font-semibold tabular', d < 0 ? 'bg-red-50 text-red-600' : d <= 3 ? 'bg-accent-50 text-accent-600' : 'bg-muted text-slate-500')}
                    title={dueLabel(a.due_date)}
                  >
                    {d < 0 ? `+${-d} хоног` : d === 0 ? 'Өнөөдөр' : `${d} хоног`}
                  </span>
                )}
                {a.in_committee && <Badge tone="blue">Комисст</Badge>}
              </div>
            }
            aside={
              <div className="flex w-full items-center gap-5 sm:w-auto">
                <div className="grid flex-1 grid-cols-2 gap-4 sm:w-64 sm:flex-none">
                  <div>
                    <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                      <span>Илгээсэн</span>
                      <span className="font-semibold text-slate-700 tabular">
                        {a.submitted_count}/{a.project_count}
                      </span>
                    </div>
                    <ProgressBar value={a.submitted_count} max={a.project_count} />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                      <span>Миний үнэлсэн</span>
                      <span className="font-semibold text-slate-700 tabular">
                        {a.graded_by_me}/{a.project_count}
                      </span>
                    </div>
                    <ProgressBar value={a.graded_by_me} max={a.project_count} tone="green" />
                  </div>
                </div>
                <div className="w-14 text-right leading-tight" title={`Дээд оноо ${formatScore(a.max_score)}`}>
                  <p className="text-base font-bold text-navy-900 tabular">
                    —<span className="text-xs font-normal text-slate-400">/{formatScore(a.max_score)}</span>
                  </p>
                  <p className="text-[10px] text-slate-500">оноо</p>
                </div>
              </div>
            }
          >
            <BoardPanel milestoneId={a.id} onChanged={onChanged} />
          </TimelineStep>
        )
      })}
    </ol>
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
        title={me.role === 'student' ? 'Миний даалгаврууд' : 'Үзлэгүүд'}
      />
      {loading && !data ? (
        <LoadingState />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : me.role === 'student' ? (
        <StudentAssignments data={data as { project: { id: number; status: string } | null; assignments: StudentAssignment[] }} onChanged={() => void reload()} />
      ) : (
        <StaffAssignments data={data as { assignments: StaffAssignment[] }} onChanged={() => void reload()} />
      )}
    </>
  )
}

// ------------------------------------------------------------------ Багшийн самбар (нэг үзлэг)
type BoardFilter = 'all' | 'to_grade' | 'missing' | 'done' | 'mine'

/** Нэг үзлэгийн самбар: шүүлт, хайлт, төслүүдийн хүснэгт. Төсөл дээр дарахад ажил нь цонхонд нээгдэнэ. */
function BoardPanel({ milestoneId, onChanged }: { milestoneId: number | string; onChanged?: () => void }) {
  const { data, loading, error, reload } = useAsync(() => api<{ milestone: Milestone; rows: BoardRow[] }>(`/milestones/${milestoneId}/board`), [milestoneId])
  const [filter, setFilter] = useState<BoardFilter>('all')
  const [q, setQ] = useState('')
  const [work, setWork] = useState<BoardRow | null>(null)
  const [dirty, setDirty] = useState(false)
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
  const closeWork = () => {
    setWork(null)
    if (dirty) {
      setDirty(false)
      void reload()
      onChanged?.()
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'all', label: 'Бүгд', count: all.length },
            { value: 'to_grade', label: 'Үнэлэх', count: n((r) => r.can_evaluate && Boolean(r.submission_id) && r.my_evaluation_status !== 'submitted') },
            { value: 'missing', label: 'Илгээгээгүй', count: n((r) => !r.submission_id) },
            { value: 'done', label: 'Үнэлсэн', count: n((r) => r.my_evaluation_status === 'submitted') },
            { value: 'mine', label: 'Миний оюутан', count: n((r) => Boolean(r.is_my_student)) },
          ]}
        />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Сэдэв, оюутнаар хайх" className="pl-9" aria-label="Хайх" />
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
              <tr key={r.project_id} onClick={() => setWork(r)} className="group cursor-pointer transition-colors hover:bg-brand-50">
                <Td className="max-w-[360px]">
                  <button type="button" onClick={(e) => { e.stopPropagation(); setWork(r) }} className="block text-left">
                    <p className="line-clamp-1 font-medium text-slate-900 group-hover:text-brand-600">{r.title}</p>
                    <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                      {r.members}
                      {r.is_my_student && <span className="ml-1.5 text-brand-600">· миний оюутан</span>}
                    </p>
                  </button>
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
                  <span className="font-semibold text-navy-900 tabular">{formatScore(r.points)}</span>
                  <span className="text-xs text-slate-400">/{formatScore(data.milestone.max_score)}</span>
                  {(r.evaluator_count ?? 0) > 0 && <p className="text-[10px] text-slate-400">{r.evaluator_count} үнэлэгч</p>}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Dialog open={Boolean(work)} onClose={closeWork} size="full" title={work ? `${data.milestone.name} · ${work.members ?? ''}` : ''}>
        {work && <WorkView embedded projectId={work.project_id} milestoneId={data.milestone.id} onChanged={() => setDirty(true)} />}
      </Dialog>
    </>
  )
}

/** /board/:id — хуучин холбоосоор орвол нэг үзлэгийн самбар */
export function BoardPage() {
  const { milestoneId } = useParams()
  return (
    <>
      <Link to="/assignments" className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-navy-900">
        <ArrowLeft className="size-4" /> Бүх үзлэг
      </Link>
      <Card className="p-5">
        <BoardPanel milestoneId={milestoneId!} />
      </Card>
    </>
  )
}

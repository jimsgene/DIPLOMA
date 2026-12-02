// Оюутны «Миний диплом», тэнхимийн төслийн жагсаалт ба дэлгэрэнгүй (батлах, удирдагч/шүүмжлэгч оноох)
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpenCheck, CheckCircle2, FolderKanban, Lightbulb, Search, Sparkles, UserCheck, XCircle } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Notice,
  PageHeader,
  ProgressBar,
  ScoreRing,
  Select,
  Table,
  Tabs,
  Td,
  Textarea,
  Th,
} from '@/components/ui'
import { Journey, type JourneyStep } from '@/components/workflow'
import { api, fieldErrors } from '@/lib/http'
import { MANAGER_ROLES, PROJECT_STATUS } from '@/lib/labels'
import { timeAgo, useMeta } from '@/lib/meta'
import type { Project, ProjectMilestoneRow, ProjectStatus, User } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage, formatDate, formatScore } from '@/lib/utils'
import { TopicFormFields, toPayload, type TopicDraft } from './TopicsPage'
import { ClosingCard, MyScheduleCard, PlanCard, ReferenceCard } from '@/components/ProjectProcess'

interface ProjectDetail {
  project: Project
  decisions: { id: number; decision: string; comment: string | null; created_at: string; decided_by_name: string }[]
  milestones: ProjectMilestoneRow[]
}

function journeyOf(d: ProjectDetail | null, registered: boolean): JourneyStep[] {
  const ms = d?.milestones ?? []
  const steps: JourneyStep[] = [
    { key: 'reg', label: 'Бүртгэл', state: registered ? 'done' : 'current' },
    { key: 'topic', label: 'Сэдэв', state: d?.project.status === 'approved' ? 'done' : registered ? 'current' : 'todo' },
  ]
  let currentSet = steps.some((s) => s.state === 'current')
  for (const m of ms) {
    const done = m.points !== null && m.evaluator_count > 0
    const state: JourneyStep['state'] = done ? 'done' : !currentSet && d?.project.status === 'approved' ? 'current' : 'todo'
    if (state === 'current') currentSet = true
    steps.push({ key: m.code, label: m.name.replace(' хамгаалалт', ''), state, hint: done ? `${formatScore(m.points)}/${formatScore(m.max_score)}` : undefined })
  }
  return steps
}

function MilestoneTable({ project, rows }: { project: Project; rows: ProjectMilestoneRow[] }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Үе шат</Th>
          <Th>Хугацаа</Th>
          <Th>Илгээмж</Th>
          <Th className="text-center">AI нийцэл</Th>
          <Th className="text-right">Оноо</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((m) => (
          <tr key={m.milestone_id} className="hover:bg-paper">
            <Td>
              {m.code === 'review' ? (
                <span className="font-medium text-slate-900">{m.name}</span>
              ) : (
                <Link to={`/work/${project.id}/${m.milestone_id}`} className="font-medium text-slate-900 hover:text-brand-700">
                  {m.name}
                </Link>
              )}
            </Td>
            <Td className="text-slate-600">{formatDate(m.due_date)}</Td>
            <Td className="text-slate-600">{m.code === 'review' ? (project.reviewer_name ?? '—') : m.submission_count ? `${m.submission_count} хувилбар · ${timeAgo(m.last_submitted_at!)}` : '—'}</Td>
            <Td className="text-center">
              {m.ai_percent !== null ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-ai-600 tabular">
                  <Sparkles className="size-3" />
                  {Math.round(m.ai_percent)}%
                </span>
              ) : (
                <span className="text-slate-300">—</span>
              )}
            </Td>
            <Td className="text-right">
              <span className="font-display font-semibold text-navy-900 tabular">{formatScore(m.points)}</span>
              <span className="text-xs text-slate-400">/{formatScore(m.max_score)}</span>
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  )
}

function ProjectHero({ d, registered }: { d: ProjectDetail; registered: boolean }) {
  const p = d.project
  const st = PROJECT_STATUS[p.status]
  return (
    <Card className="overflow-hidden">
      <div className="relative overflow-hidden bg-navy-950 px-6 py-7 text-white sm:px-8">
        <div className="bg-grid absolute inset-0 opacity-60 [mask-image:linear-gradient(to_left,black,transparent)]" aria-hidden />
        <div className="absolute -top-24 right-0 size-72 rounded-full bg-brand-600/30 blur-3xl" aria-hidden />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={st.tone} dot>
                {st.label}
              </Badge>
              <span className="text-xs text-slate-400">{p.thesis_type_name}</span>
            </div>
            <h2 className="mt-3 font-display text-2xl leading-tight font-semibold">{p.title}</h2>
            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3 text-[13px] text-slate-300">
              <div className="flex -space-x-2">
                {p.members.map((m) => (
                  <Avatar key={m.id} name={m.full_name} size="sm" className="ring-2 ring-navy-950" />
                ))}
              </div>
              <span>{p.members.map((m) => m.full_name).join(', ')}</span>
              <span>
                Удирдагч: <span className="font-medium text-white">{p.advisor_name ?? 'оноогоогүй'}</span>
              </span>
              {p.reviewer_name && (
                <span>
                  Шүүмжлэгч: <span className="font-medium text-white">{p.reviewer_name}</span>
                </span>
              )}
            </div>
          </div>
          <ScoreRing
            value={p.total_points ?? 0}
            max={p.max_points || 100}
            size={104}
            stroke={9}
            tone="brand"
            className="[&_circle:first-child]:text-white/10"
            label={
              <>
                <span className="font-display text-2xl font-semibold tabular">{formatScore(p.total_points ?? 0)}</span>
                <span className="mt-1 text-[10px] text-slate-400">/ {formatScore(p.max_points ?? 100)} оноо</span>
              </>
            }
          />
        </div>
      </div>
      <div className="overflow-x-auto px-4 py-6 sm:px-8">
        <div className="min-w-[620px]">
          <Journey steps={journeyOf(d, registered)} />
        </div>
      </div>
    </Card>
  )
}

// ------------------------------------------------------------------ Оюутан: Миний диплом
function ProposeOwnTopic({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const [value, setValue] = useState<TopicDraft>({ thesis_type: '', title: '', title_en: '', problem: '', objective: '', expected_result: '', direction: '', organization: '' })
  const [codes, setCodes] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  async function submit() {
    setSaving(true)
    setErrors({})
    try {
      const member_codes = codes.split(/[\s,;]+/).map((c) => c.trim().toUpperCase()).filter(Boolean)
      await api('/projects', { method: 'POST', body: { topic: toPayload(value), member_codes } })
      toast.success('Сэдвийн санал илгээгдлээ. Тэнхим хянаж шийдвэрлэнэ.')
      onDone()
    } catch (e) {
      const f = fieldErrors(e)
      setErrors(Object.fromEntries(Object.entries(f).map(([k, v]) => [k.replace(/^topic\./, ''), v])))
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Card>
      <CardHeader eyebrow="Өөрийн сэдэв" title="Сэдвээ санал болгох" description="Дадлага хийсэн байгууллагын асуудлаар сэдэв дэвшүүлж болно. Тэнхим батлаад удирдагч ононо." />
      <CardBody>
        <TopicFormFields value={value} onChange={setValue} errors={errors} />
        <Field label="Хамтрагч оюутнуудын код" hint="Хөгжүүлэлтийн төрөлд 3 хүртэл оюутан. Таслалаар тусгаарлана." className="mt-4">
          {(id) => <Input id={id} value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="B21FA0000" />}
        </Field>
        <div className="mt-5 flex justify-end">
          <Button onClick={() => void submit()} loading={saving}>
            Батлуулахаар илгээх
          </Button>
        </div>
      </CardBody>
    </Card>
  )
}

function ResubmitDialog({ project, open, onClose, onDone }: { project: Project; open: boolean; onClose: () => void; onDone: () => void }) {
  const me = useProfile()
  const toast = useToast()
  const own = project.proposed_by === me.id
  const [value, setValue] = useState<TopicDraft>({
    thesis_type: project.thesis_type,
    title: project.title,
    title_en: project.title_en ?? '',
    problem: project.problem,
    objective: project.objective,
    expected_result: project.expected_result,
    direction: project.direction,
    organization: project.organization ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  async function submit() {
    setSaving(true)
    try {
      await api(`/projects/${project.id}/resubmit`, { method: 'POST', body: own ? toPayload(value) : {} })
      toast.success('Дахин илгээгдлээ.')
      onDone()
      onClose()
    } catch (e) {
      setErrors(fieldErrors(e))
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Засварлаад дахин илгээх"
      description={project.decision_comment ?? undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Болих
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            Дахин илгээх
          </Button>
        </>
      }
    >
      {own ? <TopicFormFields value={value} onChange={setValue} errors={errors} /> : <p className="text-sm text-slate-600">Удирдагч багштайгаа ярилцаж, тэнхимийн тайлбарын дагуу засвараа хийсний дараа дахин илгээнэ үү.</p>}
    </Dialog>
  )
}

export function MyThesisPage() {
  const navigate = useNavigate()
  const mine = useAsync(() => api<{ project: Project | null }>('/projects/mine').then((r) => r.project), [])
  const reg = useAsync(() => api<{ registration: { status: string } | null }>('/registrations/me').then((r) => r.registration), [])
  const detail = useAsync(() => (mine.data ? api<ProjectDetail>(`/projects/${mine.data.id}`) : Promise.resolve(null)), [mine.data?.id])
  const [mode, setMode] = useState<'choose' | 'own'>('choose')
  const [resubmit, setResubmit] = useState(false)

  if ((mine.loading && mine.data === undefined) || (mine.data && detail.loading && !detail.data)) return <LoadingState />
  if (mine.error) return <ErrorState error={mine.error} onRetry={mine.reload} />

  if (!mine.data) {
    return (
      <>
        <PageHeader eyebrow="Миний диплом" title="Дипломын сэдвээ тодорхойлъё" description="Багш нарын санал болгосон сэдвээс сонгох эсвэл өөрийн сэдвийг санал болгоно уу." />
        {!reg.data && (
          <div className="mb-6">
            <Notice tone="amber" title="Төгсөгчийн бүртгэлээ эхлээд бөглөнө үү">
              <Link to="/registration" className="font-medium underline">
                Төгсөгчийн бүртгэл
              </Link>{' '}
              хэсгээр орж мэдээллээ оруулна уу.
            </Notice>
          </div>
        )}
        <div className="mb-6 grid gap-4 md:grid-cols-2">
          {[
            { k: 'choose' as const, icon: BookOpenCheck, t: 'Сэдвийн сангаас сонгох', d: 'Багш нарын боловсруулж, тэнхимийн нийтэлсэн сэдвүүд.' },
            { k: 'own' as const, icon: Lightbulb, t: 'Өөрийн сэдэв санал болгох', d: 'Байгууллагын бодит асуудал дээр тулгуурласан сэдэв.' },
          ].map((o) => (
            <button
              key={o.k}
              type="button"
              onClick={() => (o.k === 'choose' ? navigate('/topics') : setMode('own'))}
              className={cn(
                'group flex items-start gap-4 rounded-2xl border bg-white p-5 text-left shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift',
                mode === o.k && o.k === 'own' ? 'border-brand-300 ring-4 ring-brand-100' : 'border-line',
              )}
            >
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                <o.icon className="size-5" />
              </span>
              <span>
                <span className="block font-display text-[16px] font-semibold text-navy-900">{o.t}</span>
                <span className="mt-1 block text-[13px] text-slate-500">{o.d}</span>
              </span>
              <ArrowRight className="ml-auto size-4 self-center text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
            </button>
          ))}
        </div>
        {mode === 'own' && <ProposeOwnTopic onDone={() => void mine.reload()} />}
      </>
    )
  }

  const d = detail.data
  const p = mine.data
  return (
    <>
      <PageHeader eyebrow="Миний диплом" title="Дипломын ажлын явц" />
      {p.status === 'revision_requested' && (
        <div className="mb-6">
          <Notice tone="red" title="Тэнхим сэдэвт засвар хүслээ">
            <p>{p.decision_comment}</p>
            <Button size="sm" className="mt-3" onClick={() => setResubmit(true)}>
              Засварлаад дахин илгээх
            </Button>
          </Notice>
        </div>
      )}
      {p.status === 'submitted' && (
        <div className="mb-6">
          <Notice tone="amber" title="Сэдэв хянагдаж байна">
            Тэнхим таны сэдвийг баталсны дараа удирдагч оноогдож, үзлэгийн даалгаврууд нээгдэнэ.
          </Notice>
        </div>
      )}
      {p.pre_defense_result === 'failed' && (
        <div className="mb-6">
          <Notice tone="red" title="Урьдчилсан хамгаалалтад тэнцээгүй: төгсөлт хойшилсон">
            {p.pre_defense_note}
          </Notice>
        </div>
      )}
      {d && (
        <div className="space-y-6">
          <ProjectHero d={d} registered={Boolean(reg.data)} />
          {p.status === 'approved' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <PlanCard project={p} onChanged={() => void mine.reload()} />
              <MyScheduleCard />
            </div>
          )}
          <Card>
            <CardHeader
              eyebrow="Үнэлгээ"
              title="Үе шатны оноо"
              actions={
                <Link to="/assignments" className="text-[13px] font-medium text-brand-600 hover:underline">
                  Даалгаврууд →
                </Link>
              }
            />
            <MilestoneTable project={p} rows={d.milestones} />
          </Card>
        </div>
      )}
      {resubmit && <ResubmitDialog project={p} open onClose={() => setResubmit(false)} onDone={() => void mine.reload()} />}
    </>
  )
}

// ------------------------------------------------------------------ Тэнхим, багш: төслүүд
export function ProjectsPage() {
  const me = useProfile()
  const { data, loading, error, reload } = useAsync(() => api<{ projects: Project[] }>('/projects').then((r) => r.projects), [])
  const [tab, setTab] = useState<'all' | ProjectStatus>(MANAGER_ROLES.includes(me.role) ? 'submitted' : 'all')
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data ?? [])
      .filter((p) => tab === 'all' || p.status === tab)
      .filter((p) => !term || `${p.title} ${p.members.map((m) => `${m.full_name} ${m.student_code}`).join(' ')} ${p.advisor_name ?? ''}`.toLowerCase().includes(term))
  }, [data, tab, q])
  const count = (s: ProjectStatus) => (data ?? []).filter((p) => p.status === s).length
  return (
    <>
      <PageHeader eyebrow="Төслүүд" title="Дипломын төслүүд" description="Оюутны сэдвийн хүсэлтийг батлах, удирдагч болон шүүмжлэгч оноох, явцыг хянах." />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'submitted', label: 'Батлах', count: count('submitted') },
            { value: 'revision_requested', label: 'Засвар хүссэн', count: count('revision_requested') },
            { value: 'approved', label: 'Батлагдсан', count: count('approved') },
            { value: 'all', label: 'Бүгд', count: data?.length ?? 0 },
          ]}
        />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Сэдэв, оюутан, кодоор хайх" className="h-10 pl-9" aria-label="Хайх" />
        </div>
      </div>
      <Card>
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : list.length === 0 ? (
          <EmptyState icon={<FolderKanban className="size-5" />} title="Төсөл алга" description="Энэ ангилалд төсөл байхгүй байна." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Сэдэв</Th>
                <Th>Оюутан</Th>
                <Th>Удирдагч</Th>
                <Th>Төлөв</Th>
                <Th className="w-40">Нийт оноо</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className="group hover:bg-paper">
                  <Td className="max-w-[380px]">
                    <Link to={`/projects/${p.id}`} className="line-clamp-2 font-medium text-slate-900 group-hover:text-brand-700">
                      {p.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500">{p.thesis_type_name}</p>
                  </Td>
                  <Td>
                    {p.members.map((m) => (
                      <p key={m.id} className="text-[13px] text-slate-700">
                        {m.full_name} <span className="text-xs text-slate-400">{m.student_code}</span>
                      </p>
                    ))}
                  </Td>
                  <Td className="text-[13px] text-slate-700">{p.advisor_name ?? <span className="text-slate-400">—</span>}</Td>
                  <Td>
                    <Badge tone={PROJECT_STATUS[p.status].tone} dot>
                      {PROJECT_STATUS[p.status].label}
                    </Badge>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <ProgressBar value={p.total_points ?? 0} max={p.max_points || 100} className="flex-1" />
                      <span className="w-10 text-right font-display text-xs font-semibold text-navy-900 tabular">{formatScore(p.total_points ?? 0)}</span>
                    </div>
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

function DecisionPanel({ d, onDone }: { d: ProjectDetail; onDone: () => void }) {
  const { meta } = useMeta()
  const toast = useToast()
  const navigate = useNavigate()
  const p = d.project
  const [decision, setDecision] = useState<'approved' | 'revision_requested' | 'rejected'>('approved')
  const [comment, setComment] = useState('')
  const [advisor, setAdvisor] = useState<string>(p.proposed_by_role !== 'student' ? String(p.proposed_by) : '')
  const [saving, setSaving] = useState(false)
  async function submit() {
    setSaving(true)
    try {
      const res = await api<{ project: Project | null }>(`/projects/${p.id}/decision`, {
        method: 'POST',
        body: { decision, comment: comment || undefined, advisor_id: decision === 'approved' && advisor ? Number(advisor) : undefined },
      })
      toast.success(decision === 'approved' ? 'Сэдэв батлагдлаа.' : decision === 'rejected' ? 'Хүсэлтээс татгалзлаа.' : 'Засвар хүслээ.')
      if (!res.project) navigate('/projects')
      else onDone()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Card className="border-accent-100">
      <CardHeader eyebrow="Шийдвэр" title="Сэдвийн хүсэлтийг шийдвэрлэх" />
      <CardBody className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['approved', 'Батлах', CheckCircle2, 'text-emerald-700'],
              ['revision_requested', 'Засвар', ArrowLeft, 'text-accent-600'],
              ['rejected', 'Татгалзах', XCircle, 'text-red-700'],
            ] as const
          ).map(([k, label, Icon, color]) => (
            <button
              key={k}
              type="button"
              onClick={() => setDecision(k)}
              className={cn(
                'flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-[13px] font-medium transition',
                decision === k ? 'border-brand-500 bg-brand-50 ring-4 ring-brand-100' : 'border-line hover:bg-paper',
              )}
            >
              <Icon className={cn('size-5', color)} />
              {label}
            </button>
          ))}
        </div>
        {decision === 'approved' && (
          <Field label="Удирдагч багш" hint={p.proposed_by_role !== 'student' ? 'Сэдэв санал болгосон багш анхдагчаар сонгогдсон.' : undefined}>
            {(id) => (
              <Select id={id} value={advisor} onChange={(e) => setAdvisor(e.target.value)}>
                <option value="">— Дараа оноох —</option>
                {meta?.advisors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name}
                    {a.position ? ` · ${a.position}` : ''}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label="Тайлбар" required={decision !== 'approved'}>
          {(id) => <Textarea id={id} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={decision === 'approved' ? 'Заавал биш' : 'Оюутанд очих тайлбар'} />}
        </Field>
        <Button className="w-full" onClick={() => void submit()} loading={saving} disabled={decision !== 'approved' && !comment.trim()}>
          Шийдвэр илгээх
        </Button>
      </CardBody>
    </Card>
  )
}

function AssignPanel({ d, onDone }: { d: ProjectDetail; onDone: () => void }) {
  const { meta } = useMeta()
  const toast = useToast()
  const p = d.project
  const reviewers = useAsync(() => api<{ users: User[] }>('/users?active=true').then((r) => r.users.filter((u) => ['reviewer', 'advisor', 'head'].includes(u.role))), [])
  const [advisor, setAdvisor] = useState(p.advisor_id ? String(p.advisor_id) : '')
  const [reviewer, setReviewer] = useState(p.reviewer_id && !p.review_by_advisor ? String(p.reviewer_id) : '')
  const [mode, setMode] = useState<'advisor' | 'reviewer'>(p.review_by_advisor ? 'advisor' : 'reviewer')
  const [due, setDue] = useState(p.review_due?.slice(0, 10) ?? '')
  const [busy, setBusy] = useState<string | null>(null)
  async function saveAdvisor() {
    setBusy('a')
    try {
      await api(`/projects/${p.id}/advisor`, { method: 'PATCH', body: { advisor_id: advisor ? Number(advisor) : null } })
      toast.success('Удирдагч хадгалагдлаа.')
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  async function saveReviewer() {
    setBusy('r')
    try {
      await api(`/projects/${p.id}/reviewer`, {
        method: 'PUT',
        body: { mode, reviewer_id: mode === 'reviewer' ? Number(reviewer) : undefined, due_date: due || null },
      })
      toast.success(mode === 'advisor' ? 'Шүүмжийг удирдагч бичнэ.' : 'Шүүмжлэгч хуваарилагдлаа.')
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <Card>
      <CardHeader eyebrow="Хуваарилалт" title="Удирдагч, шүүмжлэгч" />
      <CardBody className="space-y-5">
        <div className="space-y-2">
          <Field label="Удирдагч багш">
            {(id) => (
              <Select id={id} value={advisor} onChange={(e) => setAdvisor(e.target.value)}>
                <option value="">— Оноогоогүй —</option>
                {meta?.advisors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Button variant="secondary" size="sm" onClick={() => void saveAdvisor()} loading={busy === 'a'} icon={<UserCheck className="size-4" />}>
            Удирдагч хадгалах
          </Button>
        </div>
        <div className="space-y-2 border-t border-line pt-5">
          <p className="text-[13px] font-medium text-slate-700">Шүүмжийг хэн бичих вэ?</p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['advisor', 'Удирдагч багш'],
                ['reviewer', 'Томилсон шүүмжлэгч'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                disabled={p.review_status === 'submitted'}
                onClick={() => setMode(k)}
                className={cn('rounded-xl border px-3 py-2 text-[13px] font-medium transition', mode === k ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line hover:bg-paper')}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 'reviewer' && (
          <Field label="Шүүмжлэгч" hint="Удирдагчаас өөр багш эсвэл шүүмжлэгч.">
            {(id) => (
              <Select id={id} value={reviewer} onChange={(e) => setReviewer(e.target.value)} disabled={p.review_status === 'submitted'}>
                <option value="">— Сонгох —</option>
                {reviewers.data?.filter((u) => u.id !== p.advisor_id).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name}
                    {u.organization ? ` · ${u.organization}` : ''}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          )}
          <Field label="Шүүмж ирүүлэх хугацаа" hint={`Хоосон бол жинхэнэ хамгаалалтаас ${meta?.year?.review_days_before ?? 3} хоногийн өмнө.`}>
            {(id) => <Input id={id} type="date" value={due} onChange={(e) => setDue(e.target.value)} disabled={p.review_status === 'submitted'} />}
          </Field>
          <Button variant="secondary" size="sm" onClick={() => void saveReviewer()} loading={busy === 'r'} disabled={(mode === 'reviewer' && !reviewer) || p.review_status === 'submitted'}>
            Хадгалах
          </Button>
          {p.review_status === 'submitted' && <p className="text-xs text-emerald-700">Шүүмж ирсэн.</p>}
        </div>
      </CardBody>
    </Card>
  )
}

export function ProjectDetailPage() {
  const { id } = useParams()
  const me = useProfile()
  const { data, loading, error, reload } = useAsync(() => api<ProjectDetail>(`/projects/${id}`), [id])
  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  const p = data.project
  const manager = MANAGER_ROLES.includes(me.role)
  return (
    <>
      <Link to={me.role === 'student' ? '/my-thesis' : '/projects'} className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-navy-900">
        <ArrowLeft className="size-4" /> {me.role === 'student' ? 'Миний диплом' : 'Төслүүд'}
      </Link>
      <div className="space-y-6">
        <ProjectHero d={data} registered />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-6">
            <Card>
              <CardHeader eyebrow="Үнэлгээ" title="Үе шатны оноо ба илгээмж" />
              <MilestoneTable project={p} rows={data.milestones} />
            </Card>
            {p.status === 'approved' && <PlanCard project={p} onChanged={() => void reload()} />}
            {p.status === 'approved' && me.role !== 'student' && <ReferenceCard project={p} onChanged={() => void reload()} />}
            <Card>
              <CardHeader eyebrow="Сэдэв" title="Сэдвийн агуулга" />
              <CardBody className="space-y-4">
                {(
                  [
                    ['Асуудал, үндэслэл', p.problem],
                    ['Зорилго', p.objective],
                    ['Хүлээгдэж буй үр дүн', p.expected_result],
                    ['Чиглэл', p.direction],
                  ] as const
                )
                  .filter(([, v]) => v)
                  .map(([l, v]) => (
                    <div key={l}>
                      <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">{l}</p>
                      <p className="mt-1 text-[14px] leading-relaxed whitespace-pre-line text-slate-700">{v}</p>
                    </div>
                  ))}
                <p className="text-xs text-slate-500">
                  {p.proposed_by_role === 'student' ? 'Оюутан өөрөө санал болгосон' : `${p.proposed_by_name} багшийн сэдэв`}
                </p>
              </CardBody>
            </Card>
          </div>
          <aside className="space-y-6">
            {manager && p.status === 'submitted' && <DecisionPanel d={data} onDone={() => void reload()} />}
            {manager && p.status === 'approved' && <AssignPanel d={data} onDone={() => void reload()} />}
            {manager && p.status === 'approved' && <ClosingCard project={p} onChanged={() => void reload()} />}
            <Card>
              <CardHeader eyebrow="Түүх" title="Шийдвэрийн түүх" />
              <CardBody>
                {data.decisions.length === 0 ? (
                  <p className="text-sm text-slate-500">Шийдвэр гараагүй.</p>
                ) : (
                  <ol className="space-y-3">
                    {data.decisions.map((x) => (
                      <li key={x.id} className="border-l-2 border-line pl-3">
                        <p className="text-[13px] font-medium text-slate-800">
                          {x.decision === 'approved' ? 'Батлагдсан' : x.decision === 'rejected' ? 'Татгалзсан' : 'Засвар хүссэн'}
                        </p>
                        {x.comment && <p className="mt-0.5 text-[13px] text-slate-600">{x.comment}</p>}
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {x.decided_by_name} · {timeAgo(x.created_at)}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </CardBody>
            </Card>
          </aside>
        </div>
      </div>
    </>
  )
}

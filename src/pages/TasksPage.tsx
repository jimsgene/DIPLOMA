// Нарийн бичгийн ажлын самбар (SRS бүлэг 4): 20 ажлын төлөв өгөгдлөөс, анхааруулга,
// шүүмжлэгч хуваарилах санал (A-6), хамгаалалтын бэлтгэлийн жагсаалт (FR-BEL-01, 02)
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowUpRight, Check, CheckCircle2, Circle, CircleDashed, Clock3, Cpu, ShieldCheck, UserCheck } from 'lucide-react'
import { useToast } from '@/components/toast'
import {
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
  Table,
  Td,
  Th,
} from '@/components/ui'
import { api } from '@/lib/http'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage } from '@/lib/utils'

type TaskStatus = 'done' | 'progress' | 'todo' | 'waiting' | 'auto'
interface BoardTask {
  no: number
  phase: 'prep' | 'inspection' | 'defense' | 'closing'
  title: string
  automation: 'full' | 'semi'
  status: TaskStatus
  done: number | null
  total: number | null
  detail: string
  link: string
}
interface BoardData {
  secretary_name: string | null
  tasks: BoardTask[]
  alerts: { tone: 'red' | 'amber'; text: string; link: string }[]
}
interface ReadinessRow {
  project_id: number
  title: string
  students: string
  advisor_name: string | null
  final_submitted: boolean
  review_submitted: boolean
  reference_done: boolean
  plagiarism_checked: boolean
  similarity_pct: number | null
  ready: boolean
}
interface Suggestion {
  project_id: number
  title: string
  reviewer_id: number
  reviewer_name: string
  load_after: number
}

const PHASES: { key: BoardTask['phase']; title: string; hint: string }[] = [
  { key: 'prep', title: 'Бэлтгэл', hint: 'Сэдэв, баг, хуваарь' },
  { key: 'inspection', title: 'Явцын үзлэг', hint: 'I–III үзлэг, урьдчилсан хамгаалалт' },
  { key: 'defense', title: 'Жинхэнэ хамгаалалт', hint: 'Шүүмж, тодорхойлолт, комисс' },
  { key: 'closing', title: 'Дүн ба тайлан', hint: 'Батлах, сургалтын алба, цагийн тооцоо' },
]

const STATUS: Record<TaskStatus, { label: string; tone: 'green' | 'blue' | 'amber' | 'slate' | 'ai'; icon: typeof Check }> = {
  done: { label: 'Дууссан', tone: 'green', icon: CheckCircle2 },
  progress: { label: 'Явагдаж буй', tone: 'blue', icon: CircleDashed },
  todo: { label: 'Хийгдээгүй', tone: 'amber', icon: Circle },
  waiting: { label: 'Хүлээгдэж буй', tone: 'slate', icon: Clock3 },
  auto: { label: 'Автомат', tone: 'ai', icon: Cpu },
}

export function TasksPage() {
  const board = useAsync(() => api<BoardData>('/secretary/board'), [])

  // #readiness, #reviewers хэсэг рүү гүйлгэнэ
  useEffect(() => {
    if (!board.data || !window.location.hash) return
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [board.data])

  if (board.loading && !board.data) return <LoadingState />
  if (board.error) return <ErrorState error={board.error} onRetry={board.reload} />
  const d = board.data!
  const counted = d.tasks.filter((t) => t.status !== 'auto')
  const finished = counted.filter((t) => t.status === 'done').length

  return (
    <>
      <PageHeader
        eyebrow="Нарийн бичгийн ажлын дараалал"
        title="Ажлын самбар"
        description={
          <>
            Тэнхимийн хүрээнд орсон 20 ажлын төлөвийг системийн өгөгдлөөс автоматаар тодорхойлно.
            {d.secretary_name && <> Энэ улирлын нарийн бичиг: <span className="font-medium text-navy-900">{d.secretary_name}</span>.</>}
          </>
        }
      />

      <div className="mb-6 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardBody className="pt-5">
            <p className="text-[13px] text-slate-500">Гараар хийх ажлын явц</p>
            <p className="mt-2 font-display text-[32px] leading-none font-semibold text-navy-900 tabular">
              {finished}
              <span className="text-lg text-slate-400">/{counted.length}</span>
            </p>
            <ProgressBar value={finished} max={counted.length} tone="green" className="mt-4" />
            <p className="mt-3 text-xs text-slate-500">{d.tasks.length - counted.length} ажлыг систем бүрэн автоматаар гүйцэтгэнэ.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Анхаарах зүйл" />
          <CardBody>
            {d.alerts.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-emerald-700">
                <ShieldCheck className="size-4" aria-hidden /> Одоогоор анхааруулах зүйл алга.
              </p>
            ) : (
              <ul className="space-y-2">
                {d.alerts.map((a, i) => (
                  <li key={i}>
                    <Link
                      to={a.link}
                      className={cn(
                        'flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors',
                        a.tone === 'red' ? 'bg-red-50 text-red-900 hover:bg-red-100' : 'bg-accent-50 text-[#7a4b06] hover:bg-accent-100',
                      )}
                    >
                      <AlertTriangle className="size-4 shrink-0" aria-hidden />
                      <span className="flex-1">{a.text}</span>
                      <ArrowUpRight className="size-4 opacity-60" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {PHASES.map((ph) => (
          <Card key={ph.key}>
            <CardHeader title={ph.title} description={ph.hint} />
            <ul className="divide-y divide-line/70 border-t border-line/70">
              {d.tasks
                .filter((t) => t.phase === ph.key)
                .map((t) => (
                  <TaskRow key={t.no} t={t} />
                ))}
            </ul>
          </Card>
        ))}
      </div>

      <ReviewerSuggestions onChange={board.reload} />
      <Readiness onChange={board.reload} />
    </>
  )
}

function TaskRow({ t }: { t: BoardTask }) {
  const s = STATUS[t.status]
  const Icon = s.icon
  const internal = t.link.startsWith('/tasks#')
  const body = (
    <>
      <span className="mt-0.5 w-6 shrink-0 text-right font-display text-[13px] font-semibold text-slate-400 tabular">{t.no}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-navy-900">{t.title}</p>
        <p className="mt-0.5 text-xs text-slate-500">{t.detail}</p>
        {t.total !== null && t.total > 0 && t.done !== null && (
          <ProgressBar value={t.done} max={t.total} tone={t.status === 'done' ? 'green' : t.status === 'auto' ? 'ai' : 'navy'} className="mt-2 max-w-[260px]" />
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <Badge tone={s.tone}>
          <Icon className="size-3" aria-hidden />
          {s.label}
        </Badge>
        <span className="text-[11px] text-slate-400">{t.automation === 'full' ? 'Бүрэн автомат' : 'Хагас автомат'}</span>
      </div>
    </>
  )
  const cls = 'flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-paper'
  return (
    <li>
      {internal ? (
        <a href={t.link.slice(6)} className={cls}>
          {body}
        </a>
      ) : (
        <Link to={t.link} className={cls}>
          {body}
        </Link>
      )}
    </li>
  )
}

function ReviewerSuggestions({ onChange }: { onChange: () => void }) {
  const toast = useToast()
  const s = useAsync(() => api<{ rows: Suggestion[] }>('/reviews/suggestions'), [])
  const [busy, setBusy] = useState(false)
  const rows = s.data?.rows ?? []

  async function assign() {
    setBusy(true)
    try {
      const r = await api<{ assigned: number }>('/reviews/assign', {
        method: 'POST',
        body: { items: rows.map((x) => ({ project_id: x.project_id, reviewer_id: x.reviewer_id })) },
      })
      toast.success(`${r.assigned} төсөлд шүүмжлэгч томиллоо. Шүүмжлэгч нарт мэдэгдэл очлоо.`)
      await s.reload()
      onChange()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="mt-6 scroll-mt-6">
      <div id="reviewers" />
      <CardHeader
        title="Шүүмжлэгч хуваарилах санал"
        description="Урьдчилсан хамгаалалтад тэнцсэн, шүүмжлэгчгүй төслүүд. Удирдагчийг хасаж, ачаалал хамгийн бага багшид хуваарилна (A-6). Нэг нэгээр нь өөрчлөх бол төслийн хуудаснаас."
        actions={
          rows.length > 0 && (
            <Button icon={<UserCheck className="size-4" />} loading={busy} onClick={assign}>
              Саналыг батлах ({rows.length})
            </Button>
          )
        }
      />
      {s.loading && !s.data ? (
        <LoadingState />
      ) : s.error ? (
        <CardBody>
          <ErrorState error={s.error} onRetry={s.reload} />
        </CardBody>
      ) : rows.length === 0 ? (
        <EmptyState title="Хуваарилах төсөл алга" description="Тэнцсэн бүх төсөлд шүүмжлэгч томилогдсон, эсвэл урьдчилсан хамгаалалт болоогүй байна." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Сэдэв</Th>
              <Th>Санал болгож буй шүүмжлэгч</Th>
              <Th className="text-right">Ачаалал (томилсны дараа)</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.project_id}>
                <Td>
                  <Link to={`/projects/${r.project_id}`} className="font-medium text-navy-900 hover:underline">
                    {r.title}
                  </Link>
                </Td>
                <Td>{r.reviewer_name}</Td>
                <Td className="text-right tabular">{r.load_after}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  )
}

function Readiness({ onChange }: { onChange: () => void }) {
  const r = useAsync(() => api<{ rows: ReadinessRow[] }>('/secretary/readiness'), [])
  const [edit, setEdit] = useState<ReadinessRow | null>(null)
  const rows = r.data?.rows ?? []
  const ready = rows.filter((x) => x.ready).length

  return (
    <Card className="mt-6 scroll-mt-6">
      <div id="readiness" />
      <CardHeader
        title="Хамгаалалтын бэлтгэл"
        description="Бүх нөхцөл биелсэн төсөл «Бэлэн» болно. Биелээгүй нөхцөлийг оюутан, удирдагч төслийн хуудаснаас харна."
        actions={rows.length > 0 && <Badge tone={ready === rows.length ? 'green' : 'amber'}>{ready}/{rows.length} бэлэн</Badge>}
      />
      {r.loading && !r.data ? (
        <LoadingState />
      ) : r.error ? (
        <CardBody>
          <ErrorState error={r.error} onRetry={r.reload} />
        </CardBody>
      ) : rows.length === 0 ? (
        <EmptyState title="Урьдчилсан хамгаалалтад тэнцсэн төсөл алга" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Сэдэв, оюутан</Th>
              <Th className="text-center">Эцсийн материал</Th>
              <Th className="text-center">Шүүмж</Th>
              <Th className="text-center">Тодорхойлолт</Th>
              <Th className="text-center">Turnitin</Th>
              <Th className="text-right">Төлөв</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.project_id}>
                <Td>
                  <Link to={`/projects/${x.project_id}`} className="font-medium text-navy-900 hover:underline">
                    {x.title}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {x.students}
                    {x.advisor_name && <> · удирдагч {x.advisor_name}</>}
                  </p>
                </Td>
                <Td className="text-center">
                  <Mark ok={x.final_submitted} />
                </Td>
                <Td className="text-center">
                  <Mark ok={x.review_submitted} />
                </Td>
                <Td className="text-center">
                  <Mark ok={x.reference_done} />
                </Td>
                <Td className="text-center">
                  <button
                    type="button"
                    onClick={() => setEdit(x)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm hover:bg-paper"
                    aria-label={`${x.title}: хуулбарлалтын шалгалт оруулах`}
                  >
                    {x.plagiarism_checked ? (
                      <span className={cn('font-medium tabular', (x.similarity_pct ?? 0) > 30 ? 'text-red-700' : 'text-emerald-700')}>{x.similarity_pct}%</span>
                    ) : (
                      <span className="text-brand-700 underline-offset-2 hover:underline">Оруулах</span>
                    )}
                  </button>
                </Td>
                <Td className="text-right">{x.ready ? <Badge tone="green">Бэлэн</Badge> : <Badge tone="amber">Дутуу</Badge>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <PlagiarismDialog
        row={edit}
        onClose={() => setEdit(null)}
        onSaved={async () => {
          setEdit(null)
          await r.reload()
          onChange()
        }}
      />
    </Card>
  )
}

function Mark({ ok }: { ok: boolean }) {
  return ok ? (
    <Check className="mx-auto size-4 text-emerald-600" aria-label="Тийм" />
  ) : (
    <span className="mx-auto block size-2 rounded-full bg-slate-300" aria-label="Үгүй" />
  )
}

function PlagiarismDialog({ row, onClose, onSaved }: { row: ReadinessRow | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setValue(row?.similarity_pct != null ? String(row.similarity_pct) : '')
    setError(null)
  }, [row])

  async function save(clear = false) {
    if (!row) return
    const n = Number(value.replace(',', '.'))
    if (!clear && (value.trim() === '' || !Number.isFinite(n) || n < 0 || n > 100)) {
      setError('0–100 хооронд тоо оруулна уу.')
      return
    }
    setBusy(true)
    try {
      await api(`/projects/${row.project_id}/plagiarism`, { method: 'POST', body: { similarity_pct: clear ? null : Math.round(n * 100) / 100 } })
      toast.success(clear ? 'Бүртгэлийг цуцаллаа.' : 'Хуулбарлалтын шалгалтыг бүртгэлээ.')
      onSaved()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={row !== null}
      onClose={onClose}
      title="Хуулбарлалтын шалгалт (Turnitin)"
      description={row?.title}
      footer={
        <>
          {row?.plagiarism_checked && (
            <Button variant="ghost" onClick={() => save(true)} disabled={busy} className="mr-auto">
              Цуцлах
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Болих
          </Button>
          <Button onClick={() => save()} loading={busy}>
            Хадгалах
          </Button>
        </>
      }
    >
      <Field label="Ижил төстэй байдал, %" required error={error ?? undefined}>
        {(id) => <Input id={id} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="жишээ: 12" autoFocus />}
      </Field>
      <Notice tone="blue">Turnitin-ий тайлангийн «Similarity» хувийг оруулна. Оюутанд мэдэгдэл очно.</Notice>
    </Dialog>
  )
}

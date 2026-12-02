// Дүнгийн нэгтгэл — тэнхимийн Excel-ийн оронд: төсөл × үе шатны оноо, үнэлэгч бүрийн дэлгэрэнгүй, өөрчлөлтийн түүх
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileSpreadsheet, History, Search, Sheet } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Badge, Button, Card, EmptyState, ErrorState, Input, LoadingState, PageHeader, Table, Tabs, Td, Th } from '@/components/ui'
import { useToast } from '@/components/toast'
import { api, fetchFileUrl } from '@/lib/http'
import { MANAGER_ROLES } from '@/lib/labels'
import { timeAgo } from '@/lib/meta'
import type { MilestoneCode } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, downloadCsv, errorMessage, formatDateTime, formatScore } from '@/lib/utils'
import { CriteriaSheetView, GradeApproval, StatsDashboard, WorkloadView } from './GradebookExtras'

interface GradebookData {
  year: { name: string }
  milestones: { id: number; code: MilestoneCode; name: string; sort_order: number; max_score: number }[]
  projects: {
    id: number
    title: string
    thesis_type_name: string
    advisor_name: string | null
    members: { full_name: string; student_code: string }[]
    total_points: number | null
    max_points: number | null
    missing_count: number | null
    scores: Record<string, { points: number | null; evaluator_count: number }> | null
  }[]
}

interface DetailRow {
  project_id: number
  title: string
  milestone_name: string
  sort_order: number
  evaluator_name: string
  total: number
  max_total: number
  feedback: string
  submitted_at: string
}

interface HistoryRow {
  id: number
  table_name: string
  action: string
  created_at: string
  actor_name: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
}

function heat(points: number | null | undefined, max: number) {
  if (points === null || points === undefined) return 'text-slate-300'
  const p = points / max
  if (p >= 0.85) return 'bg-emerald-50 text-emerald-800'
  if (p >= 0.65) return 'bg-brand-50 text-brand-700'
  if (p >= 0.5) return 'bg-accent-50 text-accent-600'
  return 'bg-red-50 text-red-700'
}

const TABLE_LABEL: Record<string, string> = {
  evaluations: 'Үнэлгээ',
  evaluation_scores: 'Шалгуурын оноо',
  reviews: 'Шүүмж',
  projects: 'Төсөл',
  submissions: 'Илгээмж',
}

function describe(h: HistoryRow): string {
  const n = h.new_data ?? {}
  const o = h.old_data ?? {}
  if (h.table_name === 'evaluation_scores') {
    return h.action === 'UPDATE' ? `Оноо ${formatScore(o.score as number)} → ${formatScore(n.score as number)}` : `Оноо ${formatScore((n.score ?? o.score) as number)}`
  }
  if (h.table_name === 'evaluations') return h.action === 'UPDATE' && o.status !== n.status ? `Төлөв: ${o.status} → ${n.status}` : 'Feedback, үнэлгээ хадгалсан'
  if (h.table_name === 'reviews') return n.score_percent !== undefined ? `Шүүмжийн хувь: ${formatScore(n.score_percent as number)}%` : 'Шүүмж шинэчилсэн'
  if (h.table_name === 'submissions') return `Файл: ${(n.file_name ?? o.file_name) as string}`
  if (h.table_name === 'projects') return `Төсөл: ${(n.status ?? o.status) as string}`
  return ''
}

export function GradebookPage() {
  const me = useProfile()
  const manager = MANAGER_ROLES.includes(me.role)
  const [tab, setTab] = useState<'summary' | 'criteria' | 'stats' | 'detail' | 'workload' | 'history'>('summary')
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  const [q, setQ] = useState('')
  const { data, loading, error, reload } = useAsync(() => api<GradebookData>('/gradebook'), [])
  const detail = useAsync(() => (tab === 'detail' ? api<{ rows: DetailRow[] }>('/gradebook/detail').then((r) => r.rows) : Promise.resolve(undefined)), [tab])
  const history = useAsync(() => (tab === 'history' ? api<{ rows: HistoryRow[] }>('/gradebook/history').then((r) => r.rows) : Promise.resolve(undefined)), [tab])

  const projects = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data?.projects ?? []).filter(
      (p) => !term || `${p.title} ${p.members.map((m) => `${m.full_name} ${m.student_code}`).join(' ')} ${p.advisor_name ?? ''}`.toLowerCase().includes(term),
    )
  }, [data, q])

  async function exportXlsx(kind: 'export' | 'registrar' = 'export') {
    setExporting(true)
    try {
      const { url } = await fetchFileUrl(`/gradebook/${kind}.xlsx`)
      const a = document.createElement('a')
      a.href = url
      a.download = kind === 'registrar' ? `Дипломын дүн ${data?.year.name ?? ''} (сургалтын алба).xlsx` : `Дүнгийн нэгтгэл ${data?.year.name ?? ''}.xlsx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setExporting(false)
    }
  }

  function exportCsv() {
    if (!data) return
    const header = ['Оюутны код', 'Овог нэр', 'Сэдэв', 'Төрөл', 'Удирдагч', ...data.milestones.map((m) => `${m.name} (${formatScore(m.max_score)})`), 'Нийт (100)']
    const rows = data.projects.flatMap((p) =>
      p.members.map((m) => [
        m.student_code,
        m.full_name,
        p.title,
        p.thesis_type_name,
        p.advisor_name,
        ...data.milestones.map((ms) => formatScore(p.scores?.[String(ms.id)]?.points)),
        formatScore(p.total_points ?? 0),
      ]),
    )
    downloadCsv(`dungiin-negtgel-${data.year.name}.csv`, [header, ...rows])
  }

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />

  return (
    <>
      <PageHeader
        eyebrow="Дүнгийн нэгтгэл"
        title={`${data.year.name} оны дүн`}
        description="Багш нарын системд оруулсан үнэлгээ автоматаар нэгтгэгдэнэ: үзлэг бүрт үнэлэгчдийн хувийн дундажийг дээд оноонд шилжүүлнэ, шүүмж = хувь × дээд оноо."
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} onClick={exportCsv}>
              CSV
            </Button>
            <Button variant="success" icon={<FileSpreadsheet className="size-4" />} onClick={() => void exportXlsx()} loading={exporting}>
              Excel (.xlsx) татах
            </Button>
          </>
        }
      />
      {manager && <GradeApproval onExport={() => void exportXlsx('registrar')} exporting={exporting} />}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'summary', label: 'Нэгтгэл', count: data.projects.length },
            { value: 'criteria', label: 'Шалгуураар' },
            { value: 'stats', label: 'Статистик' },
            { value: 'detail', label: 'Үнэлэгч тус бүр' },
            ...(manager ? [{ value: 'workload' as const, label: 'Багш нарын ачаалал' }, { value: 'history' as const, label: 'Өөрчлөлтийн түүх' }] : []),
          ]}
        />
        {tab === 'summary' && (
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Оюутан, сэдвээр хайх" className="h-10 pl-9" aria-label="Хайх" />
          </div>
        )}
      </div>

      {tab === 'summary' && (
        <Card className="overflow-hidden">
          {projects.length === 0 ? (
            <EmptyState icon={<Sheet className="size-5" />} title="Батлагдсан төсөл алга" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th className="sticky left-0 z-10 min-w-[280px]">Оюутан / сэдэв</Th>
                  {data.milestones.map((m) => (
                    <Th key={m.id} className="text-center whitespace-nowrap">
                      {m.name}
                      <span className="block text-[10px] font-normal tracking-normal text-slate-400 normal-case">{formatScore(m.max_score)} оноо</span>
                    </Th>
                  ))}
                  <Th className="text-right">Нийт</Th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id} className="group hover:bg-paper/60">
                    <Td className="sticky left-0 z-10 bg-white group-hover:bg-paper">
                      <p className="text-[13px] font-semibold text-slate-900">
                        {p.members.map((m) => m.full_name).join(', ')}
                        <span className="ml-1.5 text-xs font-normal text-slate-400">{p.members.map((m) => m.student_code).join(', ')}</span>
                      </p>
                      <Link to={`/projects/${p.id}`} className="line-clamp-1 text-xs text-slate-500 hover:text-brand-700">
                        {p.title}
                      </Link>
                    </Td>
                    {data.milestones.map((m) => {
                      const s = p.scores?.[String(m.id)]
                      return (
                        <Td key={m.id} className="text-center">
                          <span className={cn('inline-flex min-w-12 justify-center rounded-lg px-2 py-1 font-display text-[13px] font-semibold tabular', heat(s?.points, m.max_score))}>
                            {formatScore(s?.points)}
                          </span>
                          {s && s.evaluator_count > 0 && m.code !== 'review' && <span className="block text-[10px] text-slate-400">{s.evaluator_count} багш</span>}
                        </Td>
                      )
                    })}
                    <Td className="text-right">
                      <span className="font-display text-base font-semibold text-navy-900 tabular">{formatScore(p.total_points ?? 0)}</span>
                      {(p.missing_count ?? 0) > 0 && <span className="block text-[10px] text-slate-400">{p.missing_count} үе шат дутуу</span>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {tab === 'criteria' && <CriteriaSheetView />}
      {tab === 'workload' && <WorkloadView />}
      {tab === 'stats' && <StatsDashboard />}

      {tab === 'detail' && (
        <Card>
          {detail.loading && !detail.data ? (
            <LoadingState />
          ) : !detail.data?.length ? (
            <EmptyState title="Илгээсэн үнэлгээ алга" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Сэдэв</Th>
                  <Th>Үе шат</Th>
                  <Th>Үнэлэгч</Th>
                  <Th className="text-right">Оноо</Th>
                  <Th>Feedback</Th>
                </tr>
              </thead>
              <tbody>
                {detail.data.map((r, i) => (
                  <tr key={i} className="hover:bg-paper/60">
                    <Td className="max-w-[260px]">
                      <span className="line-clamp-1 text-[13px] text-slate-800">{r.title}</span>
                    </Td>
                    <Td>
                      <Badge>{r.milestone_name}</Badge>
                    </Td>
                    <Td className="text-[13px]">{r.evaluator_name}</Td>
                    <Td className="text-right font-display text-[13px] font-semibold tabular">
                      {formatScore(r.total)}
                      <span className="text-xs text-slate-400">/{formatScore(r.max_total)}</span>
                    </Td>
                    <Td className="max-w-[320px]">
                      <span className="line-clamp-2 text-xs text-slate-600">{r.feedback || '—'}</span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {tab === 'history' && (
        <Card>
          {history.loading && !history.data ? (
            <LoadingState />
          ) : !history.data?.length ? (
            <EmptyState icon={<History className="size-5" />} title="Түүх хоосон" />
          ) : (
            <ol className="divide-y divide-line">
              {history.data.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                  <span className="w-36 text-xs text-slate-500 tabular" title={formatDateTime(h.created_at)}>
                    {timeAgo(h.created_at)}
                  </span>
                  <Badge tone={h.action === 'DELETE' ? 'red' : h.action === 'INSERT' ? 'green' : 'blue'}>
                    {h.action === 'INSERT' ? 'Нэмсэн' : h.action === 'UPDATE' ? 'Өөрчилсөн' : 'Устгасан'}
                  </Badge>
                  <span className="text-[13px] font-medium text-slate-800">{TABLE_LABEL[h.table_name] ?? h.table_name}</span>
                  <span className="text-[13px] text-slate-600">{describe(h)}</span>
                  <span className="ml-auto text-xs text-slate-500">{h.actor_name ?? 'Систем'}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}
    </>
  )
}

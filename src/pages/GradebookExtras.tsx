// Дүнгийн нэгтгэлийн нэмэлт хэсгүүд: шалгуур тус бүрийн хүснэгт (Excel-ийн хуудас шиг) ба статистикийн самбар
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BadgeCheck, BarChart3, ClipboardCheck, RotateCcw, Sparkles } from 'lucide-react'
import { ColumnChart, HBarChart, Legend, ScatterChart, SERIES, StackedBar } from '@/components/charts'
import { Badge, Button, Card, CardBody, CardHeader, Dialog, EmptyState, ErrorState, Field, LoadingState, Select, Table, Td, Textarea, Th } from '@/components/ui'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import { errorMessage } from '@/lib/utils'
import { api, fetchFileUrl } from '@/lib/http'
import { timeAgo, useMeta } from '@/lib/meta'
import { useAsync } from '@/lib/useAsync'
import { cn, formatScore } from '@/lib/utils'

interface CriteriaData {
  milestone: { id: number; name: string; max_score: number } | null
  criteria: { id: number; name: string; max_score: number; thesis_type: string }[]
  rows: {
    project_id: number
    title: string
    members: string
    student_codes: string
    evaluator_name: string
    status: string
    scores: Record<string, number>
    total: number | null
    feedback: string
    ai_percent: number | null
  }[]
}

function cellTone(v: number | undefined, max: number) {
  if (v === undefined || v === null) return 'text-slate-300'
  const p = v / max
  if (p >= 0.85) return 'bg-emerald-50 text-emerald-800'
  if (p >= 0.6) return 'text-slate-800'
  return 'bg-red-50 text-red-700'
}

export function CriteriaSheetView() {
  const { meta } = useMeta()
  const options = (meta?.milestones ?? []).filter((m) => m.code !== 'review')
  const [mid, setMid] = useState<number | null>(null)
  const current = mid ?? options[0]?.id ?? null
  const { data, loading, error, reload } = useAsync(
    () => (current ? api<CriteriaData>(`/gradebook/criteria?milestone_id=${current}`) : Promise.resolve(undefined)),
    [current],
  )
  // Зөвхөн үнэлгээнд гарсан төрлийн шалгуурыг багана болгоно
  const cols = useMemo(() => {
    if (!data) return []
    const used = new Set(data.rows.flatMap((r) => Object.keys(r.scores)))
    return data.criteria.filter((c) => used.has(String(c.id)) || data.rows.length === 0)
  }, [data])
  const critMax = cols.reduce((s, c) => s + Number(c.max_score), 0)

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-[13px] font-semibold text-slate-900">Шалгуур тус бүрийн оноо</p>
          <p className="text-xs text-slate-500">Багш бүрийн оруулсан оноо мөр тус бүрт — тэнхимийн Excel хуудастай ижил бүтэц.</p>
        </div>
        <Select value={current ?? ''} onChange={(e) => setMid(Number(e.target.value))} className="h-10 w-56" aria-label="Үзлэг сонгох">
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
      </div>
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data?.rows.length ? (
        <EmptyState title="Энэ үзлэгт илгээсэн үнэлгээ алга" />
      ) : (
        <Table className="max-h-[70vh]">
          <thead className="sticky top-0 z-10">
            <tr>
              <Th className="min-w-[220px]">Оюутан / сэдэв</Th>
              <Th>Үнэлэгч</Th>
              {cols.map((c, i) => (
                <Th key={c.id} className="min-w-[96px] text-center normal-case tracking-normal" title={c.name}>
                  <span className="block text-[10px] text-slate-400">Ш{i + 1} · {formatScore(c.max_score)}</span>
                  <span className="line-clamp-2 text-[11px] leading-tight font-semibold text-slate-600">{c.name}</span>
                </Th>
              ))}
              <Th className="text-right">Нийт</Th>
              <Th className="text-center">AI</Th>
              <Th className="min-w-[220px]">Feedback</Th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r, i) => {
              const first = i === 0 || data.rows[i - 1].project_id !== r.project_id
              return (
                <tr key={`${r.project_id}-${r.evaluator_name}`} className={cn('hover:bg-paper/60', first && i > 0 && '[&>td]:border-t-2 [&>td]:border-t-line')}>
                  <Td>
                    {first && (
                      <>
                        <p className="text-[13px] font-semibold text-slate-900">{r.members}</p>
                        <p className="text-[11px] text-slate-400">{r.student_codes}</p>
                        <Link to={`/work/${r.project_id}/${data.milestone!.id}`} className="line-clamp-1 text-xs text-slate-500 hover:text-brand-700">
                          {r.title}
                        </Link>
                      </>
                    )}
                  </Td>
                  <Td className="text-[13px] whitespace-nowrap">
                    {r.evaluator_name}
                    {r.status !== 'submitted' && <Badge tone="amber" className="ml-1.5">Ноорог</Badge>}
                  </Td>
                  {cols.map((c) => {
                    const v = r.scores[String(c.id)]
                    return (
                      <Td key={c.id} className="text-center">
                        <span className={cn('inline-flex min-w-10 justify-center rounded-md px-1.5 py-0.5 font-display text-[13px] font-semibold tabular', cellTone(v, c.max_score))}>
                          {formatScore(v)}
                        </span>
                      </Td>
                    )
                  })}
                  <Td className="text-right font-display font-semibold text-navy-900 tabular">
                    {formatScore(r.total)}
                    <span className="text-xs text-slate-400">/{formatScore(critMax)}</span>
                  </Td>
                  <Td className="text-center text-xs font-semibold text-ai-600 tabular">{r.ai_percent !== null ? `${Math.round(r.ai_percent)}%` : '—'}</Td>
                  <Td>
                    <span className="line-clamp-2 text-xs text-slate-600" title={r.feedback}>
                      {r.feedback || '—'}
                    </span>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </Card>
  )
}

// ------------------------------------------------------------------ Статистик
interface StatsData {
  milestones: {
    id: number
    name: string
    code: string
    max_score: number
    project_count: number
    submitted_count: number
    late_count: number
    graded_count: number
    avg_points: number | null
    min_points: number | null
    max_points: number | null
    avg_ai_percent: number | null
  }[]
  progress: { project_id: number; title: string; members: string; advisor_name: string | null; earned: number | null; graded_max: number | null }[]
  evaluators: { evaluator_name: string; evaluation_count: number; avg_percent: number | null }[]
  ai_vs_teacher: { project_id: number; title: string; milestone_name: string; ai_percent: number; teacher_percent: number }[]
  grades?: { letters: { letter: string; n: number }[]; graded: number; success_pct: number | null; quality_pct: number | null }
}

const GRADES = [
  { label: 'A', min: 90 },
  { label: 'B', min: 80 },
  { label: 'C', min: 70 },
  { label: 'D', min: 60 },
  { label: 'F', min: 0 },
]

export function StatsDashboard() {
  const { meta } = useMeta()
  const { data, loading, error, reload } = useAsync(() => api<StatsData>('/gradebook/stats'), [])
  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />

  const graded = data.progress.filter((p) => p.graded_max)
  const pcts = graded.map((p) => ((p.earned ?? 0) / (p.graded_max ?? 1)) * 100)
  const avgPct = pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null
  const dist = GRADES.map((g, i) => {
    const upper = i === 0 ? 101 : GRADES[i - 1].min
    const n = pcts.filter((p) => p >= g.min && p < upper).length
    return { label: g.label, value: n, hint: `${g.label} (${g.min}${i === 0 ? '–100' : `–${upper - 1}`}%): ${n} төсөл` }
  })
  const ms = data.milestones.filter((m) => m.code !== 'review')
  const totalSubmitted = ms.reduce((s, m) => s + m.submitted_count, 0)
  const totalExpected = ms.filter((m) => m.submitted_count || m.graded_count).reduce((s, m) => s + m.project_count, 0)
  const aiAvg = data.ai_vs_teacher.length ? data.ai_vs_teacher.reduce((s, r) => s + r.ai_percent, 0) / data.ai_vs_teacher.length : null
  const gap = data.ai_vs_teacher.length ? data.ai_vs_teacher.reduce((s, r) => s + (r.teacher_percent - r.ai_percent), 0) / data.ai_vs_teacher.length : null

  const finalGraded = data.grades?.graded ?? 0
  const scale = meta?.year?.letter_scale ?? []
  const letterRows = scale.map((st, i) => {
    const n = data.grades?.letters.find((l) => l.letter === st.letter)?.n ?? 0
    const upper = i === 0 ? 100 : scale[i - 1].min - 1
    return { label: st.letter, value: n, hint: `${st.letter} (${st.min}–${upper}): ${n} оюутан` }
  })

  if (!data.progress.length && !totalSubmitted) {
    return (
      <Card>
        <EmptyState icon={<BarChart3 className="size-5" />} title="Статистик гаргах өгөгдөл алга" description="Багш нар үнэлгээ оруулж эхлэхэд график энд автоматаар гарна." />
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className={cn('grid gap-4 sm:grid-cols-2', finalGraded ? 'lg:grid-cols-3' : 'lg:grid-cols-4')}>
        {[
          { l: 'Дундаж гүйцэтгэл', v: avgPct === null ? '—' : `${avgPct.toFixed(1)}%`, h: `${graded.length} төсөл, дүгнэгдсэн үе шатаар` },
          ...(finalGraded
            ? [
                { l: 'Амжилт', v: `${formatScore(data.grades!.success_pct)}%`, h: `A–D үнэлгээтэй, ${finalGraded} оюутны эцсийн дүнгээр` },
                { l: 'Чанар', v: `${formatScore(data.grades!.quality_pct)}%`, h: 'A, B үнэлгээтэй оюутны хувь' },
              ]
            : []),
          { l: 'Илгээсэн материал', v: totalSubmitted, h: totalExpected ? `нээгдсэн үзлэгүүдээр ${totalSubmitted}/${totalExpected}` : 'үзлэг бүрийн сүүлийн хувилбар' },
          { l: 'AI нийцлийн дундаж', v: aiAvg === null ? '—' : `${aiAvg.toFixed(1)}%`, h: 'үнэлгээтэй илгээмжээр' },
          { l: 'Багш − AI зөрүү', v: gap === null ? '—' : `${gap > 0 ? '+' : ''}${gap.toFixed(1)}`, h: 'хувийн нэгжээр; эерэг бол багш өндөр үнэлсэн' },
        ].map((s) => (
          <div key={s.l} className="rounded-2xl border border-line bg-white px-5 py-4 shadow-card">
            <p className="text-[13px] text-slate-500">{s.l}</p>
            <p className="mt-2 font-display text-[28px] leading-none font-semibold text-navy-900 tabular">{s.v}</p>
            <p className="mt-2 text-xs text-slate-500">{s.h}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader eyebrow="Үе шат" title="Дундаж оноо (дээд онооны хувиар)" description="Бар дээр хулганаа аваачвал хамгийн бага, их оноо харагдана." />
          <CardBody>
            <HBarChart
              max={100}
              rows={data.milestones.map((m) => ({ label: m.name, value: m.avg_points === null ? null : (m.avg_points / m.max_score) * 100, hint: `${m.min_points}–${m.max_points}` }))}
              format={(v) => `${Math.round(v)}%`}
              tooltip={(r) => {
                const m = data.milestones.find((x) => x.name === r.label)!
                return (
                  <>
                    <span className="block font-medium">{m.name}</span>
                    Дундаж {formatScore(m.avg_points)}/{formatScore(m.max_score)} · {m.graded_count} төсөл
                    {m.min_points !== null && <span className="block text-slate-300">Хүрээ: {formatScore(m.min_points)}–{formatScore(m.max_points)}</span>}
                  </>
                )
              }}
            />
          </CardBody>
        </Card>
        <Card>
          {finalGraded > 0 ? (
            <>
              <CardHeader eyebrow="Тархалт" title="Үсгэн дүн" description={`Бүх үе шат бүрэн дүгнэгдсэн ${finalGraded} оюутны эцсийн дүн, тэнхимийн ${scale.length} шатлалаар.`} />
              <CardBody>
                <ColumnChart rows={letterRows} />
              </CardBody>
            </>
          ) : (
            <>
              <CardHeader eyebrow="Тархалт" title="Гүйцэтгэлийн үнэлгээ" description="Эцсийн дүн гараагүй тул одоогоор дүгнэгдсэн үе шатуудын онооны хувиар (A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60)." />
              <CardBody>
                <ColumnChart rows={dist} />
              </CardBody>
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader eyebrow="Илгээлт" title="Үзлэг бүрийн материал" />
          <CardBody className="space-y-4">
            <Legend
              items={[
                { label: 'Хугацаандаа', color: SERIES.brand },
                { label: 'Хоцорсон', color: SERIES.accent },
                { label: 'Илгээгээгүй', color: SERIES.muted },
              ]}
            />
            {ms.map((m) => (
              <div key={m.id}>
                <div className="mb-1.5 flex justify-between text-[13px]">
                  <span className="text-slate-700">{m.name}</span>
                  <span className="text-slate-500 tabular">
                    {m.submitted_count - m.late_count} хугацаандаа · {m.late_count} хоцорсон · {m.project_count - m.submitted_count} үгүй
                  </span>
                </div>
                <StackedBar
                  total={m.project_count}
                  parts={[
                    { label: 'Хугацаандаа', value: m.submitted_count - m.late_count, color: SERIES.brand },
                    { label: 'Хоцорсон', value: m.late_count, color: SERIES.accent },
                    { label: 'Илгээгээгүй', value: m.project_count - m.submitted_count, color: SERIES.muted },
                  ]}
                />
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            eyebrow={
              <span className="inline-flex items-center gap-1 text-ai-600">
                <Sparkles className="size-3" /> AI ба багш
              </span>
            }
            title="AI нийцэл ба багшийн оноо"
            description="Цэг бүр нэг төслийн нэг үзлэг. Диагональ шугамаас дээш бол багш AI-аас өндөр үнэлсэн."
          />
          <CardBody className="flex justify-center">
            {data.ai_vs_teacher.length ? (
              <div className="w-full max-w-[320px]">
                <ScatterChart points={data.ai_vs_teacher.map((r) => ({ x: r.ai_percent, y: r.teacher_percent, label: r.title, sub: r.milestone_name }))} size={300} />
                <p className="mt-1 flex justify-between text-[11px] text-slate-400">
                  <span>↑ багшийн оноо %</span>
                  <span>AI нийцэл % →</span>
                </p>
              </div>
            ) : (
              <p className="py-10 text-sm text-slate-500">AI шалгалттай, үнэлэгдсэн илгээмж хараахан алга.</p>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader eyebrow="Үнэлэгч" title="Багш бүрийн өгсөн дундаж хувь" description="Үнэлгээний жигд байдлыг харьцуулна." />
          <CardBody>
            <HBarChart
              max={100}
              rows={data.evaluators.map((e) => ({ label: e.evaluator_name, value: e.avg_percent }))}
              format={(v) => `${v.toFixed(1)}%`}
              tooltip={(r) => {
                const e = data.evaluators.find((x) => x.evaluator_name === r.label)!
                return `${e.evaluator_name}: ${e.evaluation_count} үнэлгээ`
              }}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader eyebrow="Хүснэгт" title="Төсөл бүрийн явц" />
          <Table>
            <thead>
              <tr>
                <Th>Оюутан</Th>
                <Th>Удирдагч</Th>
                <Th className="text-right">Оноо</Th>
                <Th className="text-right">Хувь</Th>
              </tr>
            </thead>
            <tbody>
              {[...graded]
                .sort((a, b) => (b.earned ?? 0) / (b.graded_max ?? 1) - (a.earned ?? 0) / (a.graded_max ?? 1))
                .map((p) => {
                  const pct = ((p.earned ?? 0) / (p.graded_max ?? 1)) * 100
                  return (
                    <tr key={p.project_id} className="hover:bg-paper/60">
                      <Td>
                        <p className="text-[13px] font-medium text-slate-900">{p.members}</p>
                        <p className="line-clamp-1 text-xs text-slate-500">{p.title}</p>
                      </Td>
                      <Td className="text-[13px]">{p.advisor_name ?? '—'}</Td>
                      <Td className="text-right tabular">
                        {formatScore(p.earned)}/{formatScore(p.graded_max)}
                      </Td>
                      <Td className="text-right font-display font-semibold text-navy-900 tabular">{pct.toFixed(1)}%</Td>
                    </tr>
                  )
                })}
            </tbody>
          </Table>
        </Card>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Дүн тулгах, батлах (нарийн бичгийн ажил 18–19, BPMN алхам 12)
export function GradeApproval({ onExport, exporting, onChange }: { onExport: () => void; exporting: boolean; onChange?: () => void }) {
  const me = useProfile()
  const toast = useToast()
  const { meta, reload } = useMeta()
  const [busy, setBusy] = useState<string | null>(null)
  const [reopen, setReopen] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const y = meta?.year
  if (!y) return null
  const isHead = me.role === 'head' || me.base_role === 'head'
  const approved = y.grades_status === 'approved'
  async function act(path: 'check' | 'approve' | 'reopen', msg: string, body?: unknown) {
    setBusy(path)
    try {
      await api(`/gradebook/${path}`, { method: 'POST', body })
      toast.success(msg)
      await reload()
      onChange?.()
      return true
    } catch (e) {
      toast.error(errorMessage(e))
      return false
    } finally {
      setBusy(null)
    }
  }
  async function downloadCsv() {
    setBusy('csv')
    try {
      const { url } = await fetchFileUrl('/gradebook/registrar.csv')
      const a = document.createElement('a')
      a.href = url
      a.download = `Дипломын дүн ${y?.name ?? ''} (сургалтын алба).csv`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const steps = [
    { key: 'open', label: 'Үнэлгээ орж байна' },
    { key: 'checked', label: 'Нарийн бичиг тулгасан' },
    { key: 'approved', label: 'Эрхлэгч баталсан' },
  ]
  const idx = steps.findIndex((s) => s.key === y.grades_status)
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 p-5">
        <ol className="flex flex-1 flex-wrap items-center gap-2 text-[13px]" aria-label="Дүнгийн төлөв">
          {steps.map((s, i) => (
            <li key={s.key} className="flex items-center gap-2">
              <span className={cn('flex size-6 items-center justify-center rounded-full text-[11px] font-semibold', i <= idx ? 'bg-brand-600 text-white' : 'bg-paper text-slate-400 ring-1 ring-line')}>{i + 1}</span>
              <span className={cn(i <= idx ? 'font-medium text-slate-900' : 'text-slate-400')}>{s.label}</span>
              {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-line" aria-hidden />}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-2">
          {y.grades_status === 'open' && me.role === 'secretary' && (
            <Button size="sm" onClick={() => void act('check', 'Дүнг тулгаж шалгасан гэж тэмдэглэлээ. Эрхлэгчид мэдэгдлээ.')} loading={busy === 'check'} icon={<ClipboardCheck className="size-4" />}>
              Тулгаж шалгасан
            </Button>
          )}
          {y.grades_status === 'checked' && isHead && (
            <Button size="sm" variant="success" onClick={() => void act('approve', 'Дүн батлагдаж, оюутнуудад мэдэгдлээ.')} loading={busy === 'approve'} icon={<BadgeCheck className="size-4" />}>
              Дүнг батлах
            </Button>
          )}
          {y.grades_status !== 'open' && isHead && (
            <Button size="sm" variant="ghost" onClick={() => setReopen(true)} loading={busy === 'reopen'} icon={<RotateCcw className="size-4" />}>
              Засварт нээх
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={onExport}
            loading={exporting}
            disabled={!approved}
            title={approved ? 'Өдөр системд импортлох XLSX' : 'Дүнг эрхлэгч батласны дараа гаргана'}
          >
            Сургалтын албанд (.xlsx)
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void downloadCsv()} loading={busy === 'csv'} disabled={!approved} title={approved ? 'Өдөр системд импортлох CSV' : 'Дүнг эрхлэгч батласны дараа гаргана'}>
            CSV
          </Button>
        </div>
        {!approved && <p className="w-full text-xs text-slate-500">Сургалтын албаны файлыг дүн батлагдсаны дараа гаргана. Батлагдсан дүнд хамаарах үнэлгээ, шүүмж, тохируулга түгжигдэнэ.</p>}
        {(y.grades_checked_at || y.grades_approved_at) && (
          <p className="w-full text-xs text-slate-500">
            {y.grades_checked_at && `Тулгасан: ${y.grades_checked_by_name ?? ''}, ${timeAgo(y.grades_checked_at)}. `}
            {y.grades_approved_at && `Баталсан: ${y.grades_approved_by_name ?? ''}, ${timeAgo(y.grades_approved_at)}.`}
          </p>
        )}
      </div>
      <Dialog
        open={reopen}
        onClose={() => setReopen(false)}
        title="Дүнг засварт нээх"
        description="Батлагдсан дүнгийн түгжээ тайлагдана. Шалтгаан аудитад бүртгэгдэж, нарийн бичигт мэдэгдэл очно."
        footer={
          <>
            <Button variant="secondary" onClick={() => setReopen(false)} disabled={busy === 'reopen'}>
              Болих
            </Button>
            <Button
              variant="danger"
              loading={busy === 'reopen'}
              onClick={async () => {
                if (reason.trim().length < 5) {
                  setReasonError('Шалтгааныг бичнэ үү (5-аас дээш тэмдэгт).')
                  return
                }
                if (await act('reopen', 'Дүнг засварт нээлээ.', { reason: reason.trim() })) {
                  setReopen(false)
                  setReason('')
                  setReasonError(null)
                }
              }}
            >
              Засварт нээх
            </Button>
          </>
        }
      >
        <Field label="Шалтгаан" required error={reasonError ?? undefined}>
          {(id) => <Textarea id={id} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Жишээ: III үзлэгийн оноо буруу орсон…" />}
        </Field>
      </Dialog>
    </Card>
  )
}

// ------------------------------------------------------------------ Багш нарын ачаалал (нарийн бичгийн ажил 20: цагийн тооцоо)
const CREDIT_LABEL: Record<string, string> = {
  topic_discussion: 'Сэдэв хэлэлцүүлэг',
  inspection: 'Явцын үзлэг',
  pre_defense: 'Урьдчилсан хамгаалалт',
  final_committee: 'Жинхэнэ хамгаалалт',
  review: 'Шүүмж',
  chair: 'Комиссын дарга',
  secretary: 'Нарийн бичиг',
  advisor: 'Удирдсан оюутан',
}

interface Workload {
  milestones: { id: number; name: string }[]
  rates: Record<string, number>
  teachers: {
    teacher_id: number
    full_name: string
    position: string | null
    advised: number
    reviews: number
    stages: Record<string, { evaluations: number; committee: boolean }>
    total: number
    credits: Record<string, { count: number; credit: number }>
    credit_total: number
  }[]
}

export function WorkloadView() {
  const { data, loading, error, reload } = useAsync(() => api<Workload>('/gradebook/workload'), [])
  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  const keys = Object.keys(CREDIT_LABEL)
  const teachers = [...data.teachers].sort((a, b) => b.credit_total - a.credit_total || a.full_name.localeCompare(b.full_name, 'mn'))
  return (
    <>
    <Card className="mb-6 overflow-hidden">
      <div className="p-4">
        <p className="text-[13px] font-semibold text-slate-900">Цагийн тооцоо (кредит)</p>
        <p className="text-xs text-slate-500">
          Оролцооны бүртгэлээс автоматаар: тоо × хувь. Хувийг «Үзлэгийн тохиргоо» → «Дүнгийн тохиргоо»-д өөрчилнө. Нүдэнд: кредит (тоо).
        </p>
      </div>
      <Table>
        <thead>
          <tr>
            <Th>Багш</Th>
            {keys.map((k) => (
              <Th key={k} className="text-center whitespace-nowrap">
                {CREDIT_LABEL[k]}
                <span className="block text-[10px] font-normal tracking-normal text-slate-400 normal-case">× {formatScore(data.rates?.[k] ?? 0)}</span>
              </Th>
            ))}
            <Th className="text-right">Нийт кредит</Th>
          </tr>
        </thead>
        <tbody>
          {teachers.map((t) => (
            <tr key={t.teacher_id} className="hover:bg-paper/60">
              <Td>
                <p className="text-[13px] font-medium text-slate-900">{t.full_name}</p>
                <p className="text-[11px] text-slate-400">{t.position}</p>
              </Td>
              {keys.map((k) => {
                const c = t.credits?.[k]
                return (
                  <Td key={k} className="text-center tabular">
                    {c && c.count > 0 ? (
                      <>
                        <span className="text-[13px] font-medium text-slate-800">{formatScore(c.credit)}</span>
                        <span className="ml-1 text-[11px] text-slate-400">({c.count})</span>
                      </>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </Td>
                )
              })}
              <Td className="text-right font-display font-semibold text-navy-900 tabular">{formatScore(t.credit_total)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
    <Card className="overflow-hidden">
      <div className="p-4">
        <p className="text-[13px] font-semibold text-slate-900">Багш бүрийн оролцоо</p>
        <p className="text-xs text-slate-500">Илгээсэн үнэлгээний тоо, комисст орсон үе шат (●), удирдсан төсөл, бичсэн шүүмж. Excel-ийн «Багш нарын ачаалал» хуудсанд мөн орно.</p>
      </div>
      <Table>
        <thead>
          <tr>
            <Th>Багш</Th>
            <Th className="text-center">Удирдсан</Th>
            <Th className="text-center">Шүүмж</Th>
            {data.milestones.map((m) => (
              <Th key={m.id} className="text-center whitespace-nowrap">
                {m.name}
              </Th>
            ))}
            <Th className="text-right">Нийт үнэлгээ</Th>
          </tr>
        </thead>
        <tbody>
          {data.teachers.map((t) => (
            <tr key={t.teacher_id} className="hover:bg-paper/60">
              <Td>
                <p className="text-[13px] font-medium text-slate-900">{t.full_name}</p>
                <p className="text-[11px] text-slate-400">{t.position}</p>
              </Td>
              <Td className="text-center tabular">{t.advised}</Td>
              <Td className="text-center tabular">{t.reviews}</Td>
              {data.milestones.map((m) => {
                const s = t.stages[String(m.id)]
                return (
                  <Td key={m.id} className="text-center tabular">
                    {s?.evaluations || ''}
                    {s?.committee && <span className="ml-1 text-brand-600" title="Комисст орсон">●</span>}
                  </Td>
                )
              })}
              <Td className="text-right font-display font-semibold tabular">{t.total}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
    </>
  )
}

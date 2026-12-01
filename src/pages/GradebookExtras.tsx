// Дүнгийн нэгтгэлийн нэмэлт хэсгүүд: шалгуур тус бүрийн хүснэгт (Excel-ийн хуудас шиг) ба статистикийн самбар
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, Sparkles } from 'lucide-react'
import { ColumnChart, HBarChart, Legend, ScatterChart, SERIES, StackedBar } from '@/components/charts'
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingState, Select, Table, Td, Th } from '@/components/ui'
import { api } from '@/lib/http'
import { useMeta } from '@/lib/meta'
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
}

const GRADES = [
  { label: 'A', min: 90 },
  { label: 'B', min: 80 },
  { label: 'C', min: 70 },
  { label: 'D', min: 60 },
  { label: 'F', min: 0 },
]

export function StatsDashboard() {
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

  if (!data.progress.length && !totalSubmitted) {
    return (
      <Card>
        <EmptyState icon={<BarChart3 className="size-5" />} title="Статистик гаргах өгөгдөл алга" description="Багш нар үнэлгээ оруулж эхлэхэд график энд автоматаар гарна." />
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { l: 'Дундаж гүйцэтгэл', v: avgPct === null ? '—' : `${avgPct.toFixed(1)}%`, h: `${graded.length} төсөл, дүгнэгдсэн үе шатаар` },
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
          <CardHeader eyebrow="Тархалт" title="Гүйцэтгэлийн үнэлгээ" description="Одоогоор дүгнэгдсэн үе шатуудын онооны хувиар (A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60)." />
          <CardBody>
            <ColumnChart rows={dist} />
          </CardBody>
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

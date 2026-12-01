import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, Download, Search } from 'lucide-react'
import { Badge, Button, Card, EmptyState, ErrorState, Input, LoadingState, PageHeader, ProgressBar, Select, Table, Td, Th } from '@/components/ui'
import { RiskBadge } from '@/components/StatusBadge'
import { inspectionMax } from '@/lib/api'
import { RISK_LABEL } from '@/lib/progress'
import { useDepartmentData, type ThesisRow } from '@/lib/useDepartmentData'
import { downloadCsv, formatScore, percent, todayISO } from '@/lib/utils'

type SortKey = 'student' | 'supervisor' | 'total' | 'pct' | string // string = inspection id

export function ReportPage() {
  const { data, loading, error, reload } = useDepartmentData()
  const [params] = useSearchParams()
  const [search, setSearch] = useState('')
  const [supervisor, setSupervisor] = useState('')
  const [risk, setRisk] = useState(params.get('risk') ? 'not_ok' : '')
  const [missingInspection, setMissingInspection] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'student', dir: 1 })

  const approved = useMemo(() => (data?.rows ?? []).filter((r) => r.thesis.status === 'approved'), [data])
  const supervisors = useMemo(() => {
    const m = new Map<string, string>()
    approved.forEach((r) => r.thesis.supervisor && m.set(r.thesis.supervisor.id, r.thesis.supervisor.full_name))
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [approved])

  const inspScore = (r: ThesisRow, inspId: string) => r.evaluations.find((e) => e.inspection_id === inspId && e.status === 'submitted')?.total_score ?? null
  const reviewScore = (r: ThesisRow) => (r.review?.status === 'submitted' ? r.review.score : null)
  const compScore = (r: ThesisRow, compId: string) => r.componentScores.find((c) => c.component_id === compId)?.score ?? null

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = approved.filter((r) => {
      if (supervisor === 'none' && r.thesis.supervisor_id) return false
      if (supervisor && supervisor !== 'none' && r.thesis.supervisor_id !== supervisor) return false
      if (risk === 'not_ok' && r.progress.level === 'ok') return false
      if (risk && risk !== 'not_ok' && r.progress.level !== risk) return false
      if (missingInspection && inspScore(r, missingInspection) !== null) return false
      if (q && ![r.thesis.title, r.thesis.student?.full_name, r.thesis.student?.student_code].some((v) => v?.toLowerCase().includes(q))) return false
      return true
    })
    const val = (r: ThesisRow): string | number => {
      switch (sort.key) {
        case 'student':
          return r.thesis.student?.full_name ?? ''
        case 'supervisor':
          return r.thesis.supervisor?.full_name ?? ''
        case 'total':
          return r.summary?.total_score ?? 0
        case 'pct':
          return percent(r.summary?.total_score ?? 0, r.summary?.total_max ?? 0)
        default:
          return inspScore(r, sort.key) ?? -1
      }
    }
    return [...list].sort((a, b) => {
      const va = val(a)
      const vb = val(b)
      return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))) * sort.dir
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approved, search, supervisor, risk, missingInspection, sort])

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />

  const { inspections, components } = data
  const reviewComp = components.find((c) => c.source === 'review')
  const manualComps = components.filter((c) => c.source === 'manual')

  function SortTh({ k, children, right }: { k: SortKey; children: React.ReactNode; right?: boolean }) {
    const active = sort.key === k
    return (
      <Th className={right ? 'text-right' : undefined} aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
        <button
          type="button"
          className="inline-flex items-center gap-1 uppercase hover:text-slate-800"
          onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : k === 'student' || k === 'supervisor' ? 1 : -1 }))}
        >
          {children}
          {active && (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
        </button>
      </Th>
    )
  }

  function exportCsv() {
    const header = [
      'Оюутан',
      'Оюутны код',
      'Сэдэв',
      'Удирдагч',
      'Шүүмжлэгч',
      ...inspections.map((i) => `${i.name} (${formatScore(inspectionMax(i))})`),
      ...(reviewComp ? [`${reviewComp.name} (${formatScore(reviewComp.max_score)})`] : []),
      ...manualComps.map((c) => `${c.name} (${formatScore(c.max_score)})`),
      'Нийт оноо',
      'Дээд оноо',
      'Хувь',
      'Явц',
    ]
    const body = rows.map((r) => [
      r.thesis.student?.full_name,
      r.thesis.student?.student_code,
      r.thesis.title,
      r.thesis.supervisor?.full_name ?? '',
      r.assignment?.reviewer?.full_name ?? '',
      ...inspections.map((i) => formatScore(inspScore(r, i.id)).replace('—', '')),
      ...(reviewComp ? [formatScore(reviewScore(r)).replace('—', '')] : []),
      ...manualComps.map((c) => formatScore(compScore(r, c.id)).replace('—', '')),
      formatScore(r.summary?.total_score ?? 0),
      formatScore(r.summary?.total_max ?? 0),
      `${percent(r.summary?.total_score ?? 0, r.summary?.total_max ?? 0)}%`,
      RISK_LABEL[r.progress.level],
    ])
    downloadCsv(`dtpms-onoonii-tailan-${todayISO()}.csv`, [header, ...body])
  }

  return (
    <>
      <PageHeader
        title="Онооны тайлан"
        description="Батлагдсан сэдэвтэй оюутнуудын үзлэг, шүүмж, хамгаалалтын оноо. Баганын нэр дээр дарж эрэмбэлнэ."
        actions={
          <Button variant="secondary" icon={<Download className="size-4" />} onClick={exportCsv} disabled={rows.length === 0}>
            CSV татах
          </Button>
        }
      />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 px-5 py-4">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Оюутан, код, сэдвээр хайх" className="pl-9" aria-label="Хайх" />
          </div>
          <Select value={supervisor} onChange={(e) => setSupervisor(e.target.value)} className="w-52" aria-label="Удирдагчаар шүүх">
            <option value="">Бүх удирдагч</option>
            <option value="none">Удирдагчгүй</option>
            {supervisors.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
          <Select value={missingInspection} onChange={(e) => setMissingInspection(e.target.value)} className="w-52" aria-label="Дутуу үзлэгээр шүүх">
            <option value="">Бүх үзлэг</option>
            {inspections.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} дутуу
              </option>
            ))}
          </Select>
          <Select value={risk} onChange={(e) => setRisk(e.target.value)} className="w-44" aria-label="Явцаар шүүх">
            <option value="">Бүх явц</option>
            <option value="not_ok">Анхаарах шаардлагатай</option>
            <option value="ok">{RISK_LABEL.ok}</option>
            <option value="late">{RISK_LABEL.late}</option>
            <option value="risk">{RISK_LABEL.risk}</option>
          </Select>
        </div>
        {rows.length === 0 ? (
          <EmptyState title="Тохирох оюутан олдсонгүй" description="Шүүлтүүрээ өөрчилж үзнэ үү." />
        ) : (
          <Table>
            <thead>
              <tr>
                <SortTh k="student">Оюутан</SortTh>
                <SortTh k="supervisor">Удирдагч</SortTh>
                {inspections.map((i) => (
                  <SortTh key={i.id} k={i.id} right>
                    {i.name.replace(' үзлэг', '')}
                  </SortTh>
                ))}
                {reviewComp && <Th className="text-right">Шүүмж</Th>}
                {manualComps.map((c) => (
                  <Th key={c.id} className="text-right" title={c.name}>
                    {c.name.replace(' хамгаалалт', '').replace('Урьдчилсан', 'Урьдч.')}
                  </Th>
                ))}
                <SortTh k="total" right>
                  Нийт
                </SortTh>
                <SortTh k="pct">Гүйцэтгэл</SortTh>
                <Th>Явц</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.thesis.id} className="hover:bg-slate-50">
                  <Td>
                    <Link to={`/admin/theses/${r.thesis.id}`} className="font-medium text-slate-900 hover:underline">
                      {r.thesis.student?.full_name}
                    </Link>
                    <p className="max-w-[16rem] truncate text-xs text-slate-500" title={r.thesis.title}>
                      {r.thesis.title}
                    </p>
                  </Td>
                  <Td className="text-slate-600">{r.thesis.supervisor?.full_name ?? <Badge tone="amber">Удирдагчгүй</Badge>}</Td>
                  {inspections.map((i) => {
                    const s = inspScore(r, i.id)
                    const overdue = s === null && i.due_date && i.due_date < todayISO()
                    return (
                      <Td key={i.id} className="text-right tabular">
                        {s === null ? <span className={overdue ? 'font-medium text-red-700' : 'text-slate-400'}>{overdue ? 'Дутуу' : '—'}</span> : formatScore(s)}
                      </Td>
                    )
                  })}
                  {reviewComp && <Td className="text-right tabular">{reviewScore(r) === null ? <span className="text-slate-400">—</span> : formatScore(reviewScore(r))}</Td>}
                  {manualComps.map((c) => (
                    <Td key={c.id} className="text-right tabular">
                      {compScore(r, c.id) === null ? <span className="text-slate-400">—</span> : formatScore(compScore(r, c.id))}
                    </Td>
                  ))}
                  <Td className="text-right tabular">
                    <span className="font-semibold">{formatScore(r.summary?.total_score ?? 0)}</span>
                    <span className="text-slate-400">/{formatScore(r.summary?.total_max ?? 0)}</span>
                  </Td>
                  <Td className="w-36">
                    <ProgressBar value={r.summary?.total_score ?? 0} max={r.summary?.total_max ?? 1} />
                    <span className="text-xs tabular text-slate-500">{percent(r.summary?.total_score ?? 0, r.summary?.total_max ?? 0)}%</span>
                  </Td>
                  <Td>
                    <RiskBadge level={r.progress.level} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          {rows.length} оюутан харагдаж байна. “Дутуу” — хугацаа нь өнгөрсөн боловч үнэлгээ илгээгдээгүй үзлэг.
        </p>
      </Card>
    </>
  )
}

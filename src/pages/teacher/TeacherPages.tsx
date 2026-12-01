import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ClipboardCheck, ClipboardList, Users } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, StatCard, Table, Td, Th } from '@/components/ui'
import { RecordStatusBadge, RiskBadge } from '@/components/StatusBadge'
import { inspectionState } from '@/components/thesis'
import { useDepartmentData } from '@/lib/useDepartmentData'
import { formatDate, formatLongDate, formatScore, todayISO } from '@/lib/utils'

function useMyStudents() {
  const me = useProfile()
  const state = useDepartmentData(false)
  const rows = useMemo(() => (state.data?.rows ?? []).filter((r) => r.thesis.supervisor_id === me.id), [state.data, me.id])
  return { ...state, rows, inspections: state.data?.inspections ?? [] }
}

export function TeacherDashboard() {
  const me = useProfile()
  const { rows, inspections, loading, error, reload, data } = useMyStudents()
  if (loading && !data) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />

  const today = todayISO()
  // Одоо нээлттэй, эхэлсэн үзлэгүүдэд илгээгээгүй үнэлгээ
  const todo = rows.flatMap((r) =>
    inspections
      .filter((i) => i.is_open && (!i.start_date || i.start_date <= today))
      .filter((i) => !r.evaluations.some((e) => e.inspection_id === i.id && e.status === 'submitted'))
      .map((i) => ({ row: r, inspection: i, draft: r.evaluations.find((e) => e.inspection_id === i.id) })),
  )
  const atRisk = rows.filter((r) => r.progress.level !== 'ok')
  const scored = rows.filter((r) => (r.summary?.submitted_inspection_count ?? 0) > 0)
  const avg = scored.length ? scored.reduce((s, r) => s + (r.summary?.inspection_score ?? 0), 0) / scored.length : 0

  return (
    <>
      <PageHeader title={`Сайн байна уу, ${me.full_name}`} description={formatLongDate()} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Удирдаж буй оюутан" value={rows.length} icon={<Users className="size-4" />} />
        <StatCard label="Хийх үнэлгээ" value={todo.length} icon={<ClipboardCheck className="size-4" />} tone={todo.length ? 'amber' : 'slate'} />
        <StatCard label="Эрсдэлтэй / хоцрогдсон" value={atRisk.length} icon={<AlertTriangle className="size-4" />} tone={atRisk.length ? 'red' : 'slate'} />
        <StatCard label="Үзлэгийн дундаж" value={formatScore(Math.round(avg * 10) / 10)} icon={<ClipboardList className="size-4" />} hint="Илгээсэн үнэлгээгээр" />
      </div>

      <Card>
        <CardHeader title="Хийх үнэлгээ" description="Нээлттэй үзлэгүүдээс үнэлгээ илгээгээгүй оюутнууд" />
        {todo.length === 0 ? (
          <EmptyState title="Хийх үнэлгээ алга" description="Нээлттэй үзлэгүүдийн бүх үнэлгээг илгээсэн байна." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Оюутан</Th>
                <Th>Үзлэг</Th>
                <Th>Дуусах хугацаа</Th>
                <Th>Төлөв</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {todo.map(({ row, inspection, draft }) => (
                <tr key={`${row.thesis.id}-${inspection.id}`} className="hover:bg-slate-50">
                  <Td>
                    <p className="font-medium text-slate-900">{row.thesis.student?.full_name}</p>
                    <p className="max-w-xs truncate text-xs text-slate-500">{row.thesis.title}</p>
                  </Td>
                  <Td>{inspection.name}</Td>
                  <Td className={inspection.due_date && inspection.due_date < today ? 'font-medium text-red-700' : 'text-slate-600'}>{formatDate(inspection.due_date)}</Td>
                  <Td>
                    <RecordStatusBadge status={draft?.status} />
                  </Td>
                  <Td className="text-right">
                    <Link
                      to={`/teacher/theses/${row.thesis.id}/inspections/${inspection.id}`}
                      className="inline-flex h-8 items-center rounded-md bg-navy-900 px-3 text-sm font-medium text-white hover:bg-navy-800"
                    >
                      {draft ? 'Үргэлжлүүлэх' : 'Үнэлэх'}
                    </Link>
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

export function TeacherStudentsPage() {
  const { rows, inspections, loading, error, reload, data } = useMyStudents()
  if (loading && !data) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />

  return (
    <>
      <PageHeader title="Удирдаж буй оюутнууд" description="Танд хуваарилагдсан оюутнууд, тэдний үзлэгийн явц" />
      <Card>
        {rows.length === 0 ? (
          <EmptyState title="Танд хуваарилагдсан оюутан алга" description="Тэнхимийн администратор удирдагч хуваарилсны дараа энд харагдана." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Оюутан</Th>
                <Th>Сэдэв</Th>
                {inspections.map((i) => (
                  <Th key={i.id} className="text-right">
                    {i.name}
                  </Th>
                ))}
                <Th className="text-right">Нийт</Th>
                <Th>Явц</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.thesis.id} className="hover:bg-slate-50">
                  <Td>
                    <Link to={`/teacher/theses/${r.thesis.id}`} className="font-medium text-slate-900 hover:underline">
                      {r.thesis.student?.full_name}
                    </Link>
                    <p className="text-xs text-slate-500">{r.thesis.student?.student_code}</p>
                  </Td>
                  <Td className="max-w-xs">
                    <span className="line-clamp-2 text-slate-700">{r.thesis.title}</span>
                  </Td>
                  {inspections.map((i) => {
                    const ev = r.evaluations.find((e) => e.inspection_id === i.id)
                    const st = inspectionState(i, ev)
                    return (
                      <Td key={i.id} className="text-right tabular">
                        <Link to={`/teacher/theses/${r.thesis.id}/inspections/${i.id}`} className="hover:underline">
                          {st === 'done' ? (
                            formatScore(ev?.total_score)
                          ) : st === 'overdue' ? (
                            <span className="font-medium text-red-700">Дутуу</span>
                          ) : st === 'draft' ? (
                            <span className="text-amber-700">Ноорог</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </Link>
                      </Td>
                    )
                  })}
                  <Td className="text-right tabular">
                    <span className="font-medium">{formatScore(r.summary?.total_score ?? 0)}</span>
                    <span className="text-slate-400">/{formatScore(r.summary?.total_max ?? 0)}</span>
                  </Td>
                  <Td>
                    <RiskBadge level={r.progress.level} />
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

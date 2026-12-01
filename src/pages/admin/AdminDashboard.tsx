import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock, GraduationCap, Sigma, UserX } from 'lucide-react'
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, ProgressBar, StatCard, Table, Td, Th } from '@/components/ui'
import { RiskBadge } from '@/components/StatusBadge'
import { useDepartmentData } from '@/lib/useDepartmentData'
import { formatDate, formatLongDate, formatScore, percent } from '@/lib/utils'

export function AdminDashboard() {
  const { data, loading, error, reload } = useDepartmentData()
  if (loading) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />

  const { rows, inspections, profiles } = data
  const students = profiles.filter((p) => p.role === 'student')
  const studentsWithTopic = new Set(rows.map((r) => r.thesis.student_id))
  const noTopic = students.filter((s) => !studentsWithTopic.has(s.id))
  const pending = rows.filter((r) => r.thesis.status === 'submitted')
  const approved = rows.filter((r) => r.thesis.status === 'approved')
  const noSupervisor = approved.filter((r) => !r.thesis.supervisor_id)
  const atRisk = approved.filter((r) => r.progress.level !== 'ok')
  const scored = approved.filter((r) => (r.summary?.submitted_inspection_count ?? 0) > 0)
  const avgInspection = scored.length ? scored.reduce((s, r) => s + (r.summary?.inspection_score ?? 0), 0) / scored.length : 0
  const inspectionMaxTotal = rows[0]?.summary?.inspection_max ?? 0

  return (
    <>
      <PageHeader title="Хянах самбар" description={`Тэнхимийн дипломын явцын тойм · ${formatLongDate()}`} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <StatCard label="Дипломын нийт оюутан" value={students.length} hint={`${noTopic.length} нь сэдэв илгээгээгүй`} icon={<GraduationCap className="size-4" />} />
        <StatCard label="Батлуулах хүлээгдэж буй сэдэв" value={pending.length} icon={<Clock className="size-4" />} tone={pending.length ? 'amber' : 'slate'} />
        <StatCard label="Батлагдсан сэдэв" value={approved.length} icon={<CheckCircle2 className="size-4" />} tone="green" />
        <StatCard label="Удирдагчгүй оюутан" value={noSupervisor.length} icon={<UserX className="size-4" />} tone={noSupervisor.length ? 'amber' : 'slate'} />
        <StatCard label="Эрсдэлтэй / хоцрогдсон" value={atRisk.length} icon={<AlertTriangle className="size-4" />} tone={atRisk.length ? 'red' : 'slate'} />
        <StatCard
          label="Үзлэгийн дундаж оноо"
          value={`${formatScore(Math.round(avgInspection * 10) / 10)} / ${formatScore(inspectionMaxTotal)}`}
          hint={`${scored.length} оюутны илгээсэн үнэлгээгээр`}
          icon={<Sigma className="size-4" />}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title="Үзлэгийн гүйцэтгэл" description="Батлагдсан сэдэвтэй оюутнуудаас үнэлгээ илгээгдсэн хувь" />
          <CardBody className="space-y-5">
            {inspections.map((i) => {
              const done = approved.filter((r) => r.evaluations.some((e) => e.inspection_id === i.id && e.status === 'submitted')).length
              return (
                <div key={i.id}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-slate-800">{i.name}</span>
                    <span className="tabular text-slate-600">
                      {done}/{approved.length} · {percent(done, approved.length)}%
                    </span>
                  </div>
                  <ProgressBar value={done} max={approved.length || 1} className="mt-2" />
                  <p className="mt-1 text-xs text-slate-500">Дуусах хугацаа: {formatDate(i.due_date)}</p>
                </div>
              )
            })}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Анхаарах шаардлагатай оюутнууд"
            description="Хугацаа хэтэрсэн үзлэгтэй, удирдагчгүй эсвэл 50%-аас доош оноотой"
            actions={<Link to="/admin/report?risk=1" className="text-sm font-medium text-brand-600 hover:underline">Бүгдийг харах</Link>}
          />
          {atRisk.length === 0 ? (
            <EmptyState title="Эрсдэлтэй оюутан алга" description="Бүх оюутны явц хэвийн байна." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Оюутан</Th>
                  <Th>Удирдагч</Th>
                  <Th>Шалтгаан</Th>
                  <Th>Төлөв</Th>
                </tr>
              </thead>
              <tbody>
                {atRisk.slice(0, 8).map((r) => (
                  <tr key={r.thesis.id} className="hover:bg-slate-50">
                    <Td>
                      <Link to={`/admin/theses/${r.thesis.id}`} className="font-medium text-slate-900 hover:underline">
                        {r.thesis.student?.full_name}
                      </Link>
                    </Td>
                    <Td className="text-slate-600">{r.thesis.supervisor?.full_name ?? '—'}</Td>
                    <Td className="text-slate-600">{r.progress.flags.map((f) => f.label).join(', ')}</Td>
                    <Td>
                      <RiskBadge level={r.progress.level} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Батлуулахаар хүлээгдэж буй сэдвүүд"
          actions={<Link to="/admin/topics" className="text-sm font-medium text-brand-600 hover:underline">Сэдэв батлах</Link>}
        />
        {pending.length === 0 ? (
          <EmptyState title="Хүлээгдэж буй сэдэв алга" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {pending.map((r) => (
              <li key={r.thesis.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <span>
                  <span className="font-medium text-slate-900">{r.thesis.title}</span>
                  <span className="text-slate-500"> · {r.thesis.student?.full_name}</span>
                </span>
                <span className="text-slate-500">{formatDate(r.thesis.submitted_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}

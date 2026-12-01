import { Link } from 'react-router-dom'
import { ArrowRight, CalendarClock, FilePlus2 } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingState, Notice, PageHeader, ProgressBar, StatCard } from '@/components/ui'
import { TopicStatusBadge } from '@/components/StatusBadge'
import { inspectionState } from '@/components/thesis'
import { inspectionMax } from '@/lib/api'
import { formatDate, formatLongDate, formatScore } from '@/lib/utils'
import { useMyThesis } from './useMyThesis'

const STEPS = ['Сэдэв илгээх', 'Сэдэв батлагдах', 'Удирдагч хуваарилагдах', 'I–III үзлэг', 'Шүүмж', 'Хамгаалалт']

export function StudentDashboard() {
  const profile = useProfile()
  const { data: bundle, loading, error, reload } = useMyThesis()

  if (loading) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />

  const header = <PageHeader title={`Сайн байна уу, ${profile.full_name || 'оюутан'}`} description={formatLongDate()} />

  if (!bundle) {
    return (
      <>
        {header}
        <Card>
          <EmptyState
            icon={<FilePlus2 className="size-5" />}
            title="Та дипломын сэдвээ хараахан санал болгоогүй байна"
            description="Сэдвийн нэр, асуудлын тодорхойлолт, зорилго, арга зүйгээ бөглөж тэнхимд илгээнэ үү."
            action={
              <Link to="/student/topic" className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-900 px-4 text-sm font-medium text-white hover:bg-navy-800">
                Сэдэв санал болгох <ArrowRight className="size-4" />
              </Link>
            }
          />
        </Card>
      </>
    )
  }

  const { project, inspections, evaluations, summary, assignment, review } = bundle
  const submittedEvals = evaluations.filter((e) => e.status === 'submitted')
  const doneInspections = inspections.filter((i) => submittedEvals.some((e) => e.inspection_id === i.id)).length

  let stepIndex = 0
  if (project.status === 'submitted') stepIndex = 1
  if (project.status === 'approved') stepIndex = project.supervisor_id ? 3 : 2
  if (stepIndex === 3 && doneInspections === inspections.length && inspections.length > 0) stepIndex = 4
  if (stepIndex === 4 && review?.status === 'submitted') stepIndex = 5

  const next = inspections.find((i) => !submittedEvals.some((e) => e.inspection_id === i.id))

  return (
    <>
      {header}

      {(project.status === 'revision_requested' || project.status === 'rejected') && (
        <div className="mb-6">
          <Notice tone="amber" title={project.status === 'rejected' ? 'Таны сэдвийг татгалзсан байна' : 'Тэнхимээс сэдэвт засвар хүссэн байна'}>
            {project.admin_comment}
            <Link to="/student/topic" className="mt-2 block font-medium underline">
              Сэдвээ засаж дахин илгээх
            </Link>
          </Notice>
        </div>
      )}

      <Card className="mb-6">
        <CardHeader title={project.title} actions={<TopicStatusBadge status={project.status} />} />
        <CardBody>
          <ol className="grid gap-3 sm:grid-cols-6" aria-label="Дипломын явцын үе шат">
            {STEPS.map((s, idx) => (
              <li key={s} className="flex items-center gap-2 sm:flex-col sm:items-start">
                <span
                  className={
                    idx < stepIndex
                      ? 'h-1.5 w-8 rounded-full bg-emerald-600 sm:w-full'
                      : idx === stepIndex
                        ? 'h-1.5 w-8 rounded-full bg-accent-500 sm:w-full'
                        : 'h-1.5 w-8 rounded-full bg-slate-200 sm:w-full'
                  }
                  aria-hidden
                />
                <span className={idx === stepIndex ? 'text-sm font-medium text-slate-900' : 'text-sm text-slate-500'}>
                  {s}
                  {idx === stepIndex && <span className="sr-only"> (одоогийн шат)</span>}
                </span>
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Нийт оноо" value={`${formatScore(summary?.total_score ?? 0)} / ${formatScore(summary?.total_max ?? 0)}`} />
        <StatCard label="Үзлэгийн оноо" value={`${formatScore(summary?.inspection_score ?? 0)} / ${formatScore(summary?.inspection_max ?? 0)}`} hint={`${doneInspections}/${inspections.length} үзлэг үнэлэгдсэн`} />
        <StatCard label="Удирдагч" value={<span className="text-base">{project.supervisor?.full_name ?? 'Хуваарилаагүй'}</span>} />
        <StatCard label="Шүүмжлэгч" value={<span className="text-base">{assignment?.reviewer?.full_name ?? 'Хуваарилаагүй'}</span>} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Үзлэгүүд" actions={<Link to="/student/thesis" className="text-sm font-medium text-brand-600 hover:underline">Дэлгэрэнгүй</Link>} />
          <ul className="divide-y divide-slate-100">
            {inspections.map((i) => {
              const ev = submittedEvals.find((e) => e.inspection_id === i.id)
              const st = inspectionState(i, ev)
              const max = inspectionMax(i)
              return (
                <li key={i.id} className="px-5 py-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{i.name}</span>
                    <span className="tabular text-slate-600">
                      {ev ? formatScore(ev.total_score) : '—'} / {formatScore(max)}
                    </span>
                  </div>
                  <ProgressBar value={ev?.total_score ?? 0} max={max} className="mt-2" tone={st === 'overdue' ? 'red' : 'navy'} />
                  <p className="mt-1 text-xs text-slate-500">
                    {st === 'done' ? 'Үнэлэгдсэн' : st === 'overdue' ? 'Хугацаа хэтэрсэн — удирдагчтайгаа холбогдоно уу' : `Дуусах хугацаа: ${formatDate(i.due_date)}`}
                  </p>
                </li>
              )
            })}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Дараагийн алхам" />
          <CardBody>
            {project.status === 'draft' && <p className="text-sm text-slate-600">Сэдвийн ноорог хадгалагдсан. Бүрэн бөглөөд тэнхимд илгээнэ үү.</p>}
            {project.status === 'submitted' && <p className="text-sm text-slate-600">Таны сэдэв тэнхимд хянагдаж байна. Шийдвэр гарахад энд харагдана.</p>}
            {project.status === 'approved' && !project.supervisor_id && <p className="text-sm text-slate-600">Сэдэв батлагдсан. Тэнхим удирдагч багш хуваарилахыг хүлээнэ үү.</p>}
            {project.status === 'approved' && project.supervisor_id && next && (
              <div className="flex items-start gap-3">
                <CalendarClock className="mt-0.5 size-5 text-accent-600" aria-hidden />
                <div className="text-sm">
                  <p className="font-medium text-slate-900">{next.name}</p>
                  <p className="text-slate-600">{next.description}</p>
                  <p className="mt-1 text-slate-500">Хугацаа: {formatDate(next.start_date)} – {formatDate(next.due_date)}</p>
                </div>
              </div>
            )}
            {project.status === 'approved' && project.supervisor_id && !next && (
              <p className="text-sm text-slate-600">Бүх үзлэг үнэлэгдсэн. Шүүмж болон хамгаалалтдаа бэлтгэнэ үү.</p>
            )}
            {(project.status === 'revision_requested' || project.status === 'rejected') && (
              <p className="text-sm text-slate-600">Тэнхимийн тайлбарын дагуу сэдвээ засаж дахин илгээнэ үү.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  )
}

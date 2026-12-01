// Дипломын мэдээллийг харуулах дахин ашиглагдах компонентууд
import { Link } from 'react-router-dom'
import { CalendarClock, CheckCircle2, ChevronRight, CircleDashed, Lock } from 'lucide-react'
import { Badge, Card, CardBody, CardHeader, InfoRow, ProgressBar } from './ui'
import { RecordStatusBadge, TopicStatusBadge } from './StatusBadge'
import { inspectionMax, type ProjectBundle } from '@/lib/api'
import { DECISION_LABEL, THESIS_FIELDS, THESIS_TYPE_LABEL } from '@/lib/labels'
import type { Inspection, InspectionEvaluation } from '@/lib/types'
import { cn, formatDate, formatDateTime, formatScore, percent, todayISO } from '@/lib/utils'

export function TopicDetailsCard({ bundle, actions }: { bundle: ProjectBundle; actions?: React.ReactNode }) {
  const p = bundle.project
  return (
    <Card>
      <CardHeader
        title="Дипломын сэдэв"
        description={`${THESIS_TYPE_LABEL[p.thesis_type]} · ${p.academic_year} хичээлийн жил`}
        actions={
          <>
            <TopicStatusBadge status={p.status} />
            {actions}
          </>
        }
      />
      <CardBody>
        <h3 className="text-lg font-semibold leading-snug text-slate-900">{p.title}</h3>
        <dl className="mt-3 divide-y divide-slate-100">
          {p.organization && <InfoRow label="Захиалагч байгууллага">{p.organization}</InfoRow>}
          {THESIS_FIELDS.map((f) => (
            <InfoRow key={f.key} label={f.label}>
              {p[f.key] || <span className="text-slate-400">Бөглөөгүй</span>}
            </InfoRow>
          ))}
          <InfoRow label="Илгээсэн огноо">{formatDateTime(p.submitted_at)}</InfoRow>
        </dl>
        {bundle.decisions.length > 0 && (
          <div className="mt-4 rounded-md bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Шийдвэрийн түүх</p>
            <ul className="mt-2 space-y-2">
              {bundle.decisions.map((d) => (
                <li key={d.id} className="text-sm">
                  <span className="font-medium text-slate-800">{DECISION_LABEL[d.decision]}</span>
                  <span className="text-slate-500"> · {formatDateTime(d.created_at)}</span>
                  {d.comment && <p className="mt-0.5 text-slate-600">{d.comment}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  )
}

export function PeopleCard({ bundle }: { bundle: ProjectBundle }) {
  const { project, assignment } = bundle
  return (
    <Card>
      <CardHeader title="Оролцогчид" />
      <CardBody>
        <dl className="divide-y divide-slate-100">
          <InfoRow label="Оюутан">
            {project.student?.full_name ?? '—'}
            {project.student?.student_code && <span className="text-slate-500"> · {project.student.student_code}</span>}
          </InfoRow>
          <InfoRow label="Удирдагч багш">
            {project.supervisor ? (
              <>
                {project.supervisor.full_name}
                {project.supervisor.position && <span className="block text-xs text-slate-500">{project.supervisor.position}</span>}
              </>
            ) : (
              <span className="text-slate-400">Хуваарилаагүй</span>
            )}
          </InfoRow>
          <InfoRow label="Шүүмжлэгч">
            {assignment?.reviewer ? (
              <>
                {assignment.reviewer.full_name}
                {assignment.reviewer.position && <span className="block text-xs text-slate-500">{assignment.reviewer.position}</span>}
                {assignment.due_date && <span className="block text-xs text-slate-500">Шүүмж өгөх хугацаа: {formatDate(assignment.due_date)}</span>}
              </>
            ) : (
              <span className="text-slate-400">Хуваарилаагүй</span>
            )}
          </InfoRow>
        </dl>
      </CardBody>
    </Card>
  )
}

/** Нийт онооны карт: үзлэг, шүүмж, хамгаалалтын бүрэлдэхүүн */
export function ScoreSummaryCard({ bundle }: { bundle: ProjectBundle }) {
  const { inspections, evaluations, components, componentScores, review, summary } = bundle
  const rows: { label: string; score: number | null; max: number; note?: string }[] = []
  for (const i of inspections) {
    const ev = evaluations.find((e) => e.inspection_id === i.id && e.status === 'submitted')
    rows.push({ label: i.name, score: ev ? ev.total_score : null, max: inspectionMax(i) })
  }
  for (const c of components) {
    if (c.source === 'review') {
      rows.push({ label: c.name, score: review?.status === 'submitted' ? review.score : null, max: c.max_score })
    } else {
      const cs = componentScores.find((x) => x.component_id === c.id)
      rows.push({ label: c.name, score: cs ? cs.score : null, max: c.max_score })
    }
  }
  const total = summary?.total_score ?? rows.reduce((s, r) => s + (r.score ?? 0), 0)
  const max = summary?.total_max ?? rows.reduce((s, r) => s + r.max, 0)
  const missing = rows.filter((r) => r.score === null).length

  return (
    <Card>
      <CardHeader title="Онооны нэгтгэл" description="Илгээгдсэн үнэлгээнээс автоматаар тооцоологдоно" />
      <CardBody>
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">Нийт оноо</p>
            <p className="text-3xl font-semibold tabular text-slate-900">
              {formatScore(total)}
              <span className="text-lg font-normal text-slate-400"> / {formatScore(max)}</span>
            </p>
          </div>
          <p className="text-sm font-medium tabular text-slate-600">{percent(total, max)}%</p>
        </div>
        <ProgressBar value={total} max={max} className="mt-3" />
        <table className="mt-5 w-full text-sm">
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-slate-100">
                <td className="py-2 text-slate-700">{r.label}</td>
                <td className="py-2 text-right tabular">
                  {r.score === null ? (
                    <Badge tone="slate">Дутуу</Badge>
                  ) : (
                    <span className="font-medium text-slate-900">{formatScore(r.score)}</span>
                  )}
                  <span className="text-slate-400"> / {formatScore(r.max)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {missing > 0 && <p className="mt-3 text-xs text-slate-500">{missing} бүрэлдэхүүний үнэлгээ хараахан ороогүй байна.</p>}
      </CardBody>
    </Card>
  )
}

export function inspectionState(i: Inspection, ev: InspectionEvaluation | undefined) {
  if (ev?.status === 'submitted') return 'done' as const
  if (i.due_date && i.due_date < todayISO()) return 'overdue' as const
  if (ev?.status === 'draft') return 'draft' as const
  return 'pending' as const
}

/**
 * Үзлэгүүдийн жагсаалт: шалгуур, оноо, тайлбар.
 * evaluateHref өгвөл (багш) үнэлэх товч харуулна.
 */
export function InspectionList({
  bundle,
  evaluateHref,
  showDrafts,
}: {
  bundle: ProjectBundle
  evaluateHref?: (inspectionId: string) => string
  showDrafts?: boolean
}) {
  const { inspections, evaluations } = bundle
  return (
    <Card>
      <CardHeader title="Үзлэгийн явц" description="I, II, III үзлэгийн шалгуур, оноо, удирдагчийн тайлбар" />
      <ul className="divide-y divide-slate-100">
        {inspections.map((i) => {
          const ev = evaluations.find((e) => e.inspection_id === i.id && (showDrafts || e.status === 'submitted'))
          const state = inspectionState(i, ev)
          const max = inspectionMax(i)
          return (
            <li key={i.id} className="px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5">
                    {state === 'done' ? (
                      <CheckCircle2 className="size-5 text-emerald-600" aria-label="Үнэлэгдсэн" />
                    ) : state === 'overdue' ? (
                      <CalendarClock className="size-5 text-red-600" aria-label="Хугацаа хэтэрсэн" />
                    ) : (
                      <CircleDashed className="size-5 text-slate-400" aria-label="Хүлээгдэж буй" />
                    )}
                  </span>
                  <div>
                    <p className="font-medium text-slate-900">{i.name}</p>
                    <p className="text-xs text-slate-500">
                      Хугацаа: {formatDate(i.start_date)} – {formatDate(i.due_date)}
                      {!i.is_open && (
                        <span className="ml-2 inline-flex items-center gap-1 text-slate-500">
                          <Lock className="size-3" aria-hidden /> хаагдсан
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {state === 'overdue' && <Badge tone="red">Хугацаа хэтэрсэн</Badge>}
                  {ev && <RecordStatusBadge status={ev.status} />}
                  <p className="text-sm tabular">
                    <span className="font-semibold text-slate-900">{ev ? formatScore(ev.total_score) : '—'}</span>
                    <span className="text-slate-400"> / {formatScore(max)}</span>
                  </p>
                  {evaluateHref && (
                    <Link
                      to={evaluateHref(i.id)}
                      className={cn(
                        'inline-flex h-8 items-center gap-1 rounded-md px-3 text-sm font-medium',
                        i.is_open ? 'bg-navy-900 text-white hover:bg-navy-800' : 'border border-slate-300 text-slate-700 hover:bg-slate-50',
                      )}
                    >
                      {i.is_open ? (ev ? 'Засах' : 'Үнэлэх') : 'Харах'}
                      <ChevronRight className="size-4" aria-hidden />
                    </Link>
                  )}
                </div>
              </div>
              <div className="mt-3 grid gap-1.5 pl-8">
                {i.inspection_criteria.map((c) => {
                  const item = ev?.inspection_evaluation_items?.find((it) => it.criterion_id === c.id)
                  return (
                    <div key={c.id} className="grid grid-cols-[1fr_auto] gap-3 text-sm">
                      <span className="text-slate-600">
                        {c.name}
                        {item?.comment && <span className="block text-xs text-slate-500">“{item.comment}”</span>}
                      </span>
                      <span className="tabular text-slate-700">
                        {item ? formatScore(item.score) : '—'}
                        <span className="text-slate-400"> / {formatScore(c.max_score)}</span>
                      </span>
                    </div>
                  )
                })}
                {ev?.feedback && (
                  <div className="mt-2 rounded-md border-l-2 border-accent-500 bg-accent-50 px-3 py-2 text-sm text-slate-700">
                    <span className="font-medium">Удирдагчийн тайлбар: </span>
                    {ev.feedback}
                    <span className="mt-1 block text-xs text-slate-500">
                      {ev.evaluator?.full_name ?? ''} · {formatDateTime(ev.evaluated_at ?? ev.updated_at)}
                    </span>
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export function ReviewCard({ bundle, showDraft }: { bundle: ProjectBundle; showDraft?: boolean }) {
  const { assignment, review, components } = bundle
  const reviewMax = components.find((c) => c.source === 'review')?.max_score
  const visible = review && (showDraft || review.status === 'submitted')
  return (
    <Card>
      <CardHeader
        title="Шүүмж"
        description={assignment?.reviewer ? `Шүүмжлэгч: ${assignment.reviewer.full_name}` : 'Шүүмжлэгч хуваарилагдаагүй'}
        actions={assignment ? <RecordStatusBadge status={review?.status} /> : undefined}
      />
      <CardBody>
        {!visible ? (
          <p className="text-sm text-slate-500">Шүүмж хараахан илгээгдээгүй байна.</p>
        ) : (
          <dl className="divide-y divide-slate-100">
            <InfoRow label="Ач холбогдол">{review.significance || '—'}</InfoRow>
            <InfoRow label="Агуулгын шинжилгээ">{review.analysis || '—'}</InfoRow>
            <InfoRow label="Анхааруулга">{review.weaknesses || '—'}</InfoRow>
            <InfoRow label="Дүгнэлт">{review.conclusion || '—'}</InfoRow>
            <InfoRow label="Оноо">
              <span className="font-semibold tabular">{formatScore(review.score)}</span>
              {reviewMax !== undefined && <span className="text-slate-400"> / {formatScore(reviewMax)}</span>}
            </InfoRow>
            {review.submitted_at && <InfoRow label="Илгээсэн">{formatDateTime(review.submitted_at)}</InfoRow>}
          </dl>
        )}
      </CardBody>
    </Card>
  )
}

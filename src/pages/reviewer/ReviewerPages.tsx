import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Save, Send } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Notice,
  PageHeader,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui'
import { RecordStatusBadge } from '@/components/StatusBadge'
import { InspectionList, ScoreSummaryCard, TopicDetailsCard } from '@/components/thesis'
import { useToast } from '@/components/toast'
import { fetchProjectBundle, saveReview, THESIS_WITH_PEOPLE, type ReviewDraft } from '@/lib/api'
import { supabase, unwrap } from '@/lib/supabase'
import type { ReviewerAssignment, ReviewerReview, ThesisWithPeople } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { errorMessage, formatDate, formatDateTime, formatScore, todayISO } from '@/lib/utils'

type AssignmentRow = ReviewerAssignment & { project: ThesisWithPeople | null; reviewer_reviews: ReviewerReview | ReviewerReview[] | null }

const firstReview = (r: AssignmentRow['reviewer_reviews']) => (Array.isArray(r) ? r[0] : r) ?? null

export function ReviewerDashboard() {
  const me = useProfile()
  const { data, loading, error, reload } = useAsync(async () => {
    return unwrap(
      await supabase
        .from('reviewer_assignments')
        .select(`*, project:thesis_projects(${THESIS_WITH_PEOPLE}), reviewer_reviews(*)`)
        .eq('reviewer_id', me.id)
        .order('due_date', { ascending: true, nullsFirst: false }),
    ) as AssignmentRow[]
  }, [me.id])

  if (loading && !data) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />

  const today = todayISO()
  const list = data ?? []
  const done = list.filter((a) => firstReview(a.reviewer_reviews)?.status === 'submitted').length

  return (
    <>
      <PageHeader
        title="Шүүмжлэх диплом"
        description={`Танд хуваарилагдсан ${list.length} дипломоос ${done} шүүмж илгээгдсэн.`}
      />
      <Card>
        {list.length === 0 ? (
          <EmptyState title="Танд хуваарилагдсан диплом алга" description="Тэнхим шүүмжлэгч хуваарилсны дараа энд харагдана." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Оюутан</Th>
                <Th>Сэдэв</Th>
                <Th>Удирдагч</Th>
                <Th>Хугацаа</Th>
                <Th>Төлөв</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.map((a) => {
                const review = firstReview(a.reviewer_reviews)
                const overdue = a.due_date && a.due_date < today && review?.status !== 'submitted'
                return (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <Td className="font-medium text-slate-900">{a.project?.student?.full_name}</Td>
                    <Td className="max-w-sm">
                      <span className="line-clamp-2 text-slate-700">{a.project?.title}</span>
                    </Td>
                    <Td className="text-slate-600">{a.project?.supervisor?.full_name ?? '—'}</Td>
                    <Td className={overdue ? 'font-medium text-red-700' : 'text-slate-600'}>{formatDate(a.due_date)}</Td>
                    <Td>
                      <RecordStatusBadge status={review?.status} />
                    </Td>
                    <Td className="text-right">
                      <Link to={`/review/${a.id}`} className="inline-flex h-8 items-center rounded-md bg-navy-900 px-3 text-sm font-medium text-white hover:bg-navy-800">
                        {review?.status === 'submitted' ? 'Харах' : review ? 'Үргэлжлүүлэх' : 'Шүүмж бичих'}
                      </Link>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}

const REVIEW_FIELDS: { key: Exclude<keyof ReviewDraft, 'score'>; label: string; hint: string; required?: boolean }[] = [
  { key: 'significance', label: 'Сэдвийн шинэлэг тал, ач холбогдол', hint: 'Сэдвийн үнэ цэнэ, ач холбогдол, түүний үндэслэлд үнэлгээ өгнө.' },
  {
    key: 'analysis',
    label: 'Бүлэг бүрийн агуулгын шинжилгээ',
    hint: 'Асуудлын шинжилгээ, шаардлага, загварчлал, архитектур, өгөгдлийн сан, орц/гарцын зохиомж, прототип, бичиг баримтын чанарыг үнэлнэ.',
  },
  { key: 'weaknesses', label: 'Анхааруулга', hint: 'Дипломын төсөл ба бүтээгдэхүүний хамгийн чухал дутагдал, сул тал.' },
  { key: 'conclusion', label: 'Дүгнэлт', hint: 'Шаардлага хангаж байгаа эсэх, хамгаалалтад оруулах саналаа бичнэ.', required: true },
]

export function ReviewFormPage() {
  const { assignmentId = '' } = useParams()
  const me = useProfile()
  const toast = useToast()
  const navigate = useNavigate()
  const { data, loading, error, reload } = useAsync(async () => {
    const a = unwrap(await supabase.from('reviewer_assignments').select('*').eq('id', assignmentId).maybeSingle()) as ReviewerAssignment | null
    if (!a) return null
    return fetchProjectBundle(a.project_id)
  }, [assignmentId])

  const [form, setForm] = useState<Record<string, string>>({ significance: '', analysis: '', weaknesses: '', conclusion: '', score: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<'draft' | 'submitted' | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    const r = data?.review
    setForm({
      significance: r?.significance ?? '',
      analysis: r?.analysis ?? '',
      weaknesses: r?.weaknesses ?? '',
      conclusion: r?.conclusion ?? '',
      score: r?.score === null || r?.score === undefined ? '' : String(r.score),
    })
  }, [data])

  if (loading && !data) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data || !data.assignment) {
    return (
      <Card>
        <EmptyState title="Шүүмжийн хуваарилалт олдсонгүй" description="Энэ дипломыг шүүмжлэх эрх танд байхгүй байж магадгүй." />
      </Card>
    )
  }

  const bundle = data
  const assignment = data.assignment
  const reviewMax = bundle.components.find((c) => c.source === 'review')?.max_score ?? 10
  const isMine = assignment.reviewer_id === me.id
  const submitted = bundle.review?.status === 'submitted'
  const canEdit = (isMine && !submitted) || me.role === 'admin'

  function validate(forSubmit: boolean) {
    const e: Record<string, string> = {}
    const raw = form.score.trim().replace(',', '.')
    if (raw !== '') {
      const n = Number(raw)
      if (Number.isNaN(n) || n < 0 || n > reviewMax) e.score = `0–${formatScore(reviewMax)} хооронд оноо оруулна уу.`
    } else if (forSubmit) e.score = 'Оноо оруулна уу.'
    if (forSubmit && form.conclusion.trim().length < 10) e.conclusion = 'Дүгнэлтээ бичнэ үү.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function save(status: 'draft' | 'submitted') {
    if (!validate(status === 'submitted')) {
      setConfirmOpen(false)
      return
    }
    setSaving(status)
    try {
      const raw = form.score.trim().replace(',', '.')
      await saveReview(
        assignment.id,
        {
          significance: form.significance.trim(),
          analysis: form.analysis.trim(),
          weaknesses: form.weaknesses.trim(),
          conclusion: form.conclusion.trim(),
          score: raw === '' ? null : Number(raw),
        },
        status,
      )
      setConfirmOpen(false)
      if (status === 'submitted') {
        toast.success('Шүүмж амжилттай илгээгдлээ.')
        navigate(me.role === 'admin' ? `/admin/theses/${bundle.project.id}` : '/review')
      } else {
        toast.success('Ноорог хадгалагдлаа.')
        await reload()
      }
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(null)
    }
  }

  return (
    <>
      <Link to="/review" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Шүүмжлэх диплом
      </Link>
      <PageHeader
        title="Дипломын төслийн шүүмж"
        description={`${bundle.project.student?.full_name} · ${bundle.project.title}`}
        actions={<RecordStatusBadge status={bundle.review?.status} />}
      />
      {submitted && (
        <div className="mb-6">
          <Notice tone="green" title="Шүүмж илгээгдсэн">
            {formatDateTime(bundle.review?.submitted_at)}-нд илгээсэн. Засвар шаардлагатай бол тэнхимд хандана уу.
          </Notice>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Шүүмж" description="Тэнхимийн шүүмжийн загвар (Хавсралт №2)-ын дагуу" />
            <CardBody className="space-y-5">
              {REVIEW_FIELDS.map((f) => (
                <Field key={f.key} label={f.label} hint={f.hint} required={f.required} error={errors[f.key]}>
                  {(id) => (
                    <Textarea
                      id={id}
                      rows={f.key === 'analysis' ? 7 : 4}
                      value={form[f.key]}
                      disabled={!canEdit}
                      onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                    />
                  )}
                </Field>
              ))}
              <Field label={`Шүүмжийн оноо (0–${formatScore(reviewMax)})`} required error={errors.score}>
                {(id) => (
                  <Input
                    id={id}
                    inputMode="decimal"
                    className="w-32 tabular"
                    value={form.score}
                    disabled={!canEdit}
                    onChange={(e) => setForm((s) => ({ ...s, score: e.target.value }))}
                  />
                )}
              </Field>
            </CardBody>
            {canEdit && (
              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
                <Button variant="secondary" icon={<Save className="size-4" />} loading={saving === 'draft'} disabled={saving !== null} onClick={() => void save('draft')}>
                  Ноорог хадгалах
                </Button>
                <Button icon={<Send className="size-4" />} disabled={saving !== null} onClick={() => validate(true) && setConfirmOpen(true)}>
                  Шүүмж илгээх
                </Button>
              </div>
            )}
          </Card>
          <TopicDetailsCard bundle={bundle} />
        </div>
        <div className="space-y-6">
          <ScoreSummaryCard bundle={bundle} />
          <InspectionList bundle={bundle} />
        </div>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Шүүмжийг илгээх үү?"
        description="Илгээсний дараа шүүмжийг засах боломжгүй бөгөөд оюутан, удирдагч багшид харагдана."
        confirmLabel="Илгээх"
        loading={saving === 'submitted'}
        onConfirm={() => void save('submitted')}
      />
    </>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Lock, Save, Send } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Button, Card, CardBody, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Input, LoadingState, Notice, PageHeader, ProgressBar, Textarea } from '@/components/ui'
import { RecordStatusBadge } from '@/components/StatusBadge'
import { useToast } from '@/components/toast'
import { fetchProjectBundle, inspectionMax, saveEvaluation } from '@/lib/api'
import { useAsync } from '@/lib/useAsync'
import { errorMessage, formatDate, formatDateTime, formatScore } from '@/lib/utils'

interface ItemState {
  score: string
  comment: string
}

export function EvaluationFormPage() {
  const { id = '', inspectionId = '' } = useParams()
  const me = useProfile()
  const toast = useToast()
  const navigate = useNavigate()
  const { data: bundle, loading, error, reload } = useAsync(() => fetchProjectBundle(id), [id])
  const [items, setItems] = useState<Record<string, ItemState>>({})
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState<'draft' | 'submitted' | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const inspection = bundle?.inspections.find((i) => i.id === inspectionId)
  const evaluation = bundle?.evaluations.find((e) => e.inspection_id === inspectionId)

  useEffect(() => {
    if (!inspection) return
    setItems(
      Object.fromEntries(
        inspection.inspection_criteria.map((c) => {
          const it = evaluation?.inspection_evaluation_items?.find((x) => x.criterion_id === c.id)
          return [c.id, { score: it ? String(it.score) : '', comment: it?.comment ?? '' }]
        }),
      ),
    )
    setFeedback(evaluation?.feedback ?? '')
  }, [inspection, evaluation])

  const total = useMemo(
    () => Object.values(items).reduce((s, v) => s + (v.score.trim() === '' || Number.isNaN(Number(v.score.replace(',', '.'))) ? 0 : Number(v.score.replace(',', '.'))), 0),
    [items],
  )

  if (loading && !bundle) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!bundle || !inspection) {
    return (
      <Card>
        <EmptyState title="Үзлэг эсвэл дипломын ажил олдсонгүй" description="Энэ оюутны үнэлгээг харах эрх танд байхгүй байж магадгүй." />
      </Card>
    )
  }

  const isSupervisor = bundle.project.supervisor_id === me.id
  const isAdmin = me.role === 'admin'
  const canEdit = (isSupervisor && inspection.is_open) || isAdmin
  const max = inspectionMax(inspection)
  const backTo = isAdmin ? `/admin/theses/${id}` : `/teacher/theses/${id}`

  function validate(forSubmit: boolean) {
    const e: Record<string, string> = {}
    for (const c of inspection!.inspection_criteria) {
      const raw = items[c.id]?.score.trim().replace(',', '.') ?? ''
      if (raw === '') {
        if (forSubmit) e[c.id] = 'Оноо оруулна уу.'
        continue
      }
      const n = Number(raw)
      if (Number.isNaN(n)) e[c.id] = 'Тоо оруулна уу.'
      else if (n < 0) e[c.id] = 'Оноо 0-ээс багагүй байна.'
      else if (n > c.max_score) e[c.id] = `Дээд оноо ${formatScore(c.max_score)}.`
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function save(status: 'draft' | 'submitted') {
    if (!validate(status === 'submitted')) {
      setConfirmOpen(false)
      toast.error('Оноог шалгана уу.')
      return
    }
    setSaving(status)
    try {
      await saveEvaluation(
        bundle!.project.id,
        inspection!.id,
        feedback.trim(),
        status,
        inspection!.inspection_criteria.map((c) => {
          const raw = items[c.id]?.score.trim().replace(',', '.') ?? ''
          return { criterion_id: c.id, score: raw === '' ? null : Number(raw), comment: items[c.id]?.comment.trim() ?? '' }
        }),
      )
      setConfirmOpen(false)
      if (status === 'submitted') {
        toast.success(`Үнэлгээ илгээгдлээ (${inspection!.name}). Оюутанд харагдана.`)
        navigate(backTo)
      } else {
        toast.success('Ноорог хадгалагдлаа. Оюутанд харагдахгүй.')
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
      <Link to={backTo} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> {bundle.project.student?.full_name}
      </Link>
      <PageHeader
        title={`Үнэлгээ: ${inspection.name}`}
        description={`${bundle.project.student?.full_name} · ${bundle.project.title}`}
        actions={<RecordStatusBadge status={evaluation?.status} />}
      />

      {!inspection.is_open && (
        <div className="mb-6">
          <Notice tone="amber" title="Үзлэг хаагдсан">
            <span className="inline-flex items-center gap-1">
              <Lock className="size-3.5" /> Тэнхим энэ үзлэгийг хаасан тул оноо засах боломжгүй.
              {isAdmin && ' Та администратор тул засах боломжтой.'}
            </span>
          </Notice>
        </div>
      )}
      {evaluation?.status === 'submitted' && canEdit && (
        <div className="mb-6">
          <Notice tone="blue">
            Энэ үнэлгээ {formatDateTime(evaluation.evaluated_at)}-нд илгээгдсэн. Үзлэг нээлттэй байх хугацаанд засах боломжтой.
          </Notice>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card>
          <CardHeader title="Шалгуур тус бүрийн оноо" description={inspection.description} />
          <CardBody className="space-y-5">
            {inspection.inspection_criteria.map((c, idx) => (
              <div key={c.id} className="grid gap-3 border-b border-slate-100 pb-5 last:border-0 last:pb-0 sm:grid-cols-[1fr_120px]">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {idx + 1}. {c.name}
                  </p>
                  <Textarea
                    className="mt-2"
                    rows={2}
                    placeholder="Шалгуурын тайлбар (заавал биш)"
                    aria-label={`${c.name} тайлбар`}
                    value={items[c.id]?.comment ?? ''}
                    disabled={!canEdit}
                    onChange={(e) => setItems((s) => ({ ...s, [c.id]: { ...s[c.id], comment: e.target.value } }))}
                  />
                </div>
                <Field label={`Оноо (0–${formatScore(c.max_score)})`} error={errors[c.id]}>
                  {(fid) => (
                    <Input
                      id={fid}
                      inputMode="decimal"
                      className="tabular text-right text-base"
                      value={items[c.id]?.score ?? ''}
                      disabled={!canEdit}
                      aria-invalid={!!errors[c.id]}
                      onChange={(e) => {
                        setItems((s) => ({ ...s, [c.id]: { ...s[c.id], score: e.target.value } }))
                        if (errors[c.id]) setErrors((x) => ({ ...x, [c.id]: '' }))
                      }}
                      placeholder="—"
                    />
                  )}
                </Field>
              </div>
            ))}
            <Field label="Ерөнхий тайлбар, зөвлөмж" hint="Оюутанд харагдана. Сайжруулах зүйлсийг тодорхой бичнэ үү.">
              {(fid) => <Textarea id={fid} rows={4} value={feedback} disabled={!canEdit} onChange={(e) => setFeedback(e.target.value)} />}
            </Field>
          </CardBody>
          {canEdit && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
              <Button variant="secondary" icon={<Save className="size-4" />} loading={saving === 'draft'} disabled={saving !== null} onClick={() => void save('draft')}>
                Ноорог хадгалах
              </Button>
              <Button icon={<Send className="size-4" />} disabled={saving !== null} onClick={() => validate(true) && setConfirmOpen(true)}>
                Үнэлгээ илгээх
              </Button>
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card className="lg:sticky lg:top-20">
            <CardHeader title="Нийт оноо" description="Автоматаар тооцоологдоно" />
            <CardBody>
              <p className="text-3xl font-semibold tabular text-slate-900">
                {formatScore(Math.round(total * 100) / 100)}
                <span className="text-lg font-normal text-slate-400"> / {formatScore(max)}</span>
              </p>
              <ProgressBar value={total} max={max} className="mt-3" tone={total > max ? 'red' : 'navy'} />
              <dl className="mt-4 space-y-1 text-sm text-slate-600">
                <div className="flex justify-between">
                  <dt>Хугацаа</dt>
                  <dd>{formatDate(inspection.due_date)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Үнэлэгч</dt>
                  <dd>{evaluation?.evaluator?.full_name ?? me.full_name}</dd>
                </div>
                {evaluation?.evaluated_at && (
                  <div className="flex justify-between">
                    <dt>Илгээсэн</dt>
                    <dd>{formatDate(evaluation.evaluated_at)}</dd>
                  </div>
                )}
              </dl>
            </CardBody>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Үнэлгээг илгээх үү?"
        description={
          <>
            Оюутан: {bundle.project.student?.full_name}. {inspection.name} —{' '}
            <strong>
              {formatScore(Math.round(total * 100) / 100)} / {formatScore(max)}
            </strong>{' '}
            оноо. Илгээсний дараа оноо, тайлбар оюутанд харагдана.
          </>
        }
        confirmLabel="Илгээх"
        loading={saving === 'submitted'}
        onConfirm={() => void save('submitted')}
      />
    </>
  )
}

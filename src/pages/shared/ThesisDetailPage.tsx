import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, MessageSquareText, Save, UserCheck, UserRoundSearch } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Input, LoadingState, PageHeader } from '@/components/ui'
import { InspectionList, PeopleCard, ReviewCard, ScoreSummaryCard, TopicDetailsCard } from '@/components/thesis'
import { useToast } from '@/components/toast'
import { fetchProfiles, fetchProjectBundle, saveComponentScore, type ProjectBundle } from '@/lib/api'
import type { Profile } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { errorMessage, formatScore } from '@/lib/utils'
import { ReviewerDialog, SupervisorDialog } from '../admin/AssignDialogs'

/** Урьдчилсан / жинхэнэ хамгаалалтын оноог админ гараар оруулна */
function ComponentScoresCard({ bundle, onSaved }: { bundle: ProjectBundle; onSaved: () => void }) {
  const toast = useToast()
  const manual = bundle.components.filter((c) => c.source === 'manual')
  const initial = useMemo(
    () =>
      Object.fromEntries(
        manual.map((c) => {
          const cs = bundle.componentScores.find((x) => x.component_id === c.id)
          return [c.id, { score: cs ? String(cs.score) : '', comment: cs?.comment ?? '' }]
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bundle],
  )
  const [values, setValues] = useState<Record<string, { score: string; comment: string }>>(initial)
  const [saving, setSaving] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  if (manual.length === 0) return null

  async function save(componentId: string, max: number) {
    const v = values[componentId]
    const raw = v.score.trim()
    const score = raw === '' ? null : Number(raw.replace(',', '.'))
    if (score !== null && (Number.isNaN(score) || score < 0 || score > max)) {
      setErrors((e) => ({ ...e, [componentId]: `0–${formatScore(max)} хооронд оноо оруулна уу.` }))
      return
    }
    setErrors((e) => ({ ...e, [componentId]: '' }))
    setSaving(componentId)
    try {
      await saveComponentScore(bundle.project.id, componentId, score, v.comment.trim())
      toast.success('Оноо хадгалагдлаа.')
      onSaved()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(null)
    }
  }

  return (
    <Card>
      <CardHeader title="Хамгаалалтын оноо" description="Урьдчилсан болон жинхэнэ хамгаалалтын комиссын оноог бүртгэнэ" />
      <CardBody className="space-y-4">
        {manual.map((c) => (
          <div key={c.id} className="space-y-2">
            <label className="block text-sm font-medium text-slate-800" htmlFor={`cs-${c.id}`}>
              {c.name} <span className="font-normal text-slate-400">(дээд {formatScore(c.max_score)})</span>
            </label>
            <div className="flex gap-2">
              <Input
                id={`cs-${c.id}`}
                inputMode="decimal"
                className="w-24 tabular"
                value={values[c.id]?.score ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [c.id]: { ...v[c.id], score: e.target.value } }))}
                placeholder="—"
              />
              <Input
                aria-label={`${c.name} тайлбар`}
                value={values[c.id]?.comment ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [c.id]: { ...v[c.id], comment: e.target.value } }))}
                placeholder="Тайлбар"
              />
              <Button variant="secondary" size="md" loading={saving === c.id} onClick={() => void save(c.id, c.max_score)} aria-label={`${c.name} хадгалах`}>
                <Save className="size-4" />
              </Button>
            </div>
            {errors[c.id] && <p className="text-xs text-red-700">{errors[c.id]}</p>}
          </div>
        ))}
        <p className="text-xs text-slate-500">Оноог устгахын тулд талбарыг хоосолж хадгална.</p>
      </CardBody>
    </Card>
  )
}

export function ThesisDetailPage() {
  const { id = '' } = useParams()
  const profile = useProfile()
  const isAdmin = profile.role === 'admin'
  const { data: bundle, loading, error, reload } = useAsync(() => fetchProjectBundle(id), [id])
  const people = useAsync<Profile[]>(() => (isAdmin ? fetchProfiles(['teacher', 'reviewer']) : Promise.resolve([])), [isAdmin])
  const [supOpen, setSupOpen] = useState(false)
  const [revOpen, setRevOpen] = useState(false)

  const backTo = isAdmin ? '/admin/theses' : profile.role === 'teacher' && bundle?.project.supervisor_id === profile.id ? '/teacher/students' : '/review'

  if (loading && !bundle) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!bundle) {
    return (
      <Card>
        <EmptyState title="Дипломын ажил олдсонгүй" description="Энэ дипломыг харах эрх танд байхгүй эсвэл устгагдсан байна." />
      </Card>
    )
  }

  const isSupervisor = bundle.project.supervisor_id === profile.id
  const isReviewer = bundle.assignment?.reviewer_id === profile.id
  const teachers = (people.data ?? []).filter((p) => p.role === 'teacher')

  return (
    <>
      <Link to={backTo} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Буцах
      </Link>
      <PageHeader
        title={bundle.project.student?.full_name ?? 'Дипломын ажил'}
        description={bundle.project.title}
        actions={
          <>
            {isAdmin && bundle.project.status === 'approved' && (
              <>
                <Button variant="secondary" icon={<UserCheck className="size-4" />} onClick={() => setSupOpen(true)}>
                  Удирдагч
                </Button>
                <Button variant="secondary" icon={<UserRoundSearch className="size-4" />} onClick={() => setRevOpen(true)}>
                  Шүүмжлэгч
                </Button>
              </>
            )}
            {isReviewer && bundle.assignment && (
              <Link
                to={`/review/${bundle.assignment.id}`}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-900 px-4 text-sm font-medium text-white hover:bg-navy-800"
              >
                <MessageSquareText className="size-4" /> Шүүмж бичих
              </Link>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {bundle.project.status === 'approved' && (
            <InspectionList
              bundle={bundle}
              showDrafts={isAdmin || isSupervisor}
              evaluateHref={isSupervisor || isAdmin ? (iid) => `/teacher/theses/${bundle.project.id}/inspections/${iid}` : undefined}
            />
          )}
          {bundle.project.status === 'approved' && <ReviewCard bundle={bundle} showDraft={isAdmin || isReviewer} />}
          <TopicDetailsCard bundle={bundle} />
        </div>
        <div className="space-y-6">
          <ScoreSummaryCard bundle={bundle} />
          {isAdmin && bundle.project.status === 'approved' && <ComponentScoresCard bundle={bundle} onSaved={() => void reload()} />}
          <PeopleCard bundle={bundle} />
        </div>
      </div>

      {isAdmin && (
        <>
          <SupervisorDialog
            thesis={supOpen ? bundle.project : null}
            teachers={teachers}
            onClose={() => setSupOpen(false)}
            onSaved={() => void reload()}
          />
          <ReviewerDialog
            thesis={revOpen ? bundle.project : null}
            currentReviewerId={bundle.assignment?.reviewer_id ?? null}
            currentDueDate={bundle.assignment?.due_date ?? null}
            candidates={people.data ?? []}
            onClose={() => setRevOpen(false)}
            onSaved={() => void reload()}
          />
        </>
      )}
    </>
  )
}

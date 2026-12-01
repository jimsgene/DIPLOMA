import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, ChevronUp, PencilLine, X } from 'lucide-react'
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Field, InfoRow, LoadingState, PageHeader, Select, Textarea } from '@/components/ui'
import { TopicStatusBadge } from '@/components/StatusBadge'
import { useToast } from '@/components/toast'
import { decideTopic, fetchTheses } from '@/lib/api'
import { THESIS_FIELDS, THESIS_TYPE_LABEL, TOPIC_STATUS_LABEL } from '@/lib/labels'
import type { ThesisWithPeople, TopicDecision, TopicStatus } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { errorMessage, formatDateTime } from '@/lib/utils'

const DECISION_UI: Record<TopicDecision, { title: string; button: string; variant: 'success' | 'danger' | 'primary' }> = {
  approved: { title: 'Сэдвийг батлах', button: 'Батлах', variant: 'success' },
  revision_requested: { title: 'Засвар хүсэх', button: 'Засвар хүсэх', variant: 'primary' },
  rejected: { title: 'Сэдвийг татгалзах', button: 'Татгалзах', variant: 'danger' },
}

export function TopicReviewPage() {
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(fetchTheses, [])
  const [filter, setFilter] = useState<TopicStatus | 'all'>('submitted')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [action, setAction] = useState<{ thesis: ThesisWithPeople; decision: TopicDecision } | null>(null)
  const [comment, setComment] = useState('')
  const [commentError, setCommentError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const list = useMemo(() => {
    const rows = (data ?? []).filter((t) => filter === 'all' || t.status === filter)
    return rows.sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? ''))
  }, [data, filter])

  if (loading && !data) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />

  const counts = (data ?? []).reduce<Record<string, number>>((acc, t) => ((acc[t.status] = (acc[t.status] ?? 0) + 1), acc), {})

  function open(thesis: ThesisWithPeople, decision: TopicDecision) {
    setAction({ thesis, decision })
    setComment('')
    setCommentError(null)
  }

  async function confirm() {
    if (!action) return
    if (action.decision !== 'approved' && comment.trim().length < 5) {
      setCommentError('Оюутанд ойлгомжтой байхаар шалтгаан, засах зүйлээ бичнэ үү.')
      return
    }
    setSaving(true)
    try {
      await decideTopic(action.thesis.id, action.decision, comment.trim())
      toast.success(`“${action.thesis.title}” сэдэвт шийдвэр бүртгэгдлээ.`)
      setAction(null)
      await reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Сэдэв батлах"
        description="Оюутнуудын илгээсэн сэдвийг хянаж батлах, засвар хүсэх эсвэл татгалзана."
        actions={
          <Select value={filter} onChange={(e) => setFilter(e.target.value as TopicStatus | 'all')} aria-label="Төлөвөөр шүүх" className="w-56">
            <option value="submitted">Хүлээгдэж буй ({counts.submitted ?? 0})</option>
            <option value="revision_requested">Засвар хүссэн ({counts.revision_requested ?? 0})</option>
            <option value="approved">Батлагдсан ({counts.approved ?? 0})</option>
            <option value="rejected">Татгалзсан ({counts.rejected ?? 0})</option>
            <option value="all">Бүгд ({data?.length ?? 0})</option>
          </Select>
        }
      />

      {list.length === 0 ? (
        <Card>
          <EmptyState title={filter === 'submitted' ? 'Батлуулахаар хүлээгдэж буй сэдэв алга' : 'Сэдэв олдсонгүй'} />
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map((t) => {
            const isOpen = expanded === t.id
            return (
              <Card key={t.id}>
                <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setExpanded(isOpen ? null : t.id)} aria-expanded={isOpen}>
                    <div className="flex flex-wrap items-center gap-2">
                      <TopicStatusBadge status={t.status} />
                      <Badge tone="slate">{THESIS_TYPE_LABEL[t.thesis_type]}</Badge>
                    </div>
                    <p className="mt-2 font-semibold text-slate-900">{t.title}</p>
                    <p className="mt-0.5 text-sm text-slate-500">
                      {t.student?.full_name} · {t.student?.student_code ?? '—'} · илгээсэн {formatDateTime(t.submitted_at)}
                    </p>
                    <span className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-600">
                      {isOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                      {isOpen ? 'Хураах' : 'Дэлгэрэнгүй харах'}
                    </span>
                  </button>
                  {t.status === 'submitted' ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="success" icon={<Check className="size-4" />} onClick={() => open(t, 'approved')}>
                        Батлах
                      </Button>
                      <Button size="sm" variant="secondary" icon={<PencilLine className="size-4" />} onClick={() => open(t, 'revision_requested')}>
                        Засвар хүсэх
                      </Button>
                      <Button size="sm" variant="danger" icon={<X className="size-4" />} onClick={() => open(t, 'rejected')}>
                        Татгалзах
                      </Button>
                    </div>
                  ) : (
                    <Link to={`/admin/theses/${t.id}`} className="text-sm font-medium text-brand-600 hover:underline">
                      Дипломын хуудас
                    </Link>
                  )}
                </div>
                {isOpen && (
                  <dl className="divide-y divide-slate-100 border-t border-slate-100 px-5 py-2">
                    {t.organization && <InfoRow label="Захиалагч байгууллага">{t.organization}</InfoRow>}
                    {THESIS_FIELDS.map((f) => (
                      <InfoRow key={f.key} label={f.label}>
                        {t[f.key] || <span className="text-slate-400">Бөглөөгүй</span>}
                      </InfoRow>
                    ))}
                    {t.admin_comment && <InfoRow label="Өмнөх тайлбар">{t.admin_comment}</InfoRow>}
                  </dl>
                )}
              </Card>
            )
          })}
        </div>
      )}

      <Dialog
        open={!!action}
        onClose={() => !saving && setAction(null)}
        title={action ? DECISION_UI[action.decision].title : ''}
        description={action?.thesis.title}
        footer={
          action && (
            <>
              <Button variant="secondary" onClick={() => setAction(null)} disabled={saving}>
                Болих
              </Button>
              <Button variant={DECISION_UI[action.decision].variant} loading={saving} onClick={() => void confirm()}>
                {DECISION_UI[action.decision].button}
              </Button>
            </>
          )
        }
      >
        {action && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              Оюутан: <span className="font-medium text-slate-900">{action.thesis.student?.full_name}</span>. Шийдвэрийн дараа төлөв “
              {TOPIC_STATUS_LABEL[action.decision as TopicStatus]}” болно.
            </p>
            <Field
              label={action.decision === 'approved' ? 'Тайлбар (заавал биш)' : 'Тайлбар'}
              required={action.decision !== 'approved'}
              error={commentError}
              hint="Оюутанд энэ тайлбар харагдана."
            >
              {(id) => <Textarea id={id} rows={4} value={comment} onChange={(e) => setComment(e.target.value)} />}
            </Field>
          </div>
        )}
      </Dialog>
    </>
  )
}

// Шүүмж: шүүмжлэгчийн жагсаалт ба шүүмжийн маягт (тэнхимийн шүүмжийн загварын бүтэцтэй)
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileText, GraduationCap, Lock, Send } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingState, Notice, PageHeader, Table, Td, Textarea, Th } from '@/components/ui'
import { api } from '@/lib/http'
import { dueLabel, useMeta } from '@/lib/meta'
import { useAsync } from '@/lib/useAsync'
import { errorMessage, formatScore } from '@/lib/utils'

interface ReviewRow {
  project_id: number
  status: 'draft' | 'submitted'
  due_date: string | null
  score_percent: number | null
  title: string
  thesis_type_name: string
  reviewer_name: string
  advisor_name: string | null
  members: string | null
}

interface Review {
  project_id: number
  reviewer_id: number
  reviewer_name: string
  status: 'draft' | 'submitted'
  due_date: string | null
  significance: string
  analysis: string
  weaknesses: string
  conclusion: string
  score_percent: number | null
}

export function ReviewsPage() {
  const { data, loading, error, reload } = useAsync(() => api<{ reviews: ReviewRow[] }>('/reviews').then((r) => r.reviews), [])
  return (
    <>
      <PageHeader eyebrow="Шүүмж" title="Дипломын ажлын шүүмж" description="Хуваарилагдсан дипломын ажлыг уншиж, ач холбогдол, дүн шинжилгээ, сул тал, дүгнэлт болон үнэлгээгээ оруулна." />
      <Card>
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : !data?.length ? (
          <EmptyState icon={<GraduationCap className="size-5" />} title="Хуваарилагдсан шүүмж алга" description="Тэнхим шүүмжлэгч хуваарилахад энд гарч ирнэ." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Сэдэв</Th>
                <Th>Оюутан</Th>
                <Th>Шүүмжлэгч</Th>
                <Th>Хугацаа</Th>
                <Th className="text-right">Үнэлгээ</Th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.project_id} className="group hover:bg-paper">
                  <Td className="max-w-[360px]">
                    <Link to={`/reviews/${r.project_id}`} className="line-clamp-2 font-medium text-slate-900 group-hover:text-brand-700">
                      {r.title}
                    </Link>
                    <p className="text-xs text-slate-500">{r.thesis_type_name}</p>
                  </Td>
                  <Td className="text-[13px] text-slate-700">{r.members}</Td>
                  <Td className="text-[13px] text-slate-700">{r.reviewer_name}</Td>
                  <Td>
                    {r.status === 'submitted' ? <Badge tone="green" dot>Илгээсэн</Badge> : <Badge tone="amber" dot>{dueLabel(r.due_date)}</Badge>}
                  </Td>
                  <Td className="text-right font-display font-semibold tabular">{r.score_percent !== null ? `${formatScore(r.score_percent)}%` : '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}

const SECTIONS: { key: 'significance' | 'analysis' | 'weaknesses' | 'conclusion'; label: string; hint: string }[] = [
  { key: 'significance', label: '1. Сэдвийн ач холбогдол, шинэлэг тал', hint: 'Судалгааны асуудал, практик ач холбогдол' },
  { key: 'analysis', label: '2. Ажлын агуулга, дүн шинжилгээ', hint: 'Шинжилгээ, зохиомж, хэрэгжүүлэлтийн чанар' },
  { key: 'weaknesses', label: '3. Дутагдал, сул тал, зөвлөмж', hint: 'Засварлах шаардлагатай зүйлс' },
  { key: 'conclusion', label: '4. Дүгнэлт', hint: 'Хамгаалалтад оруулах эсэх тухай санал' },
]

export function ReviewFormPage() {
  const { projectId } = useParams()
  const me = useProfile()
  const toast = useToast()
  const { meta } = useMeta()
  const { data, loading, error, reload } = useAsync(() => api<{ review: Review | null }>(`/projects/${projectId}/review`).then((r) => r.review), [projectId])
  const project = useAsync(() => api<{ project: { title: string; members: { full_name: string }[]; advisor_name: string | null } }>(`/projects/${projectId}`).then((r) => r.project), [projectId])
  const [form, setForm] = useState<Partial<Review> | null>(null)
  const [saving, setSaving] = useState<'draft' | 'submit' | null>(null)

  if ((loading && data === undefined) || (project.loading && !project.data)) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Notice tone="amber">Энэ төсөлд шүүмжлэгч хуваарилаагүй байна.</Notice>
  const v = { ...data, ...form }
  const mine = data.reviewer_id === me.id || me.role === 'secretary'
  const locked = !mine || (data.status === 'submitted' && me.role !== 'secretary')
  const pre = meta?.milestones.find((m) => m.code === 'final_defense') ?? meta?.milestones.find((m) => m.code === 'pre_defense')

  async function save(submit: boolean) {
    setSaving(submit ? 'submit' : 'draft')
    try {
      await api(`/projects/${projectId}/review`, {
        method: 'PUT',
        body: {
          significance: v.significance,
          analysis: v.analysis,
          weaknesses: v.weaknesses,
          conclusion: v.conclusion,
          score_percent: v.score_percent === null || v.score_percent === undefined || (v.score_percent as unknown) === '' ? null : Number(v.score_percent),
          submit,
        },
      })
      toast.success(submit ? 'Шүүмж илгээгдлээ.' : 'Ноорог хадгалагдлаа.')
      setForm(null)
      await reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(null)
    }
  }

  return (
    <>
      <Link to="/reviews" className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-navy-900">
        <ArrowLeft className="size-4" /> Шүүмжүүд
      </Link>
      <PageHeader
        eyebrow="Шүүмж"
        title={project.data?.title ?? ''}
        description={`${project.data?.members.map((m) => m.full_name).join(', ') ?? ''} · удирдагч ${project.data?.advisor_name ?? '—'}`}
        actions={
          pre && (
            <Link to={`/work/${projectId}/${pre.id}`} className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-medium text-slate-800 ring-1 ring-line ring-inset hover:bg-paper">
              <FileText className="size-4" /> Дипломын материал
            </Link>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card>
          <CardBody className="space-y-5 pt-6">
            {SECTIONS.map((s) => (
              <Field key={s.key} label={s.label} hint={s.hint}>
                {(id) => <Textarea id={id} rows={5} value={v[s.key]} disabled={locked} onChange={(e) => setForm({ ...form, [s.key]: e.target.value })} />}
              </Field>
            ))}
          </CardBody>
        </Card>
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader eyebrow="Үнэлгээ" title="Шүүмжлэгчийн оноо" />
            <CardBody className="space-y-4">
              <Field label="Хувь (0–100)" hint="Шүүмжийн оноо = хувь × шүүмжийн дээд оноо">
                {(id) => (
                  <Input
                    id={id}
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={v.score_percent ?? ''}
                    disabled={locked}
                    onChange={(e) => setForm({ ...form, score_percent: e.target.value === '' ? null : Number(e.target.value) })}
                    className="font-display text-lg font-semibold"
                  />
                )}
              </Field>
              {data.status === 'submitted' && <Badge tone="green" dot>Илгээсэн</Badge>}
              {locked ? (
                <p className="flex items-center gap-2 text-xs text-slate-500">
                  <Lock className="size-3.5" /> {mine ? 'Илгээсэн шүүмжийг засах боломжгүй.' : 'Зөвхөн шүүмжлэгч бөглөнө.'}
                </p>
              ) : (
                <div className="grid gap-2">
                  <Button variant="secondary" onClick={() => void save(false)} loading={saving === 'draft'}>
                    Ноорог хадгалах
                  </Button>
                  <Button onClick={() => void save(true)} loading={saving === 'submit'} disabled={!v.conclusion?.trim() || v.score_percent === null || v.score_percent === undefined} icon={<Send className="size-4" />}>
                    Шүүмж илгээх
                  </Button>
                  <p className="text-center text-[11px] text-slate-400">Илгээхэд дүгнэлт, хувь заавал байна.</p>
                </div>
              )}
            </CardBody>
          </Card>
        </aside>
      </div>
    </>
  )
}

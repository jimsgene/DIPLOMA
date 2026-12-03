// Нэг төслийн нэг үзлэг: оюутан материал илгээнэ, AI нийцлийг шалгана, багш feedback ба рубрикийн оноо өгнө.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarClock, Download, Eye, History, Lock, Send, Sparkles, Users2 } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  ErrorState,
  LoadingState,
  Notice,
  ScoreRing,
  Textarea,
} from '@/components/ui'
import { AiReport, CommentThread, FileChip, FileDropzone } from '@/components/workflow'
import { api, fetchFileUrl } from '@/lib/http'
import { dueLabel, daysUntil, fileSize, timeAgo, useMeta } from '@/lib/meta'
import type { AiCheck, Submission, WorkPageData } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage, formatDateTime, formatScore } from '@/lib/utils'

function FilePreview({ submission, onClose }: { submission: Submission | null; onClose: () => void }) {
  const [state, setState] = useState<{ url?: string; error?: string }>({})
  useEffect(() => {
    if (!submission) return
    let url: string | undefined
    setState({})
    fetchFileUrl(`/submissions/${submission.id}/file`)
      .then((r) => {
        url = r.url
        setState({ url: r.url })
      })
      .catch((e) => setState({ error: errorMessage(e) }))
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [submission])
  const isPdf = submission?.mime_type === 'application/pdf'
  return (
    <Dialog
      open={Boolean(submission)}
      onClose={onClose}
      size="xl"
      title={submission?.file_name ?? ''}
      description={submission ? `${submission.version}-р хувилбар · ${fileSize(submission.size_bytes)} · ${formatDateTime(submission.created_at)}` : undefined}
      footer={
        state.url && (
          <a href={state.url} download={submission?.file_name} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">
            <Download className="size-4" /> Татах
          </a>
        )
      }
    >
      {state.error && <Notice tone="red">{state.error}</Notice>}
      {!state.url && !state.error && <LoadingState label="Файлыг ачаалж байна…" />}
      {state.url && isPdf && <iframe src={state.url} title={submission?.file_name} className="h-[64vh] w-full rounded-xl border border-line" />}
      {state.url && !isPdf && (
        <div className="py-10 text-center text-sm text-slate-600">
          Word, PowerPoint файлыг хөтөч дотор харуулах боломжгүй. «Татах» товчоор нээнэ үү.
        </div>
      )}
    </Dialog>
  )
}

function Rubric({ data, onSaved }: { data: WorkPageData; onSaved: () => void }) {
  const me = useProfile()
  const toast = useToast()
  const mine = data.evaluations.find((e) => e.evaluator_id === me.id)
  // Гүнзгий (Claude) шалгалт амжилттай бол түүний саналыг, үгүй бол скриптийн шалгалтын саналыг ашиглана
  const latestAi = data.submissions[0]?.ai_deep?.status === 'done' ? data.submissions[0].ai_deep : data.submissions[0]?.ai
  const locked = mine?.status === 'submitted' && me.role !== 'secretary'
  const [scores, setScores] = useState<Record<number, string>>(() =>
    Object.fromEntries(data.criteria.map((c) => [c.id, mine?.scores.find((s) => s.criterion_id === c.id)?.score?.toString() ?? ''])),
  )
  const [feedback, setFeedback] = useState(mine?.feedback ?? '')
  const [saving, setSaving] = useState<'draft' | 'submit' | null>(null)
  const max = data.criteria.reduce((s, c) => s + c.max_score, 0)
  const total = data.criteria.reduce((s, c) => s + (Number(scores[c.id]) || 0), 0)
  const invalid = data.criteria.some((c) => scores[c.id] !== '' && (Number(scores[c.id]) < 0 || Number(scores[c.id]) > c.max_score || Number.isNaN(Number(scores[c.id]))))
  const complete = data.criteria.every((c) => scores[c.id] !== '')

  function applyAi() {
    if (!latestAi || latestAi.status !== 'done') return
    setScores((s) => {
      const next = { ...s }
      for (const it of latestAi.items) next[it.criterion_id] = String(Math.round((it.percent / 100) * it.max_score * 4) / 4)
      return next
    })
    toast.success('AI-ийн санал болгосон оноог орууллаа. Шалгаж, шаардлагатай бол засна уу.')
  }

  async function save(submit: boolean) {
    setSaving(submit ? 'submit' : 'draft')
    try {
      await api(`/projects/${data.project.id}/milestones/${data.milestone.id}/evaluation`, {
        method: 'PUT',
        body: {
          feedback,
          submit,
          scores: data.criteria.filter((c) => scores[c.id] !== '').map((c) => ({ criterion_id: c.id, score: Number(scores[c.id]) })),
        },
      })
      toast.success(submit ? 'Үнэлгээ илгээгдэж, оюутанд мэдэгдлээ.' : 'Ноорог хадгалагдлаа.')
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(null)
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-4 border-b border-line bg-muted px-5 py-4">
        <ScoreRing
          value={total}
          max={max || 1}
          size={58}
          stroke={6}
          tone="brand"
          label={<span className="font-display text-sm font-semibold tabular">{formatScore(total)}</span>}
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500">Миний үнэлгээ</p>
          <p className="text-lg font-bold text-black">
            {formatScore(total)} <span className="text-sm font-medium text-slate-500">/ {formatScore(max)}</span>
          </p>
        </div>
        {mine && <Badge tone={mine.status === 'submitted' ? 'green' : 'amber'}>{mine.status === 'submitted' ? 'Илгээсэн' : 'Ноорог'}</Badge>}
      </div>
      <CardBody className="pt-4">
        {latestAi?.status === 'done' && !locked && (
          <button
            type="button"
            onClick={applyAi}
            className="mb-4 flex w-full items-center gap-2 rounded-xl bg-ai-50 px-3 py-2.5 text-left text-[13px] font-medium text-ai-600 ring-1 ring-ai-100 transition hover:bg-ai-100"
          >
            <Sparkles className="size-4" aria-hidden /> AI-ийн санал болгосон оноог бөглөх
          </button>
        )}
        <div className="space-y-3">
          {data.criteria.map((c, i) => {
            const v = scores[c.id]
            const bad = v !== '' && (Number(v) < 0 || Number(v) > c.max_score || Number.isNaN(Number(v)) || Math.round(Number(v) * 2) !== Number(v) * 2)
            return (
              <div key={c.id} className="rounded-xl border border-line p-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-paper text-[11px] font-semibold text-slate-500 ring-1 ring-line">{i + 1}</span>
                  <label htmlFor={`crit-${c.id}`} className="min-w-0 flex-1 text-[13px] leading-snug font-medium text-slate-800">
                    {c.name}
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id={`crit-${c.id}`}
                      type="number"
                      inputMode="decimal"
                      step={0.5}
                      min={0}
                      max={c.max_score}
                      value={v}
                      disabled={locked}
                      aria-invalid={bad}
                      onChange={(e) => setScores((s) => ({ ...s, [c.id]: e.target.value }))}
                      className={cn(
                        'h-9 w-[68px] rounded-lg border bg-white px-2 text-right font-display text-sm font-semibold tabular focus:outline-none focus:ring-4',
                        bad ? 'border-red-400 focus:ring-red-100' : 'border-line focus:border-brand-500 focus:ring-brand-100',
                      )}
                    />
                    <span className="w-10 text-xs text-slate-400">/ {formatScore(c.max_score)}</span>
                  </div>
                </div>
                <div className="mt-2.5 flex gap-1 pl-9">
                  {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                    const val = Math.floor(c.max_score * f * 2) / 2
                    return (
                      <button
                        key={f}
                        type="button"
                        disabled={locked}
                        onClick={() => setScores((s) => ({ ...s, [c.id]: String(val) }))}
                        className={cn(
                          'h-6 flex-1 rounded-md text-[11px] font-medium tabular transition',
                          Number(v) === val && v !== '' ? 'bg-brand-600 text-white' : 'bg-paper text-slate-500 hover:bg-brand-50 hover:text-brand-700',
                        )}
                      >
                        {formatScore(val)}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        <label className="mt-4 block text-[13px] font-medium text-slate-700" htmlFor="feedback">
          Ерөнхий feedback
        </label>
        <Textarea
          id="feedback"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          rows={4}
          disabled={locked}
          className="mt-1.5"
          placeholder="Сайн тал, сайжруулах зүйл, дараагийн үзлэг хүртэл хийх ажил…"
        />
        {locked ? (
          <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
            <Lock className="size-3.5" /> Илгээсэн үнэлгээг засахын тулд нарийн бичигт хандана уу.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => void save(false)} loading={saving === 'draft'} disabled={invalid || saving !== null}>
              Ноорог
            </Button>
            <Button onClick={() => void save(true)} loading={saving === 'submit'} disabled={invalid || !complete || saving !== null} icon={<Send className="size-4" />}>
              Илгээх
            </Button>
          </div>
        )}
        {!complete && !locked && <p className="mt-2 text-center text-[11px] text-slate-400">Илгээхийн өмнө бүх шалгуурт оноо өгнө.</p>}
      </CardBody>
    </Card>
  )
}

export function WorkPage() {
  const { projectId, milestoneId } = useParams()
  return <WorkView projectId={projectId!} milestoneId={milestoneId!} />
}

/**
 * Нэг төслийн нэг үзлэгийн ажил: материал илгээх, AI шалгалт, үнэлгээ.
 * embedded — үзлэгийн timeline эсвэл цонх дотор (буцах холбоосгүй); onChanged — илгээх, үнэлэхэд эцэг хэсгийг шинэчилнэ.
 */
export function WorkView({ projectId, milestoneId, embedded = false, onChanged }: { projectId: string | number; milestoneId: string | number; embedded?: boolean; onChanged?: () => void }) {
  const me = useProfile()
  const toast = useToast()
  const { meta } = useMeta()
  const { data, loading, error, reload: refetch } = useAsync(() => api<WorkPageData>(`/projects/${projectId}/milestones/${milestoneId}`), [projectId, milestoneId])
  const reload = useCallback(async () => {
    await refetch()
    onChanged?.()
  }, [refetch, onChanged])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [uploading, setUploading] = useState(false)
  const [preview, setPreview] = useState<Submission | null>(null)
  const [rerunning, setRerunning] = useState(false)

  const selected = useMemo(() => data?.submissions.find((s) => s.id === selectedId) ?? data?.submissions[0] ?? null, [data, selectedId])
  const aiBusy = data?.submissions.some((s) => [s.ai, s.ai_deep].some((a) => a && (a.status === 'pending' || a.status === 'running')))

  // AI шалгалт дуустал 3 секунд тутам шинэчилнэ
  useEffect(() => {
    if (!aiBusy) return
    const t = setInterval(() => void refetch(), 3000)
    return () => clearInterval(t)
  }, [aiBusy, refetch])

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />

  const { milestone, project, permissions } = data
  const isStudent = me.role === 'student'
  const due = daysUntil(milestone.due_date)
  const evaluations = data.evaluations.filter((e) => e.status === 'submitted')

  async function upload(file: File) {
    if (file.size > 20 * 1024 * 1024) {
      toast.error('Файлын хэмжээ 20 MB-аас хэтэрсэн байна.')
      return
    }
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      if (note.trim()) form.append('note', note.trim())
      const res = await api<{ submission: { id: number; version: number } }>(`/projects/${project.id}/milestones/${milestone.id}/submissions`, { form })
      toast.success(`${res.submission.version}-р хувилбар илгээгдлээ. AI шалгалт эхэллээ.`)
      setNote('')
      setSelectedId(res.submission.id)
      await reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setUploading(false)
    }
  }

  async function rerun(id: number, kind: 'quick' | 'deep' = 'quick') {
    setRerunning(true)
    try {
      await api<{ ai: AiCheck }>(`/submissions/${id}/ai-check`, { method: 'POST', body: { kind } })
      if (kind === 'deep') toast.success('Гүнзгий AI шалгалт эхэллээ. Хэдэн минут болно.')
      await reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setRerunning(false)
    }
  }

  const comments = selected ? data.comments.filter((c) => c.submission_id === selected.id) : []

  return (
    <>
      {!embedded && (
        <Link
          to="/assignments"
          className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-navy-900"
        >
          <ArrowLeft className="size-4" /> {isStudent ? 'Бүх даалгавар' : 'Үзлэгүүд'}
        </Link>
      )}

      <div className="mb-8 flex flex-wrap items-start justify-between gap-6 animate-rise">
        <div className="min-w-0 max-w-3xl">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Badge tone="navy">{milestone.name}</Badge>
            <Badge tone={!milestone.is_open ? 'slate' : due !== null && due < 0 ? 'red' : due !== null && due <= 3 ? 'amber' : 'blue'} dot>
              {milestone.is_open ? dueLabel(milestone.due_date) : 'Хаагдсан'}
            </Badge>
            <span className="text-xs text-slate-500">{project.thesis_type_name}</span>
          </div>
          <h1 className="font-display text-2xl leading-tight font-semibold text-navy-900 sm:text-[28px]">{project.title}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-slate-600">
            <span className="flex items-center gap-2">
              <Users2 className="size-4 text-slate-400" />
              {project.members.map((m) => m.full_name).join(', ')}
            </span>
            {project.advisor_name && <span>Удирдагч: <span className="font-medium text-slate-800">{project.advisor_name}</span></span>}
            {milestone.due_date && (
              <span className="flex items-center gap-1.5">
                <CalendarClock className="size-4 text-slate-400" /> {formatDateTime(`${milestone.due_date}T23:59:00`)}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-2xl border border-line bg-white px-5 py-4 shadow-card">
          <ScoreRing
            value={data.points?.points ?? null}
            max={milestone.max_score}
            size={64}
            stroke={7}
            label={<span className="font-display text-base font-semibold text-navy-900 tabular">{formatScore(data.points?.points)}</span>}
          />
          <div>
            <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Үзлэгийн оноо</p>
            <p className="font-display text-lg font-semibold text-navy-900">
              {formatScore(data.points?.points)} <span className="text-sm text-slate-400">/ {formatScore(milestone.max_score)}</span>
            </p>
            <p className="text-xs text-slate-500">{data.points?.evaluator_count ?? 0} үнэлэгчийн дундаж</p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          {(milestone.instructions || data.criteria.length > 0) && (
            <Card>
              <CardHeader title="Үзлэгийн шаардлага" />
              <CardBody>
                {milestone.instructions && <p className="text-[14px] leading-relaxed whitespace-pre-line text-slate-700">{milestone.instructions}</p>}
                {data.criteria.length > 0 && (
                  <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                    {data.criteria.map((c, i) => (
                      <li key={c.id} className="rounded-xl bg-paper px-3.5 py-3 ring-1 ring-line">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-[13px] font-semibold text-slate-800">
                            <span className="mr-1.5 text-slate-400">{i + 1}.</span>
                            {c.name}
                          </p>
                          <span className="shrink-0 font-display text-xs font-semibold text-brand-700 tabular">{formatScore(c.max_score)}</span>
                        </div>
                        {c.description && <p className="mt-1 text-xs leading-relaxed text-slate-500">{c.description}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader
              title={isStudent ? 'Миний материал' : 'Оюутны илгээсэн материал'}
              description={data.submissions.length ? `${data.submissions.length} хувилбар` : undefined}
            />
            <CardBody className="space-y-4">
              {permissions.can_submit && (
                <div className="space-y-3">
                  <FileDropzone onFile={(f) => void upload(f)} busy={uploading} disabled={uploading} />
                  <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={2}
                    placeholder="Багшид тайлбар (заавал биш): юуг засварласан, юуг анхаарах вэ…"
                    aria-label="Илгээмжийн тайлбар"
                  />
                </div>
              )}
              {isStudent && !permissions.can_submit && (
                <Notice tone="amber" icon={<Lock className="size-4" />}>
                  {project.status !== 'approved' ? 'Сэдэв батлагдсаны дараа материал илгээнэ.' : 'Энэ үзлэгийн материал хүлээн авах хугацаа хаагдсан байна.'}
                </Notice>
              )}
              {data.submissions.length === 0 && !permissions.can_submit && <p className="text-sm text-slate-500">Материал хараахан илгээгдээгүй байна.</p>}
              {data.submissions.length > 0 && (
                <ul className="space-y-2">
                  {data.submissions.map((s, i) => (
                    <li
                      key={s.id}
                      className={cn(
                        'flex flex-wrap items-center gap-3 rounded-2xl border p-2 pr-3 transition-colors',
                        selected?.id === s.id ? 'border-brand-200 bg-brand-50/50' : 'border-line bg-white',
                      )}
                    >
                      <button type="button" onClick={() => setSelectedId(s.id)} className="min-w-0 flex-1 text-left">
                        <FileChip
                          name={s.file_name}
                          meta={
                            <>
                              {s.version}-р хувилбар · {fileSize(s.size_bytes)} · {timeAgo(s.created_at)} · {s.uploaded_by_name}
                            </>
                          }
                        />
                      </button>
                      {i === 0 && <Badge tone="blue">Сүүлийн</Badge>}
                      {s.is_late && <Badge tone="red">Хоцорсон</Badge>}
                      {s.ai?.status === 'done' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-ai-50 px-2 py-0.5 text-xs font-semibold text-ai-600 tabular">
                          <Sparkles className="size-3" /> {Math.round(s.ai.overall_percent ?? 0)}%
                        </span>
                      )}
                      <Button variant="ghost" size="sm" icon={<Eye className="size-4" />} onClick={() => setPreview(s)}>
                        Харах
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {selected?.note && (
                <p className="rounded-xl bg-paper px-4 py-3 text-[13px] leading-relaxed text-slate-600 ring-1 ring-line">
                  <span className="font-medium text-slate-800">Оюутны тайлбар: </span>
                  {selected.note}
                </p>
              )}
            </CardBody>
          </Card>

          {selected && (
            <section aria-labelledby="ai-title">
              <div className="mb-3 flex items-center gap-2">
                <h2 id="ai-title" className="font-display text-base font-semibold text-navy-900">
                  Шаардлагад нийцэж буй байдал
                </h2>
                <span className="text-xs text-slate-500">· {selected.version}-р хувилбар</span>
              </div>
              <p className="mb-3 text-[13px] text-slate-500">
                Скриптийн шалгалт нь файл бүрт автоматаар, үнэгүй ажиллана: шалгуурын ойлголтууд материалд байгаа эсэхийг тоолно. Агуулгын чанарыг Claude-ийн гүнзгий шалгалт үнэлнэ.
              </p>
              <AiReport check={selected.ai} onRerun={() => void rerun(selected.id, 'quick')} rerunning={rerunning} compact={Boolean(selected.ai_deep?.status === 'done')} />
              <div className="mt-4">
                {selected.ai_deep ? (
                  <AiReport check={selected.ai_deep} onRerun={isStudent ? undefined : () => void rerun(selected.id, 'deep')} rerunning={rerunning} />
                ) : (
                  <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-ai-100 bg-ai-50/40 px-5 py-4">
                    <div className="min-w-0 flex-1 text-[13.5px] text-slate-600">
                      <p className="font-semibold text-ai-600">Гүнзгий AI шалгалт (Claude)</p>
                      <p>
                        Бүлэг бүрийн агуулгыг уншиж, нотолгоо, зөвлөмж гаргана.
                        {isStudent ? ' Нэг үзлэгт 2 удаа хүснэ.' : ''}
                        {meta?.ai_engine !== 'claude' ? ' Одоогоор тохируулаагүй (ANTHROPIC_API_KEY).' : ''}
                      </p>
                    </div>
                    <Button variant="ai" size="sm" onClick={() => void rerun(selected.id, 'deep')} loading={rerunning} disabled={meta?.ai_engine !== 'claude'} icon={<Sparkles className="size-3.5" />}>
                      Гүнзгий шалгах
                    </Button>
                  </div>
                )}
              </div>
            </section>
          )}

          {selected && (
            <Card>
              <CardHeader title="Материал дээрх сэтгэгдэл" />
              <CardBody>
                <CommentThread
                  items={comments}
                  withPage={!isStudent}
                  placeholder={isStudent ? 'Багшид хариу бичих…' : 'Тодорхой хуудас, бүлэг дээр feedback бичих…'}
                  onSend={async (body, page) => {
                    try {
                      await api(`/submissions/${selected.id}/comments`, { method: 'POST', body: { body, page } })
                      await reload()
                    } catch (e) {
                      toast.error(errorMessage(e))
                      throw e
                    }
                  }}
                />
              </CardBody>
            </Card>
          )}
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          {permissions.can_evaluate && data.criteria.length > 0 && <Rubric key={data.evaluations.map((e) => e.updated_at).join()} data={data} onSaved={reload} />}
          {permissions.can_evaluate && data.criteria.length === 0 && (
            <Notice tone="amber">Энэ үзлэгт тухайн төрлийн шалгуур тохируулаагүй байна. «Үзлэгийн тохиргоо» хэсгээс нэмнэ.</Notice>
          )}
          <Card>
            <CardHeader title={`Үнэлгээ (${evaluations.length})`} />
            <CardBody>
              {evaluations.length === 0 ? (
                <p className="text-sm text-slate-500">Багш нар үнэлгээгээ илгээхэд энд харагдана.</p>
              ) : (
                <ul className="space-y-4">
                  {evaluations.map((e) => {
                    const total = e.scores.reduce((s, x) => s + Number(x.score), 0)
                    const max = data.criteria.reduce((s, c) => s + c.max_score, 0)
                    return (
                      <li key={e.id} className="rounded-2xl border border-line p-4">
                        <div className="flex items-center gap-3">
                          <Avatar name={e.evaluator_name} size="sm" />
                          <div className="min-w-0 flex-1 leading-tight">
                            <p className="truncate text-[13px] font-semibold text-slate-900">{e.evaluator_name}</p>
                            <p className="text-[11px] text-slate-500">{e.submitted_at ? timeAgo(e.submitted_at) : ''}</p>
                          </div>
                          <span className="font-display text-base font-semibold text-navy-900 tabular">
                            {formatScore(total)}
                            <span className="text-xs text-slate-400">/{formatScore(max)}</span>
                          </span>
                        </div>
                        <ul className="mt-3 space-y-1">
                          {data.criteria.map((c) => {
                            const s = e.scores.find((x) => x.criterion_id === c.id)
                            return (
                              <li key={c.id} className="flex justify-between gap-3 text-xs text-slate-600">
                                <span className="truncate">{c.name}</span>
                                <span className="shrink-0 font-medium tabular">{formatScore(s?.score)}</span>
                              </li>
                            )
                          })}
                        </ul>
                        {e.feedback && <p className="mt-3 rounded-xl bg-paper px-3 py-2.5 text-[13px] leading-relaxed whitespace-pre-line text-slate-700">{e.feedback}</p>}
                      </li>
                    )
                  })}
                </ul>
              )}
            </CardBody>
          </Card>
          {data.submissions.length > 1 && (
            <p className="flex items-center gap-2 px-1 text-xs text-slate-500">
              <History className="size-3.5" /> Бүх хувилбар хадгалагдаж, AI шалгалт тус бүрт хийгдсэн.
            </p>
          )}
        </aside>
      </div>
      <FilePreview submission={preview} onClose={() => setPreview(null)} />
    </>
  )
}

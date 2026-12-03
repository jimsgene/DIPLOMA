// Үнэлгээний тэмдэглэлийн дэвтэр: багш үзлэг/хамгаалалтын үеэр төсөл бүрийн рубрикийн оноо,
// тайлбар, дүгнэлтээ тэмдэглэлийн дэвтэр шиг бичнэ (автоматаар хадгална). Тайланг тэнхимийн Excel загвараар гаргана.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronUp, Clock, FileSpreadsheet, FolderOpen, Lock, Send } from 'lucide-react'
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, LoadingState, Notice, PageHeader, Select } from '@/components/ui'
import { useToast } from '@/components/toast'
import { api, fetchFileUrl } from '@/lib/http'
import { useMeta } from '@/lib/meta'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage } from '@/lib/utils'

interface Level {
  label: string
  min_score: number
  max_score: number
  description: string
}
interface Criterion {
  id: number
  thesis_type: string
  name: string
  max_score: number
  levels: Level[]
}
interface Evaluation {
  status: 'draft' | 'submitted'
  feedback: string
  updated_at: string
  scores: { criterion_id: number; score: number; comment: string }[]
}
interface NoteProject {
  project_id: number
  title: string
  thesis_type: string
  thesis_type_name: string
  advisor_name: string | null
  members: { code: string; name: string }[]
  time: string
  room: string | null
  evaluation: Evaluation | null
}
interface NotebookData {
  milestone: { id: number; name: string; max_score: number }
  can_report: boolean
  projects: NoteProject[]
  criteria: Criterion[]
}

type Draft = { scores: Record<number, string>; comments: Record<number, string>; feedback: string }
type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

const toDraft = (e: Evaluation | null): Draft => ({
  scores: Object.fromEntries((e?.scores ?? []).map((s) => [s.criterion_id, String(s.score)])),
  comments: Object.fromEntries((e?.scores ?? []).map((s) => [s.criterion_id, s.comment])),
  feedback: e?.feedback ?? '',
})
const scoreError = (v: string, max: number) => {
  if (v === '') return null
  const n = Number(v)
  if (Number.isNaN(n) || n < 0 || n > max) return `0–${max}`
  if (Math.round(n * 2) !== n * 2) return '0.5 алхам'
  return null
}

export function NotebookPage() {
  const { meta } = useMeta()
  const [params, setParams] = useSearchParams()
  const milestones = useMemo(() => (meta?.milestones ?? []).filter((m) => m.code !== 'review'), [meta])
  const today = new Date().toISOString().slice(0, 10)
  const fallback =
    milestones.find((m) => m.is_open && (!m.start_date || m.start_date <= today) && (!m.due_date || today <= m.due_date)) ?? milestones.find((m) => m.is_open) ?? milestones[0]
  const milestoneId = Number(params.get('m')) || fallback?.id || 0

  const { data, loading, error, reload } = useAsync(
    () => (milestoneId ? api<NotebookData>(`/milestones/${milestoneId}/notebook`) : Promise.resolve(null)),
    [milestoneId],
  )
  const [selected, setSelected] = useState<number | null>(null)
  // Хадгалсан үнэлгээг газар дээр нь шинэчилнэ (дахин ачаалахгүй — бичиж буй хуудас анивчихгүй)
  const [local, setLocal] = useState<Record<string, Evaluation>>({})
  const merged = useMemo(
    () => (data ? { ...data, projects: data.projects.map((p) => ({ ...p, evaluation: local[`${data.milestone.id}:${p.project_id}`] ?? p.evaluation })) } : null),
    [data, local],
  )
  const current = merged?.projects.find((p) => p.project_id === selected) ?? merged?.projects[0] ?? null
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const download = async () => {
    if (!data) return
    setBusy(true)
    try {
      const { url } = await fetchFileUrl(`/milestones/${data.milestone.id}/report.xlsx`)
      const a = document.createElement('a')
      a.href = url
      a.download = `${data.milestone.name}.xlsx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Үнэлгээний тэмдэглэл"
        actions={
          <>
            <Select
              value={milestoneId || ''}
              onChange={(e) => {
                setSelected(null)
                setParams({ m: e.target.value })
              }}
              className="w-56"
              aria-label="Үзлэг"
            >
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
            {data?.can_report && (
              <Button variant="secondary" icon={<FileSpreadsheet className="size-4" />} loading={busy} onClick={() => void download()}>
                Тайлан (.xlsx)
              </Button>
            )}
          </>
        }
      />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !merged || !merged.projects.length ? (
        <Card>
          <EmptyState title="Энэ үзлэгт таны үнэлэх төсөл алга" description="Удирдагч эсвэл комиссын гишүүн бол төслүүд энд гарна." />
        </Card>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
          <ProjectList data={merged} current={current} onPick={setSelected} />
          {current && (
            <NotePad
              key={`${merged.milestone.id}:${current.project_id}`}
              data={merged}
              project={current}
              onSaved={(e) => setLocal((l) => ({ ...l, [`${merged.milestone.id}:${current.project_id}`]: e }))}
              onMove={(d) => {
                const i = merged.projects.findIndex((p) => p.project_id === current.project_id)
                const next = merged.projects[i + d]
                if (next) setSelected(next.project_id)
              }}
            />
          )}
        </div>
      )}
    </>
  )
}

function ProjectList({ data, current, onPick }: { data: NotebookData; current: NoteProject | null; onPick: (id: number) => void }) {
  const maxOf = (type: string) => data.criteria.filter((c) => c.thesis_type === type).reduce((a, c) => a + c.max_score, 0)
  return (
    <Card className="overflow-hidden lg:sticky lg:top-[84px]">
      <ul className="max-h-[calc(100vh-150px)] divide-y divide-line overflow-y-auto">
        {data.projects.map((p) => {
          const e = p.evaluation
          const total = e?.scores.reduce((a, s) => a + s.score, 0)
          const active = p.project_id === current?.project_id
          return (
            <li key={p.project_id}>
              <button
                type="button"
                onClick={() => onPick(p.project_id)}
                className={cn('block w-full px-4 py-3 text-left transition-colors', active ? 'bg-brand-50' : 'hover:bg-muted')}
                aria-current={active || undefined}
              >
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  {p.time && (
                    <span className="inline-flex items-center gap-1 tabular">
                      <Clock className="size-3" aria-hidden />
                      {p.time}
                    </span>
                  )}
                  <span className="ml-auto">
                    {e?.status === 'submitted' ? (
                      <Badge tone="green" dot>
                        Илгээсэн
                      </Badge>
                    ) : e ? (
                      <Badge tone="amber" dot>
                        Ноорог
                      </Badge>
                    ) : null}
                  </span>
                </div>
                <p className={cn('mt-1 text-sm font-semibold', active ? 'text-brand-700' : 'text-navy-900')}>{p.members.map((m) => m.name).join(', ') || '—'}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{p.title}</p>
                {total !== undefined && (
                  <p className="mt-1 text-xs font-semibold text-navy-800 tabular">
                    {total} / {maxOf(p.thesis_type)}
                  </p>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function NotePad({ data, project, onSaved, onMove }: { data: NotebookData; project: NoteProject; onSaved: (e: Evaluation) => void; onMove: (d: 1 | -1) => void }) {
  const criteria = data.criteria.filter((c) => c.thesis_type === project.thesis_type)
  const locked = project.evaluation?.status === 'submitted'
  const [draft, setDraft] = useState<Draft>(() => toDraft(project.evaluation))
  const [state, setState] = useState<SaveState>('idle')
  const [savedAt, setSavedAt] = useState<string | null>(project.evaluation?.updated_at ?? null)
  const [confirm, setConfirm] = useState(false)
  const [sending, setSending] = useState(false)
  const toast = useToast()
  const latest = useRef(draft)
  latest.current = draft
  const timer = useRef<number | undefined>(undefined)

  const max = criteria.reduce((a, c) => a + c.max_score, 0)
  const total = criteria.reduce((a, c) => a + (Number(draft.scores[c.id]) || 0), 0)
  const invalid = criteria.some((c) => scoreError(draft.scores[c.id] ?? '', c.max_score))
  const complete = criteria.every((c) => (draft.scores[c.id] ?? '') !== '')

  const save = useCallback(
    async (submit: boolean) => {
      const d = latest.current
      const body = {
        feedback: d.feedback,
        submit,
        scores: criteria
          .filter((c) => (d.scores[c.id] ?? '') !== '' && !scoreError(d.scores[c.id], c.max_score))
          .map((c) => ({ criterion_id: c.id, score: Number(d.scores[c.id]), comment: d.comments[c.id] ?? '' })),
      }
      await api(`/projects/${project.project_id}/milestones/${data.milestone.id}/evaluation`, { method: 'PUT', body })
      onSaved({ status: submit ? 'submitted' : (project.evaluation?.status ?? 'draft'), feedback: d.feedback, updated_at: new Date().toISOString(), scores: body.scores })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [criteria, project.project_id, data.milestone.id],
  )

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setState('saving')
    try {
      await save(false)
      setState('saved')
      setSavedAt(new Date().toISOString())
    } catch (e) {
      setState('error')
      toast.error(errorMessage(e))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save])

  // Бичихээ зогсоосноос 1 секундын дараа хадгална; өөр төсөл рүү шилжихэд үлдсэнийг хадгална
  const update = (fn: (d: Draft) => Draft) => {
    if (locked) return
    setDraft(fn)
    setState('dirty')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), 1000)
  }
  useEffect(
    () => () => {
      if (timer.current !== undefined) {
        window.clearTimeout(timer.current)
        void save(false).catch(() => {})
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // Alt + ↑/↓: өмнөх / дараагийн төсөл
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault()
        onMove(e.key === 'ArrowDown' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onMove])

  const submit = async () => {
    setSending(true)
    try {
      window.clearTimeout(timer.current)
      timer.current = undefined
      await save(true)
      toast.success('Үнэлгээ илгээгдлээ')
      setConfirm(false)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSending(false)
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-500">
            {project.members.map((m) => `${m.code} ${m.name}`).join(' · ')}
            {project.time && ` · ${project.time}`}
            {project.room && ` · ${project.room}`}
          </p>
          <h2 className="mt-1 text-lg leading-snug font-bold text-heading">{project.title}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Badge tone="blue">{project.thesis_type_name}</Badge>
            {project.advisor_name && <span>Удирдагч: {project.advisor_name}</span>}
          </p>
        </div>
        <Link to={`/work/${project.project_id}/${data.milestone.id}`} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-brand-600 hover:bg-brand-50">
          <FolderOpen className="size-4" aria-hidden /> Материал
        </Link>
      </div>

      {locked && (
        <div className="px-5 pt-4">
          <Notice tone="green" icon={<Lock className="size-4" />}>
            Илгээсэн үнэлгээ. Засах шаардлагатай бол нарийн бичигт хандана.
          </Notice>
        </div>
      )}

      {criteria.length === 0 ? (
        <div className="px-5 py-6">
          <Notice tone="amber">Энэ төрлийн шалгуур тохируулаагүй байна. «Үзлэгийн тохиргоо»-нд нэмнэ.</Notice>
        </div>
      ) : (
        <ol className="divide-y divide-line">
          {criteria.map((c, i) => {
            const v = draft.scores[c.id] ?? ''
            const err = scoreError(v, c.max_score)
            const n = Number(v)
            return (
              <li key={c.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="min-w-0 flex-1 text-sm font-semibold text-navy-900">
                    <span className="mr-1.5 text-slate-400 tabular">{i + 1}.</span>
                    {c.name}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={v}
                      onChange={(e) => update((d) => ({ ...d, scores: { ...d.scores, [c.id]: e.target.value.replace(',', '.') } }))}
                      inputMode="decimal"
                      disabled={locked}
                      aria-label={`${c.name} оноо`}
                      aria-invalid={!!err}
                      className="h-9 w-16 text-center font-semibold tabular"
                    />
                    <span className="text-sm text-slate-500 tabular">/ {c.max_score}</span>
                  </div>
                </div>
                {c.levels.length > 0 && (
                  <div className="mt-2.5 grid gap-1.5 sm:grid-cols-4">
                    {c.levels.map((l) => {
                      const on = v !== '' && !err && n >= l.min_score && n <= l.max_score
                      return (
                        <button
                          key={l.label}
                          type="button"
                          disabled={locked}
                          title={l.description}
                          onClick={() => update((d) => ({ ...d, scores: { ...d.scores, [c.id]: String(l.max_score) } }))}
                          className={cn(
                            'rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-default',
                            on ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-line text-slate-600 hover:border-brand-300 hover:text-navy-900',
                          )}
                        >
                          <span className="font-semibold">{l.label}</span> <span className="tabular opacity-75">{l.min_score}–{l.max_score}</span>
                          {l.description && <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug opacity-80">{l.description}</span>}
                        </button>
                      )
                    })}
                  </div>
                )}
                {err && <p className="mt-1.5 text-xs text-red-700">Оноо {err}</p>}
                <input
                  value={draft.comments[c.id] ?? ''}
                  onChange={(e) => update((d) => ({ ...d, comments: { ...d.comments, [c.id]: e.target.value } }))}
                  disabled={locked}
                  placeholder="Тайлбар…"
                  aria-label={`${c.name} тайлбар`}
                  className="mt-2 w-full border-0 border-b border-dashed border-line bg-transparent px-0 py-1 text-[13px] text-navy-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none"
                />
              </li>
            )
          })}
        </ol>
      )}

      <div className="border-t border-line px-5 py-4">
        <label htmlFor="nb-feedback" className="text-sm font-semibold text-navy-900">
          Дүгнэлт, санал зөвлөмж
        </label>
        <textarea
          id="nb-feedback"
          value={draft.feedback}
          onChange={(e) => update((d) => ({ ...d, feedback: e.target.value }))}
          disabled={locked}
          rows={8}
          className="mt-2 w-full resize-y rounded-lg border border-line bg-paper px-3 text-sm leading-7 text-navy-950 focus:border-brand-500 focus:outline-none"
          style={{
            backgroundImage: 'repeating-linear-gradient(to bottom, transparent 0 27px, var(--color-line) 27px 28px)',
            backgroundAttachment: 'local',
            paddingTop: 0,
          }}
        />
      </div>

      <div className="glass-bar sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
        <p className="text-sm text-slate-500">
          Нийт <span className="text-lg font-bold text-navy-900 tabular">{total}</span> / <span className="tabular">{max}</span>
        </p>
        <SaveLabel state={state} savedAt={savedAt} />
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" icon={<ChevronUp className="size-4" />} onClick={() => onMove(-1)} title="Alt + ↑">
            Өмнөх
          </Button>
          <Button variant="ghost" size="sm" icon={<ChevronDown className="size-4" />} onClick={() => onMove(1)} title="Alt + ↓">
            Дараах
          </Button>
          {!locked && (
            <Button icon={<Send className="size-4" />} disabled={!complete || invalid} onClick={() => setConfirm(true)}>
              Илгээх
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirm}
        title="Үнэлгээ илгээх үү?"
        description={`${project.members.map((m) => m.name).join(', ')}: ${total} / ${max} оноо. Илгээсний дараа засах бол нарийн бичигт хандана.`}
        confirmLabel="Илгээх"
        loading={sending}
        onConfirm={() => void submit()}
        onClose={() => setConfirm(false)}
      />
    </Card>
  )
}

function SaveLabel({ state, savedAt }: { state: SaveState; savedAt: string | null }) {
  const time = savedAt ? new Date(savedAt).toLocaleTimeString('mn-MN', { hour: '2-digit', minute: '2-digit' }) : null
  const text =
    state === 'saving' ? 'Хадгалж байна…' : state === 'dirty' ? 'Хадгалаагүй' : state === 'error' ? 'Хадгалж чадсангүй' : time ? `Хадгалсан ${time}` : ''
  return <span className={cn('text-xs', state === 'error' ? 'text-red-700' : 'text-slate-500')}>{text}</span>
}

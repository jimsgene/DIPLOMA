// Үндсэн суваг — Teams channel, Facebook group, Excel-ийг нэгтгэсэн урсгал.
// Багш мэдэгдэл эсвэл үзлэгийн даалгавар нийтэлнэ; оюутан даалгаврын пост дотроос файлаа илгээж AI нийцлийг шууд харна;
// багш илгээмжийг нээж feedback, оноо өгнө (бүгд өгөгдлийн санд хадгалагдана).
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  ClipboardList,
  Heart,
  Megaphone,
  MessageCircle,
  Paperclip,
  Pin,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import { Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, LoadingState, PageHeader, ProgressBar, ScoreRing, Select, Tabs, Textarea } from '@/components/ui'
import { CommentThread, FileChip, FileDropzone, type ThreadItem } from '@/components/workflow'
import { api, fetchFileUrl } from '@/lib/http'
import { MANAGER_ROLES, ROLE_LABEL, TEACHER_ROLES } from '@/lib/labels'
import { daysUntil, dueLabel, fileSize, timeAgo, useMeta } from '@/lib/meta'
import type { AiStatus, AppRole, BoardRow } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage, formatScore } from '@/lib/utils'

interface Post {
  id: number
  kind: 'announcement' | 'assignment'
  title: string
  body: string
  pinned: boolean
  created_at: string
  updated_at: string
  author_id: number
  author_name: string
  author_role: AppRole
  author_position: string | null
  milestone_id: number | null
  milestone_name: string | null
  due_date: string | null
  is_open: boolean | null
  max_score: number | null
  criteria_count: number
  attachments: { id: number; file_name: string; mime_type: string; size_bytes: number }[]
  comment_count: number
  reaction_count: number
  reacted: boolean
  my_submission: {
    submission_id: number | null
    version: number | null
    file_name: string | null
    submitted_at: string | null
    is_late: boolean | null
    ai_status: AiStatus | null
    ai_percent: number | null
    points: number | null
    evaluator_count: number | null
    project_status: string
  } | null
  stats: { project_count: number; submitted_count: number; graded_by_me: number; graded_count: number; avg_ai_percent: number | null } | null
}

interface Feed {
  project_id: number | null
  posts: Post[]
}

// ------------------------------------------------------------------ Пост бичих
function Composer({ onPosted }: { onPosted: () => void }) {
  const me = useProfile()
  const { meta } = useMeta()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<'announcement' | 'assignment'>('announcement')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [milestone, setMilestone] = useState('')
  const [pinned, setPinned] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [saving, setSaving] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const manager = MANAGER_ROLES.includes(me.role)
  const milestones = (meta?.milestones ?? []).filter((m) => m.code !== 'review')

  function reset() {
    setTitle('')
    setBody('')
    setMilestone('')
    setPinned(false)
    setFiles([])
    setOpen(false)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const form = new FormData()
      form.append('kind', kind)
      form.append('title', title)
      form.append('body', body)
      if (milestone) form.append('milestone_id', milestone)
      if (pinned) form.append('pinned', 'true')
      for (const f of files) form.append('files', f)
      await api('/channel', { form })
      toast.success(kind === 'assignment' ? 'Даалгавар нийтлэгдэж, оюутнуудад мэдэгдлээ.' : 'Пост нийтлэгдлээ.')
      reset()
      onPosted()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3.5 text-left shadow-card transition hover:shadow-lift"
      >
        <Avatar name={me.full_name} />
        <span className="flex-1 rounded-xl bg-paper px-4 py-2.5 text-sm text-slate-400 ring-1 ring-line">Мэдэгдэл бичих эсвэл үзлэгийн даалгавар үүсгэх…</span>
        <span className="hidden items-center gap-1.5 text-[13px] font-medium text-brand-600 sm:inline-flex">
          <ClipboardList className="size-4" /> Даалгавар
        </span>
      </button>
    )
  }

  return (
    <Card className="overflow-hidden ring-4 ring-brand-100">
      <form onSubmit={submit}>
        <div className="flex items-center justify-between gap-3 px-5 pt-4">
          <Tabs
            value={kind}
            onChange={setKind}
            items={[
              { value: 'announcement', label: <span className="inline-flex items-center gap-1.5"><Megaphone className="size-3.5" /> Мэдэгдэл</span> },
              { value: 'assignment', label: <span className="inline-flex items-center gap-1.5"><ClipboardList className="size-3.5" /> Даалгавар</span> },
            ]}
          />
          <button type="button" onClick={reset} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Хаах">
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 px-5 py-4">
          {kind === 'assignment' && (
            <Select value={milestone} onChange={(e) => {
              setMilestone(e.target.value)
              const m = milestones.find((x) => String(x.id) === e.target.value)
              if (m && !title) setTitle(`Дипломын ${m.name}`)
            }} aria-label="Үзлэг сонгох" required>
              <option value="">— Аль үзлэгийн даалгавар вэ? —</option>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.max_score} оноо · {dueLabel(m.due_date)}
                </option>
              ))}
            </Select>
          )}
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'assignment' ? 'Даалгаврын нэр' : 'Гарчиг'} className="font-medium" aria-label="Гарчиг" />
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            placeholder={kind === 'assignment' ? 'Заавар: юуг, ямар бүтэцтэй илгээх вэ. Шалгуур автоматаар хавсарна.' : 'Оюутан, багш нарт хүргэх мэдээлэл…'}
            aria-label="Агуулга"
          />
          {files.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {files.map((f, i) => (
                <li key={i} className="flex items-center gap-1">
                  <FileChip name={f.name} meta={fileSize(f.size)} />
                  <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded p-1 text-slate-400 hover:text-red-600" aria-label="Хасах">
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-paper px-5 py-3">
          <Button variant="ghost" size="sm" icon={<Paperclip className="size-4" />} onClick={() => fileInput.current?.click()} disabled={files.length >= 5}>
            Файл хавсаргах
          </Button>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept=".pdf,.docx,.pptx,.xlsx"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 5))
              e.target.value = ''
            }}
          />
          {manager && (
            <label className="flex items-center gap-2 text-[13px] text-slate-600">
              <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="size-4 rounded accent-brand-600" />
              Дээр нь тогтоох
            </label>
          )}
          <Button type="submit" className="ml-auto" loading={saving} disabled={title.trim().length < 2 || (kind === 'assignment' && !milestone)}>
            Нийтлэх
          </Button>
        </div>
      </form>
    </Card>
  )
}

// ------------------------------------------------------------------ Даалгаврын блок
function StudentAssignment({ post, projectId, onChanged }: { post: Post; projectId: number | null; onChanged: () => void }) {
  const toast = useToast()
  const [uploading, setUploading] = useState(false)
  const s = post.my_submission
  if (!projectId || !s) {
    return (
      <p className="rounded-xl bg-paper px-4 py-3 text-[13px] text-slate-600 ring-1 ring-line">
        Материал илгээхийн тулд эхлээд <Link to="/topics" className="font-medium text-brand-600 underline">дипломын сэдвээ</Link> сонгож батлуулна.
      </p>
    )
  }
  if (s.project_status !== 'approved') {
    return <p className="rounded-xl bg-accent-50 px-4 py-3 text-[13px] text-[#7a4b06]">Сэдэв тань батлагдсаны дараа энд материал илгээнэ.</p>
  }
  async function upload(file: File) {
    if (file.size > 20 * 1024 * 1024) return toast.error('Файлын хэмжээ 20 MB-аас хэтэрсэн байна.')
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      await api(`/projects/${projectId}/milestones/${post.milestone_id}/submissions`, { form })
      toast.success('Илгээгдлээ. AI шаардлагад нийцэж буйг шалгаж байна…')
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setUploading(false)
    }
  }
  const running = s.ai_status === 'pending' || s.ai_status === 'running'
  return (
    <div className="space-y-3">
      {s.submission_id && (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-ai-100 bg-gradient-to-br from-ai-50/70 to-white p-4">
          <ScoreRing
            value={running ? null : s.ai_percent}
            size={64}
            stroke={7}
            tone="ai"
            label={running ? <Sparkles className="size-5 animate-pulse text-ai-600" /> : <span className="font-display text-base font-semibold text-navy-900 tabular">{Math.round(s.ai_percent ?? 0)}%</span>}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-ai-600 uppercase">{running ? 'AI шалгаж байна…' : 'Шаардлагад нийцэл'}</p>
            <p className="truncate text-[13.5px] font-medium text-slate-900">{s.file_name}</p>
            <p className="text-xs text-slate-500">
              {s.version}-р хувилбар · {timeAgo(s.submitted_at!)}
              {s.is_late && <span className="ml-1.5 text-red-600">· хоцорсон</span>}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-xl font-semibold text-navy-900 tabular">
              {formatScore(s.points)}
              <span className="text-xs text-slate-400">/{formatScore(post.max_score)}</span>
            </p>
            <p className="text-[11px] text-slate-500">{(s.evaluator_count ?? 0) > 0 ? `${s.evaluator_count} багш үнэлсэн` : 'үнэлгээ хүлээж буй'}</p>
          </div>
          <Link to={`/work/${projectId}/${post.milestone_id}`} className="inline-flex items-center gap-1 text-[13px] font-medium text-brand-600 hover:underline">
            AI тайлан, feedback <ArrowRight className="size-3.5" />
          </Link>
        </div>
      )}
      {post.is_open ? (
        <FileDropzone onFile={(f) => void upload(f)} busy={uploading} disabled={uploading} />
      ) : (
        <p className="text-xs text-slate-500">Материал хүлээн авах хугацаа хаагдсан.</p>
      )}
    </div>
  )
}

function StaffAssignment({ post }: { post: Post }) {
  const [open, setOpen] = useState(false)
  const board = useAsync(() => (open ? api<{ rows: BoardRow[] }>(`/milestones/${post.milestone_id}/board`).then((r) => r.rows) : Promise.resolve(undefined)), [open])
  const st = post.stats
  if (!st) return null
  return (
    <div className="rounded-2xl border border-line">
      <div className="grid gap-4 p-4 sm:grid-cols-3">
        <div>
          <div className="mb-1.5 flex justify-between text-xs text-slate-500">
            <span>Илгээсэн</span>
            <span className="font-medium text-slate-700 tabular">{st.submitted_count}/{st.project_count}</span>
          </div>
          <ProgressBar value={st.submitted_count} max={st.project_count} />
        </div>
        <div>
          <div className="mb-1.5 flex justify-between text-xs text-slate-500">
            <span>Миний үнэлсэн</span>
            <span className="font-medium text-slate-700 tabular">{st.graded_by_me}/{st.project_count}</span>
          </div>
          <ProgressBar value={st.graded_by_me} max={st.project_count} tone="green" />
        </div>
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-ai-600" />
          <span className="text-xs text-slate-500">AI нийцлийн дундаж</span>
          <span className="ml-auto font-display text-sm font-semibold text-navy-900 tabular">{st.avg_ai_percent !== null ? `${Math.round(st.avg_ai_percent)}%` : '—'}</span>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between border-t border-line bg-paper px-4 py-2.5 text-[13px] font-medium text-brand-700 hover:bg-brand-50/60"
        aria-expanded={open}
      >
        {open ? 'Илгээмжийг хураах' : 'Оюутнуудын илгээсэн файлууд'}
        <ArrowRight className={cn('size-4 transition', open && 'rotate-90')} />
      </button>
      {open && (
        <div className="border-t border-line">
          {board.loading && !board.data ? (
            <LoadingState />
          ) : !board.data?.length ? (
            <p className="px-4 py-6 text-sm text-slate-500">Танд харагдах батлагдсан төсөл алга.</p>
          ) : (
            <ul className="divide-y divide-line">
              {board.data.map((r) => (
                <li key={r.project_id}>
                  <Link to={`/work/${r.project_id}/${post.milestone_id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-paper">
                    <Avatar name={r.members ?? '?'} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-slate-900">{r.members}</span>
                      <span className="block truncate text-xs text-slate-500">{r.file_name ?? 'Илгээгээгүй'}</span>
                    </span>
                    {r.ai_percent !== null && (
                      <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold tabular', r.ai_percent >= 75 ? 'bg-emerald-50 text-emerald-700' : r.ai_percent >= 40 ? 'bg-accent-50 text-accent-600' : 'bg-red-50 text-red-700')}>
                        AI {Math.round(r.ai_percent)}%
                      </span>
                    )}
                    {r.my_evaluation_status === 'submitted' ? (
                      <Badge tone="green">Үнэлсэн {formatScore(r.my_total)}</Badge>
                    ) : r.submission_id && r.can_evaluate ? (
                      <Badge tone="blue">Үнэлэх</Badge>
                    ) : null}
                    <span className="w-14 text-right font-display text-sm font-semibold text-navy-900 tabular">{formatScore(r.points)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Пост
function PostCard({ post, projectId, onChanged, highlight }: { post: Post; projectId: number | null; onChanged: () => void; highlight: boolean }) {
  const me = useProfile()
  const toast = useToast()
  const [reacted, setReacted] = useState(post.reacted)
  const [reactions, setReactions] = useState(post.reaction_count)
  const [showComments, setShowComments] = useState(highlight)
  const [commentCount, setCommentCount] = useState(post.comment_count)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const comments = useAsync(
    () => (showComments ? api<{ comments: ThreadItem[] }>(`/channel/${post.id}/comments`).then((r) => r.comments) : Promise.resolve(undefined)),
    [showComments],
  )
  const manager = MANAGER_ROLES.includes(me.role)
  const canDelete = post.author_id === me.id || manager
  const d = daysUntil(post.due_date)

  async function react() {
    setReacted(!reacted)
    setReactions((n) => n + (reacted ? -1 : 1))
    try {
      const r = await api<{ reacted: boolean; reaction_count: number }>(`/channel/${post.id}/react`, { method: 'POST' })
      setReacted(r.reacted)
      setReactions(r.reaction_count)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function openFile(id: number, name: string) {
    try {
      const { url } = await fetchFileUrl(`/channel/attachments/${id}/file`)
      const a = document.createElement('a')
      a.href = url
      if (!name.toLowerCase().endsWith('.pdf')) a.download = name
      else a.target = '_blank'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function togglePin() {
    try {
      await api(`/channel/${post.id}`, { method: 'PATCH', body: { pinned: !post.pinned } })
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await api(`/channel/${post.id}`, { method: 'DELETE' })
      toast.success('Пост устгагдлаа.')
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
      setDeleting(false)
    }
  }

  return (
    <article id={`post-${post.id}`} className={cn('scroll-mt-24 overflow-hidden rounded-2xl border bg-white shadow-card', highlight ? 'border-brand-300 ring-4 ring-brand-100' : 'border-line')}>
      {post.kind === 'assignment' && <div className="h-1 bg-ai" aria-hidden />}
      <div className="px-5 pt-4">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <Avatar name={post.author_name} />
          <div className="min-w-[10rem] flex-1 leading-tight">
            <p className="text-[13.5px] font-semibold text-slate-900">{post.author_name}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {post.author_position ?? ROLE_LABEL[post.author_role]} · {timeAgo(post.created_at)}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {post.pinned && (
              <Badge tone="amber">
                <Pin className="size-3" /> Тогтоосон
              </Badge>
            )}
            {post.kind === 'assignment' ? (
              <Badge tone="ai">
                <ClipboardList className="size-3" /> Даалгавар
              </Badge>
            ) : (
              <Badge tone="blue">
                <Megaphone className="size-3" /> Мэдэгдэл
              </Badge>
            )}
            {manager && (
              <button type="button" onClick={() => void togglePin()} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={post.pinned ? 'Тогтоосныг болиулах' : 'Дээр нь тогтоох'}>
                <Pin className="size-4" />
              </button>
            )}
            {canDelete && (
              <button type="button" onClick={() => setDeleting(true)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Устгах">
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        </div>
        <h2 className="mt-4 font-display text-[17px] leading-snug font-semibold text-navy-900">{post.title}</h2>
        {post.body && <p className="mt-2 text-[14px] leading-relaxed whitespace-pre-line text-slate-700">{post.body}</p>}
        {post.attachments.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {post.attachments.map((f) => (
              <FileChip key={f.id} name={f.file_name} meta={fileSize(f.size_bytes)} onClick={() => void openFile(f.id, f.file_name)} />
            ))}
          </div>
        )}
        {post.kind === 'assignment' && post.milestone_id && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-slate-600">
              <span className="font-medium text-slate-900">{post.milestone_name}</span>
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="size-3.5 text-slate-400" />
                <span className={cn(post.is_open && d !== null && d < 0 && 'text-red-600', post.is_open && d !== null && d >= 0 && d <= 3 && 'text-accent-600')}>
                  {post.is_open ? dueLabel(post.due_date) : 'Хаагдсан'}
                </span>
              </span>
              <span>{formatScore(post.max_score)} оноо</span>
              <span>{post.criteria_count} шалгуураар AI шалгана</span>
            </div>
            {me.role === 'student' ? <StudentAssignment post={post} projectId={projectId} onChanged={onChanged} /> : <StaffAssignment post={post} />}
          </div>
        )}
      </div>
      <div className="mt-4 flex items-center gap-1 border-t border-line px-3 py-1.5">
        <button
          type="button"
          onClick={() => void react()}
          className={cn('inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition', reacted ? 'text-rose-600' : 'text-slate-500 hover:bg-slate-900/5')}
          aria-pressed={reacted}
        >
          <Heart className={cn('size-4', reacted && 'fill-current')} /> {reactions > 0 ? reactions : ''} Таалагдлаа
        </button>
        <button
          type="button"
          onClick={() => setShowComments((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-slate-500 hover:bg-slate-900/5"
          aria-expanded={showComments}
        >
          <MessageCircle className="size-4" /> {commentCount > 0 ? commentCount : ''} Сэтгэгдэл
        </button>
      </div>
      {showComments && (
        <div className="border-t border-line bg-paper/50 px-5 py-4">
          {comments.loading && !comments.data ? (
            <LoadingState />
          ) : (
            <CommentThread
              items={comments.data ?? []}
              placeholder="Асуулт, сэтгэгдэл бичих…"
              onSend={async (body) => {
                try {
                  await api(`/channel/${post.id}/comments`, { method: 'POST', body: { body } })
                  setCommentCount((n) => n + 1)
                  await comments.reload()
                } catch (e) {
                  toast.error(errorMessage(e))
                  throw e
                }
              }}
            />
          )}
        </div>
      )}
      <ConfirmDialog
        open={deleting}
        title="Постыг устгах уу?"
        description="Пост, хавсралт, сэтгэгдэл устна. Оюутнуудын илгээсэн материал, үнэлгээ хадгалагдсан хэвээр үлдэнэ."
        confirmLabel="Устгах"
        confirmVariant="danger"
        loading={busy}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(false)}
      />
    </article>
  )
}

export function ChannelPage() {
  const me = useProfile()
  const location = useLocation()
  const { data, loading, error, reload } = useAsync(() => api<Feed>('/channel'), [])
  const [filter, setFilter] = useState<'all' | 'assignment' | 'announcement'>('all')
  const highlight = Number(location.hash.replace('#post-', '')) || null
  const teacher = TEACHER_ROLES.includes(me.role)
  const aiBusy = data?.posts.some((p) => p.my_submission && (p.my_submission.ai_status === 'pending' || p.my_submission.ai_status === 'running'))

  useEffect(() => {
    if (!aiBusy) return
    const t = setInterval(() => void reload(), 3000)
    return () => clearInterval(t)
  }, [aiBusy, reload])

  useEffect(() => {
    if (highlight && data) document.getElementById(`post-${highlight}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [highlight, data])

  const posts = (data?.posts ?? []).filter((p) => filter === 'all' || p.kind === filter)
  const openAssignments = (data?.posts ?? []).filter((p) => p.kind === 'assignment' && p.is_open)

  return (
    <>
      <PageHeader
        eyebrow="Үндсэн суваг"
        title="Тэнхимийн нэгдсэн суваг"
        description="Teams, Facebook group-ийн оронд: багш нарын мэдэгдэл, үзлэгийн даалгавар, оюутны илгээсэн файл, AI шалгалт, feedback бүгд нэг дор."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          {teacher && <Composer onPosted={() => void reload()} />}
          <Tabs
            value={filter}
            onChange={setFilter}
            items={[
              { value: 'all', label: 'Бүгд' },
              { value: 'assignment', label: 'Даалгавар' },
              { value: 'announcement', label: 'Мэдэгдэл' },
            ]}
          />
          {loading && !data ? (
            <LoadingState />
          ) : error ? (
            <ErrorState error={error} onRetry={reload} />
          ) : posts.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Megaphone className="size-5" />}
                title="Пост алга"
                description={teacher ? 'Эхний мэдэгдэл эсвэл үзлэгийн даалгавраа нийтэлнэ үү.' : 'Багш нар мэдэгдэл, даалгавар нийтлэхэд энд харагдана.'}
              />
            </Card>
          ) : (
            posts.map((p) => <PostCard key={`${p.id}-${p.updated_at}`} post={p} projectId={data!.project_id} onChanged={() => void reload()} highlight={highlight === p.id} />)
          )}
        </div>
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <div className="px-5 pt-5 pb-2">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Нээлттэй даалгавар</p>
            </div>
            <ul className="px-3 pb-3">
              {openAssignments.length === 0 && <li className="px-2 py-3 text-sm text-slate-500">Одоогоор алга.</li>}
              {openAssignments.map((p) => (
                <li key={p.id}>
                  <a href={`#post-${p.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-paper">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-ai-50 text-ai-600">
                      <ClipboardList className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-slate-900">{p.title}</span>
                      <span className="block text-xs text-slate-500">{dueLabel(p.due_date)}</span>
                    </span>
                    {p.my_submission?.ai_percent !== null && p.my_submission?.ai_percent !== undefined && (
                      <span className="text-xs font-semibold text-ai-600 tabular">{Math.round(p.my_submission.ai_percent)}%</span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </Card>
          {teacher && (
            <Link to="/gradebook" className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-card transition hover:shadow-lift">
              <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <BarChart3 className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-semibold text-slate-900">Дүн ба статистик</span>
                <span className="block text-xs text-slate-500">Бүх үнэлгээ нэг дор, Excel-ээр татна</span>
              </span>
              <ArrowRight className="size-4 text-slate-300" />
            </Link>
          )}
        </aside>
      </div>
    </>
  )
}

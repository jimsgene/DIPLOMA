// Урсгалын хуудсуудад давтагдах бүрэлдэхүүн: AI тайлан, сэтгэгдлийн урсгал, файл чирэх талбар, явцын шат
import { useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react'
import { Check, CircleDashed, FileText, Loader2, MessageSquareText, RefreshCw, Send, Sparkles, UploadCloud } from 'lucide-react'
import { AiBadge, Avatar, Badge, Button, Notice, ProgressBar, ScoreRing, Textarea } from '@/components/ui'
import { ROLE_LABEL, VERDICT } from '@/lib/labels'
import { timeAgo } from '@/lib/meta'
import type { AiCheck, AppRole } from '@/lib/types'
import { cn, formatScore } from '@/lib/utils'

// ------------------------------------------------------------------ AI нийцлийн тайлан
export function AiReport({
  check,
  onRerun,
  rerunning,
  compact,
  onApplyScore,
}: {
  check: AiCheck | null
  onRerun?: () => void
  rerunning?: boolean
  compact?: boolean
  /** Багшийн үнэлгээнд санал болгосон оноог хэрэглэх */
  onApplyScore?: (criterionId: number, score: number) => void
}) {
  if (!check) {
    return (
      <div className="rounded-2xl border border-dashed border-ai-100 bg-ai-50/40 px-5 py-6 text-center text-sm text-slate-500">
        Материал илгээмэгц шаардлагад нийцэж буй эсэхийг автоматаар шалгана.
      </div>
    )
  }
  if (check.status === 'pending' || check.status === 'running') {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-ai-100 bg-ai-50/50 px-5 py-6">
        <div className="flex items-center gap-4">
          <span className="relative flex size-12 items-center justify-center rounded-2xl bg-ai text-white shadow-lg shadow-ai-500/30">
            <Sparkles className="size-5 animate-pulse" aria-hidden />
          </span>
          <div>
            <p className="font-semibold text-ai-600">Материалыг шалгуур тус бүрээр уншиж байна…</p>
            <p className="mt-0.5 text-sm text-slate-500">Энэ нь хэдэн секундээс хэдэн минут үргэлжилнэ. Хуудас автоматаар шинэчлэгдэнэ.</p>
          </div>
        </div>
        <div className="mt-5 space-y-2">
          {[70, 52, 84].map((w, i) => (
            <div key={i} className="h-2 animate-pulse rounded-full bg-ai-100" style={{ width: `${w}%`, animationDelay: `${i * 150}ms` }} />
          ))}
        </div>
      </div>
    )
  }
  if (check.status === 'failed') {
    return (
      <Notice tone="amber" title="Автомат шалгалт хийж чадсангүй">
        <p>{check.error}</p>
        {onRerun && (
          <Button variant="secondary" size="sm" className="mt-3" onClick={onRerun} loading={rerunning} icon={<RefreshCw className="size-3.5" />}>
            Дахин шалгах
          </Button>
        )}
      </Notice>
    )
  }
  const pct = check.overall_percent ?? 0
  return (
    <div className="overflow-hidden rounded-2xl border border-ai-100 bg-surface">
      <div className="relative flex flex-wrap items-center gap-5 bg-gradient-to-br from-ai-50 via-white to-brand-50/60 px-5 py-5">
        <ScoreRing
          value={pct}
          size={compact ? 72 : 92}
          stroke={compact ? 7 : 9}
          tone="ai"
          label={
            <>
              <span className={cn('font-display font-semibold text-navy-900 tabular', compact ? 'text-lg' : 'text-2xl')}>{Math.round(pct)}%</span>
              <span className="mt-1 text-[10px] text-slate-500">нийцэл</span>
            </>
          }
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <AiBadge engine={check.engine} />
            {check.model && <span className="text-[11px] text-slate-400">{check.model}</span>}
            {check.completed_at && <span className="text-[11px] text-slate-400">· {timeAgo(check.completed_at)}</span>}
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">{check.summary}</p>
        </div>
        {onRerun && (
          <Button variant="ghost" size="sm" onClick={onRerun} loading={rerunning} icon={<RefreshCw className="size-3.5" />}>
            Дахин шалгах
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line">
        {check.items.map((it) => {
          const v = VERDICT[it.verdict]
          const suggested = Math.round(((it.percent / 100) * it.max_score) * 4) / 4
          return (
            <li key={it.criterion_id} className="px-5 py-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="min-w-0 flex-1 text-[14px] font-medium text-slate-900">{it.name}</p>
                <Badge tone={v.tone} dot>
                  {v.label}
                </Badge>
                <span className="w-11 text-right font-display text-sm font-semibold text-navy-900 tabular">{it.percent}%</span>
              </div>
              <ProgressBar value={it.percent} max={100} tone={v.bar} className="mt-2.5" />
              {!compact && (
                <div className="mt-3 grid gap-3 text-[13px] leading-relaxed sm:grid-cols-2">
                  <p className="text-slate-600">
                    <span className="mb-0.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Нотолгоо</span>
                    {it.evidence}
                  </p>
                  {it.suggestion && (
                    <p className="text-slate-600">
                      <span className="mb-0.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Зөвлөмж</span>
                      {it.suggestion}
                    </p>
                  )}
                </div>
              )}
              {onApplyScore && (
                <button
                  type="button"
                  onClick={() => onApplyScore(it.criterion_id, suggested)}
                  className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-ai-600 hover:underline"
                >
                  <Sparkles className="size-3" aria-hidden /> Санал болгох оноо {formatScore(suggested)} / {formatScore(it.max_score)} — хэрэглэх
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <p className="border-t border-line bg-paper px-5 py-2.5 text-[11px] leading-relaxed text-slate-500">
        Автомат шалгалт нь урьдчилсан зөвлөмж бөгөөд багшийн үнэлгээг орлохгүй.
      </p>
    </div>
  )
}

// ------------------------------------------------------------------ Сэтгэгдлийн урсгал
export interface ThreadItem {
  id: number
  body: string
  created_at: string
  author_name: string
  author_role: AppRole
  page?: number | null
  meta?: ReactNode
}

export function CommentThread({
  items,
  onSend,
  placeholder = 'Сэтгэгдэл, feedback бичих…',
  withPage,
  emptyText = 'Одоогоор сэтгэгдэл алга.',
}: {
  items: ThreadItem[]
  onSend?: (body: string, page: number | null) => Promise<void>
  placeholder?: string
  withPage?: boolean
  emptyText?: string
}) {
  const [body, setBody] = useState('')
  const [page, setPage] = useState('')
  const [sending, setSending] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!onSend || !body.trim()) return
    setSending(true)
    try {
      await onSend(body.trim(), page ? Number(page) : null)
      setBody('')
      setPage('')
    } finally {
      setSending(false)
    }
  }

  return (
    <div>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 py-3 text-sm text-slate-500">
          <MessageSquareText className="size-4 text-slate-400" aria-hidden /> {emptyText}
        </p>
      ) : (
        <ol className="space-y-4">
          {items.map((c) => {
            const staff = c.author_role !== 'student'
            return (
              <li key={c.id} className="flex gap-3">
                <Avatar name={c.author_name} size="sm" className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[13px] font-semibold text-slate-900">{c.author_name}</span>
                    <span className={cn('text-[11px]', staff ? 'text-brand-600' : 'text-slate-400')}>{ROLE_LABEL[c.author_role]}</span>
                    <span className="text-[11px] text-slate-400">· {timeAgo(c.created_at)}</span>
                    {c.meta}
                  </div>
                  <div className={cn('mt-1 rounded-2xl rounded-tl-md px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-line', staff ? 'bg-brand-50/70 text-slate-800' : 'bg-paper text-slate-800 ring-1 ring-line')}>
                    {c.page ? <span className="mr-1.5 rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-100">х. {c.page}</span> : null}
                    {c.body}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {onSend && (
        <form onSubmit={submit} className="mt-4 rounded-2xl border border-line bg-surface p-2 focus-within:border-brand-300 focus-within:ring-4 focus-within:ring-brand-100">
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={placeholder}
            rows={2}
            className="resize-none border-0 px-2 shadow-none focus:ring-0"
            aria-label="Сэтгэгдэл"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(e)
            }}
          />
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            {withPage ? (
              <label className="flex items-center gap-2 text-xs text-slate-500">
                Хуудас
                <input
                  value={page}
                  onChange={(e) => setPage(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  inputMode="numeric"
                  className="h-7 w-14 rounded-lg border border-line px-2 text-xs focus:border-brand-500 focus:outline-none"
                  placeholder="—"
                />
              </label>
            ) : (
              <span className="text-[11px] text-slate-400">Ctrl + Enter илгээнэ</span>
            )}
            <Button type="submit" size="sm" loading={sending} disabled={!body.trim()} icon={<Send className="size-3.5" />}>
              Илгээх
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Файл чирж оруулах
const ACCEPT = '.pdf,.docx,.pptx'

export function FileDropzone({ onFile, disabled, busy }: { onFile: (f: File) => void; disabled?: boolean; busy?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const pick = (files: FileList | null) => {
    const f = files?.[0]
    if (f) onFile(f)
  }
  return (
    <div
      onDragOver={(e: DragEvent) => {
        e.preventDefault()
        if (!disabled) setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => {
        e.preventDefault()
        setOver(false)
        if (!disabled) pick(e.dataTransfer.files)
      }}
      className={cn(
        'relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all',
        over ? 'scale-[1.01] border-brand-500 bg-brand-50' : 'border-line bg-paper hover:border-brand-300',
        disabled && 'pointer-events-none opacity-60',
      )}
    >
      <span className={cn('flex size-14 items-center justify-center rounded-2xl transition-colors', over ? 'bg-brand-600 text-white' : 'bg-surface text-brand-600 shadow-card ring-1 ring-line')}>
        {busy ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <UploadCloud className="size-6" aria-hidden />}
      </span>
      <p className="mt-4 text-[15px] font-medium text-slate-900">{busy ? 'Илгээж байна…' : 'Файлаа энд чирж оруулна уу'}</p>
      <p className="mt-1 text-sm text-slate-500">
        эсвэл{' '}
        <button type="button" onClick={() => input.current?.click()} className="font-medium text-brand-600 underline-offset-2 hover:underline" disabled={disabled}>
          компьютерээс сонгох
        </button>
      </p>
      <p className="mt-3 text-xs text-slate-400">PDF, DOCX, PPTX · 20 MB хүртэл</p>
      <input ref={input} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files)} tabIndex={-1} />
    </div>
  )
}

export function FileChip({ name, meta, onClick }: { name: string; meta?: ReactNode; onClick?: () => void }) {
  const ext = name.split('.').pop()?.toUpperCase()
  const color = ext === 'PDF' ? 'bg-red-50 text-red-700' : ext === 'PPTX' ? 'bg-accent-50 text-accent-600' : 'bg-brand-50 text-brand-700'
  const Comp = onClick ? 'button' : 'div'
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn('flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-left', onClick && 'transition-shadow hover:shadow-lift')}
    >
      <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold', color)}>
        {ext === 'PDF' || ext === 'DOCX' || ext === 'PPTX' ? ext : <FileText className="size-4" />}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium text-slate-900">{name}</span>
        {meta && <span className="block text-[11px] text-slate-500">{meta}</span>}
      </span>
    </Comp>
  )
}

// ------------------------------------------------------------------ Явцын шат (хэвтээ)
export interface JourneyStep {
  key: string
  label: string
  state: 'done' | 'current' | 'todo'
  hint?: ReactNode
}

export function Journey({ steps }: { steps: JourneyStep[] }) {
  return (
    <ol className="grid gap-y-4" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Дипломын явцын шат">
      {steps.map((s, i) => (
        <li key={s.key} className="relative flex flex-col items-center text-center" aria-current={s.state === 'current' ? 'step' : undefined}>
          {i > 0 && <span className={cn('absolute top-[15px] right-1/2 h-0.5 w-full -translate-x-[16px]', s.state === 'todo' ? 'bg-line' : 'bg-brand-500')} aria-hidden />}
          <span
            className={cn(
              'relative z-10 flex size-8 items-center justify-center rounded-full text-xs font-semibold ring-4 ring-white',
              s.state === 'done' && 'bg-brand-600 text-white',
              s.state === 'current' && 'bg-accent-400 text-navy-900 shadow-lg shadow-accent-400/40',
              s.state === 'todo' && 'bg-paper text-slate-400 ring-1 ring-line ring-offset-0',
            )}
          >
            {s.state === 'done' ? <Check className="size-4" aria-hidden /> : s.state === 'current' ? <CircleDashed className="size-4 animate-[spin_6s_linear_infinite]" aria-hidden /> : i + 1}
          </span>
          <span className={cn('mt-2 px-1 text-[11.5px] leading-tight', s.state === 'todo' ? 'text-slate-400' : 'font-medium text-slate-800')}>{s.label}</span>
          {s.hint && <span className="mt-0.5 text-[10.5px] text-slate-500">{s.hint}</span>}
        </li>
      ))}
    </ol>
  )
}

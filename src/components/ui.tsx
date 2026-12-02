import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { AlertTriangle, Inbox, Loader2, RotateCcw, Sparkles, X } from 'lucide-react'
import { cn, errorMessage } from '@/lib/utils'

// ------------------------------------------------------------------ Button
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'ink' | 'ai'
type ButtonSize = 'sm' | 'md' | 'lg'

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600 text-white shadow-sm shadow-brand-600/25 hover:bg-brand-700 disabled:bg-brand-600/50 disabled:shadow-none',
  ink: 'bg-navy-900 text-white hover:bg-navy-800 disabled:bg-navy-900/50',
  secondary: 'bg-white text-slate-800 ring-1 ring-inset ring-line hover:bg-paper hover:ring-slate-300 disabled:text-slate-400',
  ghost: 'text-slate-700 hover:bg-slate-900/5 disabled:text-slate-400',
  danger: 'bg-white text-red-700 ring-1 ring-inset ring-red-200 hover:bg-red-50 disabled:text-red-300',
  success: 'bg-emerald-700 text-white shadow-sm shadow-emerald-700/25 hover:bg-emerald-800 disabled:bg-emerald-700/50',
  ai: 'bg-ai text-white shadow-sm shadow-ai-500/30 hover:brightness-110 disabled:opacity-50',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100',
        { sm: 'h-8 px-3 text-[13px] rounded-lg', md: 'h-10 px-4 text-sm', lg: 'h-12 px-6 text-[15px]' }[size],
        buttonVariants[variant],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})

// ------------------------------------------------------------------ Form controls
const controlBase =
  'w-full rounded-xl border border-line bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-paper disabled:text-slate-500 aria-[invalid=true]:border-red-400 aria-[invalid=true]:ring-red-100'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(controlBase, 'h-11', className)} {...props} />
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, rows = 4, ...props },
  ref,
) {
  return <textarea ref={ref} rows={rows} className={cn(controlBase, 'py-2.5 leading-relaxed', className)} {...props} />
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...props }, ref) {
  return (
    <select ref={ref} className={cn(controlBase, 'h-11 pr-9', className)} {...props}>
      {children}
    </select>
  )
})

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string
  hint?: string
  error?: string | null
  required?: boolean
  children: (id: string) => ReactNode
  className?: string
}) {
  const id = useId()
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-[13px] font-medium text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-accent-600">*</span>}
      </label>
      {children(id)}
      {error ? <p className="text-xs text-red-700">{error}</p> : hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
}

// ------------------------------------------------------------------ Card
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn('rounded-2xl border border-line bg-white shadow-card', className)}>{children}</section>
}

export function CardHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-3">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">{eyebrow}</p>}
        <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('px-5 pb-5', className)}>{children}</div>
}

// ------------------------------------------------------------------ Page header
export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 animate-rise">
      <div className="min-w-0">
        {eyebrow && <p className="mb-2 text-[11px] font-semibold tracking-[0.16em] text-brand-600 uppercase">{eyebrow}</p>}
        <h1 className="font-display text-2xl font-semibold text-navy-900 sm:text-[30px] sm:leading-tight">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

// ------------------------------------------------------------------ Badge
export type Tone = 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'navy' | 'ai'
const toneClasses: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700',
  blue: 'bg-brand-50 text-brand-700',
  green: 'bg-emerald-50 text-emerald-800',
  amber: 'bg-accent-50 text-accent-600',
  red: 'bg-red-50 text-red-700',
  navy: 'bg-navy-900 text-white',
  ai: 'bg-ai-50 text-ai-600',
}
const dotClasses: Record<Tone, string> = {
  slate: 'bg-slate-400',
  blue: 'bg-brand-500',
  green: 'bg-emerald-500',
  amber: 'bg-accent-500',
  red: 'bg-red-500',
  navy: 'bg-white',
  ai: 'bg-ai-500',
}

export function Badge({ tone = 'slate', children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', toneClasses[tone], className)}>
      {dot && <span className={cn('size-1.5 rounded-full', dotClasses[tone])} aria-hidden />}
      {children}
    </span>
  )
}

// ------------------------------------------------------------------ Progress
export function ProgressBar({ value, max, className, tone = 'navy' }: { value: number; max: number; className?: string; tone?: 'navy' | 'accent' | 'green' | 'red' | 'ai' }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  const color = { navy: 'bg-brand-600', accent: 'bg-accent-500', green: 'bg-emerald-600', red: 'bg-red-500', ai: 'bg-ai' }[tone]
  return (
    <div
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-slate-900/[0.06]', className)}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={cn('h-full rounded-full transition-[width] duration-700', color)} style={{ width: `${pct}%` }} />
    </div>
  )
}

/** Нийцлийн хувь, онооны дугуй хэмжүүр */
export function ScoreRing({
  value,
  max = 100,
  size = 64,
  stroke = 6,
  label,
  tone,
  className,
}: {
  value: number | null | undefined
  max?: number
  size?: number
  stroke?: number
  label?: ReactNode
  tone?: 'ai' | 'brand' | 'auto'
  className?: string
}) {
  const id = useId()
  const pct = value === null || value === undefined ? 0 : Math.max(0, Math.min(1, value / max))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const auto = pct >= 0.75 ? '#13856b' : pct >= 0.4 ? '#ec9f22' : '#d4493d'
  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7b4ff0" />
            <stop offset="100%" stopColor="#3445dc" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-slate-900/[0.07]" />
        {value !== null && value !== undefined && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            stroke={tone === 'ai' ? `url(#${id})` : tone === 'brand' ? '#3445dc' : auto}
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
            style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(.2,.8,.2,1)' }}
          />
        )}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">{label}</span>
    </div>
  )
}

// ------------------------------------------------------------------ Stat card
export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'slate',
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: 'slate' | 'amber' | 'red' | 'green' | 'ai'
}) {
  const iconTone = {
    slate: 'bg-brand-50 text-brand-600',
    amber: 'bg-accent-50 text-accent-600',
    red: 'bg-red-50 text-red-700',
    green: 'bg-emerald-50 text-emerald-700',
    ai: 'bg-ai-50 text-ai-600',
  }[tone]
  return (
    <div className="group rounded-2xl border border-line bg-white px-5 py-4 shadow-card transition-shadow hover:shadow-lift">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] text-slate-500">{label}</p>
        {icon && <span className={cn('rounded-lg p-1.5', iconTone)}>{icon}</span>}
      </div>
      <p className="mt-3 font-display text-[28px] leading-none font-semibold text-navy-900 tabular">{value}</p>
      {hint && <p className="mt-2 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

// ------------------------------------------------------------------ Avatar
const AVATAR_TONES = ['bg-brand-100 text-brand-700', 'bg-accent-100 text-accent-600', 'bg-emerald-100 text-emerald-800', 'bg-ai-100 text-ai-600', 'bg-rose-100 text-rose-700']

export function Avatar({ name, size = 'md', className }: { name: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const parts = name.split(/[\s.]+/).filter(Boolean)
  const initials = (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2)).toUpperCase()
  const tone = AVATAR_TONES[[...name].reduce((s, ch) => s + ch.charCodeAt(0), 0) % AVATAR_TONES.length]
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        { sm: 'size-7 text-[10px]', md: 'size-9 text-xs', lg: 'size-12 text-sm' }[size],
        tone,
        className,
      )}
      aria-hidden
    >
      {initials}
    </span>
  )
}

// ------------------------------------------------------------------ Tabs (сегмент)
export function Tabs<T extends string>({
  value,
  onChange,
  items,
  className,
}: {
  value: T
  onChange: (v: T) => void
  items: { value: T; label: ReactNode; count?: number }[]
  className?: string
}) {
  return (
    <div role="tablist" className={cn('inline-flex flex-wrap gap-1 rounded-xl bg-slate-900/[0.05] p-1', className)}>
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          type="button"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-all',
            value === it.value ? 'bg-white text-navy-900 shadow-card' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {it.label}
          {it.count !== undefined && (
            <span className={cn('rounded-full px-1.5 text-[11px] tabular', value === it.value ? 'bg-brand-50 text-brand-700' : 'bg-slate-900/[0.06]')}>
              {it.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ AI тэмдэг
export function AiBadge({ engine, className }: { engine?: 'claude' | 'heuristic' | string | null; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full bg-ai-50 px-2 py-0.5 text-[11px] font-semibold text-ai-600', className)}>
      <Sparkles className="size-3" aria-hidden />
      {engine === 'heuristic' ? 'Скриптийн шалгалт' : 'AI шалгалт · Claude'}
    </span>
  )
}

// ------------------------------------------------------------------ States
export function LoadingState({ label = 'Ачаалж байна…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500" role="status">
      <Loader2 className="size-4 animate-spin text-brand-600" aria-hidden />
      {label}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-slate-900/[0.06]', className)} aria-hidden />
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-red-200 bg-red-50/70 px-6 py-10 text-center" role="alert">
      <AlertTriangle className="size-6 text-red-700" aria-hidden />
      <div>
        <p className="font-medium text-red-900">Өгөгдөл ачаалахад алдаа гарлаа</p>
        <p className="mt-1 text-sm text-red-800">{errorMessage(error)}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" icon={<RotateCcw className="size-4" />} onClick={onRetry}>
          Дахин оролдох
        </Button>
      )}
    </div>
  )
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <span className="mb-1 rounded-2xl bg-paper p-3.5 text-slate-400 ring-1 ring-line">{icon ?? <Inbox className="size-5" aria-hidden />}</span>
      <p className="font-medium text-slate-800">{title}</p>
      {description && <p className="max-w-md text-sm leading-relaxed text-slate-500">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function Notice({ tone = 'blue', title, children, icon }: { tone?: 'blue' | 'amber' | 'red' | 'green' | 'ai'; title?: string; children?: ReactNode; icon?: ReactNode }) {
  const cls = {
    blue: 'border-brand-100 bg-brand-50/70 text-brand-700',
    amber: 'border-accent-100 bg-accent-50 text-[#7a4b06]',
    red: 'border-red-200 bg-red-50 text-red-900',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    ai: 'border-ai-100 bg-ai-50/70 text-ai-600',
  }[tone]
  return (
    <div className={cn('flex gap-3 rounded-xl border px-4 py-3 text-sm', cls)} role={tone === 'red' ? 'alert' : 'status'}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5', 'leading-relaxed')}>{children}</div>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Dialog
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  size?: 'md' | 'lg' | 'xl'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className={cn(
        'm-auto w-[calc(100%-2rem)] rounded-2xl border border-line bg-white p-0 text-slate-800 shadow-2xl',
        { md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size],
      )}
    >
      {open && (
        <div className="animate-rise">
          <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-navy-900">{title}</h2>
              {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
            </div>
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Хаах">
              <X className="size-4" />
            </button>
          </div>
          {children && <div className="max-h-[68vh] overflow-y-auto px-6 pb-5">{children}</div>}
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-paper px-6 py-3.5">{footer}</div>}
        </div>
      )}
    </dialog>
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmVariant = 'primary',
  loading,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel: string
  confirmVariant?: ButtonVariant
  loading?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Болих
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm leading-relaxed text-slate-600">{description}</div>
    </Dialog>
  )
}

// ------------------------------------------------------------------ Table helpers
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">{children}</table>
    </div>
  )
}
export function Th({ children, className, ...props }: { children?: ReactNode; className?: string } & React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th className={cn('border-b border-line bg-paper px-4 py-3 text-[11px] font-semibold tracking-[0.08em] text-slate-500 uppercase', className)} {...props}>
      {children}
    </th>
  )
}
export function Td({ children, className, ...props }: { children?: ReactNode; className?: string } & React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={cn('border-b border-line/70 px-4 py-3 align-middle', className)} {...props}>
      {children}
    </td>
  )
}

// ------------------------------------------------------------------ Definition list
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[180px_1fr] sm:gap-4">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="text-sm whitespace-pre-line text-slate-900">{children}</dd>
    </div>
  )
}

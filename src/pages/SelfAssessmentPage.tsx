// Оюутны анхны нэвтрэлтийн өөрийн үнэлгээ (self-assessment) ба нарийн бичгийн харах хэсэг.
// Босго: «Дипломын төсөл бичиж, хамгаалах удирдамж» (МСМ, 2020) — 116 кредит, ҮГД ≥ 2.0, Нэгдсэн шалгалт ≥ 75.
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, CheckCircle2, GraduationCap, LogOut, Plus, Save, Trash2, UserPlus, X } from 'lucide-react'
import { useAuth, useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Notice,
  ProgressBar,
  Table,
  Td,
  Th,
} from '@/components/ui'
import { api, fieldErrors } from '@/lib/http'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage, formatDateTime } from '@/lib/utils'

// ------------------------------------------------------------------ төрөл, шошго
type Flag = 'gpa' | 'credits' | 'exam' | 'courses'
interface Thresholds {
  gpa: number
  credits: number
  exam: number
}
export interface SelfAssessment {
  id: number
  student_id: number
  gpa: number
  credits: number
  exam_score: number | null
  courses_taken: string[]
  courses_missing: string[]
  flags: Flag[]
  created_at: string
  updated_at: string
}

const FLAG_LABEL: Record<Flag, string> = {
  gpa: 'ҮГД 2.0-оос бага',
  credits: 'Кредит хүрэлцэхгүй',
  exam: 'Нэгдсэн шалгалтын оноо бага',
  courses: 'Холбоос хичээл дутуу',
}

const fmtGpa = (n: number) => n.toFixed(2)
/** «ISA331 Системийн шинжилгээ ба зохиомж» → код ба нэр */
const splitCourse = (c: string) => {
  const m = c.match(/^([A-Z]{2,5}\d{3})\s+(.+)$/)
  return m ? { code: m[1], name: m[2] } : { code: null, name: c }
}

// ------------------------------------------------------------------ жижиг бүрэлдэхүүн
function Section({ n, title, description, done, children }: { n: number; title: string; description?: string; done: boolean; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-white p-5 sm:p-6" aria-labelledby={`sa-${n}`}>
      <div className="flex items-start gap-3.5">
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors',
            done ? 'bg-emerald-600 text-white' : 'bg-brand-50 text-brand-700',
          )}
          aria-hidden
        >
          {done ? <CheckCircle2 className="size-4" /> : n}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`sa-${n}`} className="text-base font-bold text-black">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-[13px] text-slate-500">{description}</p>}
        </div>
      </div>
      <div className="mt-5 sm:pl-[46px]">{children}</div>
    </section>
  )
}

/** Шаардлагын шошго: хангасан бол ногоон, хангаагүй бол шар, хариулаагүй бол саарал */
function Requirement({ ok, children }: { ok: boolean | null; children: ReactNode }) {
  return (
    <p
      className={cn(
        'mt-1.5 inline-flex items-center gap-1.5 text-xs',
        ok === null ? 'text-slate-500' : ok ? 'text-emerald-700' : 'text-accent-600',
      )}
    >
      {ok === null ? null : ok ? <CheckCircle2 className="size-3.5" aria-hidden /> : <AlertTriangle className="size-3.5" aria-hidden />}
      {children}
    </p>
  )
}

function Choice({ checked, onClick, title, detail }: { checked: boolean; onClick: () => void; title: string; detail?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onClick}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors',
        checked ? 'border-brand-600 bg-brand-50/60 ring-1 ring-brand-600' : 'border-line bg-white hover:border-control hover:bg-paper',
      )}
    >
      <span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border', checked ? 'border-brand-600' : 'border-control')} aria-hidden>
        {checked && <span className="size-2 rounded-full bg-brand-600" />}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-navy-900">{title}</span>
        {detail && <span className="mt-0.5 block text-xs text-slate-500">{detail}</span>}
      </span>
    </button>
  )
}

// ------------------------------------------------------------------ оюутны асуулга
interface Form {
  gpa: string
  credits: string
  exam: 'taken' | 'not_yet' | ''
  exam_score: string
  courses: string[]
}

function toForm(a: SelfAssessment | null): Form {
  if (!a) return { gpa: '', credits: '', exam: '', exam_score: '', courses: [] }
  return {
    gpa: fmtGpa(a.gpa),
    credits: String(a.credits),
    exam: a.exam_score === null ? 'not_yet' : 'taken',
    exam_score: a.exam_score === null ? '' : String(a.exam_score),
    courses: a.courses_taken,
  }
}

const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')))

export function WelcomePage() {
  const me = useProfile()
  const { signOut, refreshProfile } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { data, loading, error, reload } = useAsync(
    () => api<{ assessment: SelfAssessment | null; courses: string[]; thresholds: Thresholds; year: string }>('/self-assessment/me'),
    [],
  )
  const [form, setForm] = useState<Form | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const f = form ?? toForm(data?.assessment ?? null)
  const set = (patch: Partial<Form>) => setForm({ ...f, ...patch })
  const t = data?.thresholds ?? { gpa: 2, credits: 116, exam: 75 }
  const gpa = num(f.gpa)
  const credits = num(f.credits)
  const examScore = num(f.exam_score)

  const steps = {
    study: gpa !== null && credits !== null,
    exam: f.exam === 'not_yet' || (f.exam === 'taken' && examScore !== null),
    courses: f.courses.length > 0 || (data?.courses.length ?? 0) === 0,
  }
  const doneCount = Object.values(steps).filter(Boolean).length
  const allDone = doneCount === 3

  // Урьдчилсан дүгнэлт (серверийн дүрэмтэй ижил)
  const unmet = useMemo(() => {
    const list: string[] = []
    if (gpa !== null && gpa < t.gpa) list.push(`ҮГД ${t.gpa.toFixed(1)}-оос бага`)
    if (credits !== null && credits < t.credits) list.push(`Хуримтлуулсан кредит ${t.credits}-аас бага`)
    if (f.exam === 'taken' && examScore !== null && examScore < t.exam) list.push(`Нэгдсэн шалгалтын оноо ${t.exam}-аас бага`)
    const missing = (data?.courses ?? []).filter((c) => !f.courses.includes(c))
    if (missing.length) list.push(`Холбоос хичээл дутуу: ${missing.join(', ')}`)
    return list
  }, [gpa, credits, examScore, f.exam, f.courses, data?.courses, t])

  if (loading && !data) return <LoadingState label="Асуулгыг ачаалж байна…" />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  const editing = Boolean(data.assessment)
  const firstName = me.full_name.trim().split(/\s+/).at(-1) ?? me.full_name

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!allDone) {
      toast.error('Бүх асуултад хариулна уу.')
      return
    }
    setSaving(true)
    setErrors({})
    try {
      await api('/self-assessment/me', {
        method: 'PUT',
        body: {
          gpa,
          credits,
          exam_score: f.exam === 'taken' ? examScore : null,
          courses_taken: f.courses,
        },
      })
      await refreshProfile()
      toast.success(editing ? 'Өөрийн үнэлгээ шинэчлэгдлээ.' : 'Баярлалаа! Хариулт тань хадгалагдлаа.')
      navigate('/', { replace: true })
    } catch (err) {
      setErrors(fieldErrors(err))
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const toggleCourse = (c: string) => set({ courses: f.courses.includes(c) ? f.courses.filter((x) => x !== c) : [...f.courses, c] })

  return (
    <div className="min-h-screen bg-paper">
      <header className="sticky top-0 z-10 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-[60px] max-w-[820px] items-center gap-2.5 px-4 sm:px-6">
          <span className="flex size-9 items-center justify-center rounded-full bg-brand-600 text-white" aria-hidden>
            <GraduationCap className="size-5" />
          </span>
          <span className="flex-1 text-base font-bold text-black">Дипломын явц</span>
          {editing ? (
            <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-black">
              <ArrowLeft className="size-4" aria-hidden /> Нүүр хуудас
            </Link>
          ) : (
            <Button variant="ghost" size="sm" icon={<LogOut className="size-4" />} onClick={signOut}>
              Гарах
            </Button>
          )}
        </div>
        <div className="mx-auto max-w-[820px] px-4 pb-3 sm:px-6">
          <div className="flex items-center gap-3">
            <ProgressBar value={doneCount} max={3} tone={allDone ? 'green' : 'navy'} className="flex-1" />
            <span className="text-xs font-medium text-slate-500 tabular">{doneCount}/3 хэсэг</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[820px] px-4 py-8 sm:px-6">
        <h1 className="text-[26px] leading-tight font-bold text-black sm:text-[30px]">{editing ? 'Хариултаа шинэчлэх' : `Тавтай морил, ${firstName}!`}</h1>

        <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
          <Section n={1} title="Суралцалтын үзүүлэлт" done={steps.study}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Field label="Үнэлгээний голч дүн (ҮГД)" error={errors.gpa}>
                  {(id) => (
                    <Input id={id} inputMode="decimal" value={f.gpa} onChange={(e) => set({ gpa: e.target.value })} placeholder="Жишээ нь 3.20" className="h-10" />
                  )}
                </Field>
                <Requirement ok={gpa === null ? null : gpa >= t.gpa}>Шаардлага: {t.gpa.toFixed(1)} ба түүнээс дээш</Requirement>
              </div>
              <div>
                <Field label="Хуримтлуулсан кредит" error={errors.credits}>
                  {(id) => (
                    <Input id={id} inputMode="numeric" value={f.credits} onChange={(e) => set({ credits: e.target.value })} placeholder="Жишээ нь 120" className="h-10" />
                  )}
                </Field>
                <Requirement ok={credits === null ? null : credits >= t.credits}>Шаардлага: хамгийн багадаа {t.credits} кредит</Requirement>
              </div>
            </div>
          </Section>

          <Section n={2} title="Нэгдсэн шалгалт" done={steps.exam}>
            <p className="text-sm font-medium text-navy-900">Нэгдсэн шалгалтаа өгсөн үү?</p>
            <div role="radiogroup" aria-label="Нэгдсэн шалгалт" className="mt-2 grid gap-2 sm:grid-cols-2">
              <Choice checked={f.exam === 'taken'} onClick={() => set({ exam: 'taken' })} title="Өгсөн" />
              <Choice checked={f.exam === 'not_yet'} onClick={() => set({ exam: 'not_yet', exam_score: '' })} title="Хараахан өгөөгүй" />
            </div>
            {f.exam === 'taken' && (
              <div className="mt-3 max-w-[220px]">
                <Field label="Шалгалтын оноо" error={errors.exam_score}>
                  {(id) => <Input id={id} inputMode="numeric" value={f.exam_score} onChange={(e) => set({ exam_score: e.target.value })} placeholder="0–100" className="h-10" />}
                </Field>
                <Requirement ok={examScore === null ? null : examScore >= t.exam}>Шаардлага: {t.exam} ба түүнээс дээш</Requirement>
              </div>
            )}
          </Section>

          <Section n={3} title="Үзсэн холбоос хичээлүүд" done={steps.courses}>
            {data.courses.length === 0 ? (
              <p className="text-sm text-slate-500">Тэнхим холбоос хичээлийн жагсаалт оруулаагүй байна.</p>
            ) : (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  {data.courses.map((c) => {
                    const on = f.courses.includes(c)
                    const { code, name } = splitCourse(c)
                    return (
                      <label
                        key={c}
                        className={cn(
                          'flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-sm transition-colors',
                          on ? 'border-brand-600 bg-brand-50/60 text-navy-900' : 'border-line text-slate-700 hover:bg-paper',
                        )}
                      >
                        <input type="checkbox" checked={on} onChange={() => toggleCourse(c)} className="size-4 shrink-0 accent-brand-600" />
                        <span className="min-w-0">
                          {code && <span className="block text-[11px] font-semibold tracking-wide text-slate-400">{code}</span>}
                          <span className="block font-medium">{name}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {f.courses.length}/{data.courses.length} хичээл сонгосон
                  </span>
                  <button
                    type="button"
                    className="font-medium text-brand-700 hover:underline"
                    onClick={() => set({ courses: f.courses.length === data.courses.length ? [] : [...data.courses] })}
                  >
                    {f.courses.length === data.courses.length ? 'Бүгдийг арилгах' : 'Бүгдийг үзсэн'}
                  </button>
                </div>
              </>
            )}
          </Section>

          {allDone &&
            (unmet.length === 0 ? (
              <Notice tone="green" title="Дипломын шаардлагыг хангаж байна" />
            ) : (
              <Notice tone="amber" title="Анхаарах зүйл байна">
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {unmet.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
                <p className="mt-2">Системийг ашиглаж болно. Нарийн бичиг тантай холбогдоно.</p>
              </Notice>
            ))}

          <div className="flex justify-end pt-2">
            <Button type="submit" size="lg" loading={saving} disabled={!allDone} icon={<Save className="size-4" />}>
              {editing ? 'Хадгалах' : 'Хадгалаад үргэлжлүүлэх'}
            </Button>
          </div>
        </form>
      </main>
    </div>
  )
}

// ------------------------------------------------------------------ нарийн бичиг, эрхлэгч: хариултууд
interface AssessmentRow extends SelfAssessment {
  student_name: string
  student_code: string
  student_email: string
  self_registered: boolean
}
interface Missing {
  id: number
  full_name: string
  student_code: string
  email: string
  self_registered: boolean
}

function Bad({ bad, children }: { bad: boolean; children: ReactNode }) {
  return <span className={cn('tabular', bad ? 'font-semibold text-red-700' : 'text-slate-800')}>{children}</span>
}

export function SelfAssessmentsPanel({ search }: { search: string }) {
  const { data, loading, error, reload } = useAsync(
    () => api<{ assessments: AssessmentRow[]; missing: Missing[]; courses: string[]; thresholds: Thresholds }>('/self-assessments'),
    [],
  )
  const [open, setOpen] = useState<AssessmentRow | null>(null)
  const [onlyFlagged, setOnlyFlagged] = useState(false)

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  const term = search.trim().toLowerCase()
  const rows = data.assessments
    .filter((a) => !onlyFlagged || a.flags.length > 0)
    .filter((a) => !term || `${a.student_name} ${a.student_code}`.toLowerCase().includes(term))
  const flagged = data.assessments.filter((a) => a.flags.length > 0).length
  const t = data.thresholds

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ['Бөглөсөн', data.assessments.length, 'text-black'],
            ['Анхаарах зүйлтэй', flagged, flagged ? 'text-accent-600' : 'text-black'],
            ['Хараахан бөглөөгүй', data.missing.length, 'text-black'],
          ] as const
        ).map(([label, n, cls]) => (
          <div key={label} className="rounded-xl border border-line bg-white px-4 py-3">
            <p className="text-xs text-slate-500">{label}</p>
            <p className={cn('mt-0.5 text-2xl font-bold tabular', cls)}>{n}</p>
          </div>
        ))}
      </div>
      <Card>
        <CardHeader
          title="Өөрийн үнэлгээний хариулт"
          description={`Шаардлага: ҮГД ≥ ${t.gpa.toFixed(1)}, кредит ≥ ${t.credits}, Нэгдсэн шалгалт ≥ ${t.exam}, холбоос хичээлүүд.`}
          actions={
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} className="size-4 accent-brand-600" />
              Зөвхөн анхаарах зүйлтэй
            </label>
          }
        />
        {rows.length === 0 ? (
          <EmptyState icon={<CheckCircle2 className="size-5" />} title={data.assessments.length ? 'Илэрц алга' : 'Хараахан хариулт ирээгүй'} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Оюутан</Th>
                <Th className="text-right">ҮГД</Th>
                <Th className="text-right">Кредит</Th>
                <Th className="text-right">Шалгалт</Th>
                <Th>Хичээл</Th>
                <Th>Тэмдэглэгээ</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="cursor-pointer hover:bg-paper" onClick={() => setOpen(a)}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar name={a.student_name} size="sm" />
                      <div className="leading-tight">
                        <p className="text-[13px] font-medium text-slate-900">{a.student_name}</p>
                        <p className="text-xs text-slate-500">
                          {a.student_code}
                          {a.self_registered && ' · өөрөө бүртгүүлсэн'}
                        </p>
                      </div>
                    </div>
                  </Td>
                  <Td className="text-right text-[13px]">
                    <Bad bad={a.flags.includes('gpa')}>{fmtGpa(a.gpa)}</Bad>
                  </Td>
                  <Td className="text-right text-[13px]">
                    <Bad bad={a.flags.includes('credits')}>{a.credits}</Bad>
                  </Td>
                  <Td className="text-right text-[13px]">{a.exam_score === null ? <span className="text-slate-400">өгөөгүй</span> : <Bad bad={a.flags.includes('exam')}>{a.exam_score}</Bad>}</Td>
                  <Td className="text-[13px]">
                    <Bad bad={a.flags.includes('courses')}>
                      {a.courses_taken.length}/{a.courses_taken.length + a.courses_missing.length}
                    </Bad>
                  </Td>
                  <Td>
                    {a.flags.length === 0 ? (
                      <Badge tone="green" dot>
                        Хангасан
                      </Badge>
                    ) : (
                      <div className="flex max-w-[260px] flex-wrap gap-1">
                        {a.flags.map((fl) => (
                          <Badge key={fl} tone="amber">
                            {FLAG_LABEL[fl]}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {data.missing.length > 0 && (
        <Card>
          <CardHeader title="Хараахан бөглөөгүй оюутнууд" />
          <ul className="divide-y divide-line">
            {data.missing.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                <Avatar name={m.full_name} size="sm" />
                <span className="flex-1 text-[13px] font-medium text-slate-800">{m.full_name}</span>
                {m.self_registered && (
                  <Badge tone="blue">
                    <UserPlus className="size-3" aria-hidden /> Өөрөө бүртгүүлсэн
                  </Badge>
                )}
                <span className="text-xs text-slate-500">{m.student_code}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <AssessmentDialog row={open} onClose={() => setOpen(null)} />
    </div>
  )
}

function AssessmentDialog({ row, onClose }: { row: AssessmentRow | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(row)} onClose={onClose} size="lg" title={row?.student_name ?? ''} description={row ? `${row.student_code} · ${row.student_email}` : undefined}>
      {row && (
        <div className="space-y-5 text-[13.5px]">
          {row.flags.length > 0 ? (
            <Notice tone="amber" title="Анхаарах зүйл">
              {row.flags.map((fl) => FLAG_LABEL[fl]).join(' · ')}
            </Notice>
          ) : (
            <Notice tone="green">Дипломын үндсэн шаардлагуудыг хангаж байна (оюутны өөрийн хариултаар).</Notice>
          )}
          <dl className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ['ҮГД', fmtGpa(row.gpa)],
                ['Кредит', String(row.credits)],
                ['Нэгдсэн шалгалт', row.exam_score === null ? 'Хараахан өгөөгүй' : `${row.exam_score} оноо`],
                ['Шинэчилсэн', formatDateTime(row.updated_at)],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-paper px-3 py-2.5 ring-1 ring-line">
                <dt className="text-[11px] text-slate-500">{k}</dt>
                <dd className="mt-0.5 font-medium text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Холбоос хичээл</p>
            <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {row.courses_taken.map((c) => (
                <li key={c} className="flex items-center gap-2 text-slate-700">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden /> {c}
                </li>
              ))}
              {row.courses_missing.map((c) => (
                <li key={c} className="flex items-center gap-2 font-medium text-red-700">
                  <X className="size-4 shrink-0" aria-hidden /> {c}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Dialog>
  )
}

// ------------------------------------------------------------------ тохиргоо: холбоос хичээлийн жагсаалт
export function PrerequisiteCoursesCard() {
  const toast = useToast()
  const { data, loading, reload } = useAsync(() => api<{ courses: string[] }>('/self-assessments'), [])
  const [list, setList] = useState<string[] | null>(null)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (loading && !data) return null
  if (!data) return null
  const courses = list ?? data.courses

  function add() {
    const v = draft.trim()
    if (v.length < 2) return
    if (courses.some((c) => c.toLowerCase() === v.toLowerCase())) {
      setErr('Энэ хичээл жагсаалтад байна.')
      return
    }
    setErr(null)
    setList([...courses, v])
    setDraft('')
  }

  async function save() {
    setSaving(true)
    try {
      await api('/self-assessment/courses', { method: 'PUT', body: { courses } })
      toast.success('Холбоос хичээлийн жагсаалт хадгалагдлаа.')
      setList(null)
      await reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="mb-6">
      <CardHeader
        title="Холбоос хичээлүүд"
        actions={
          <Button onClick={() => void save()} loading={saving} disabled={list === null} icon={<Save className="size-4" />}>
            Хадгалах
          </Button>
        }
      />
      <div className="px-5 pb-5">
        <ul className="divide-y divide-line rounded-xl border border-line">
          {courses.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">Жагсаалт хоосон байна.</li>}
          {courses.map((c, i) => (
            <li key={c} className="flex items-center gap-3 px-4 py-2.5">
              <span className="w-5 text-xs text-slate-400 tabular">{i + 1}</span>
              <span className="flex-1 text-sm text-navy-900">{c}</span>
              <button
                type="button"
                onClick={() => setList(courses.filter((x) => x !== c))}
                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                aria-label={`«${c}» хичээлийг хасах`}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
            }}
            placeholder="Хичээлийн нэр"
            aria-label="Шинэ холбоос хичээл"
          />
          <Button variant="secondary" icon={<Plus className="size-4" />} onClick={add} disabled={draft.trim().length < 2}>
            Нэмэх
          </Button>
        </div>
        {err && <p className="mt-1.5 text-xs text-red-700">{err}</p>}
      </div>
    </Card>
  )
}

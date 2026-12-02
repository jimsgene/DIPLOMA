import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, GraduationCap, Sparkles } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { Button, Field, Input, Notice } from '@/components/ui'
import { api, fieldErrors } from '@/lib/http'
import { errorMessage } from '@/lib/utils'

// Сервер /login#ms_error=... гэж буцаадаг алдааны тайлбар
const MS_ERRORS: Record<string, string> = {
  disabled: 'Microsoft 365-аар нэвтрэх тохиргоо хараахан хийгдээгүй байна. Имэйл, нууц үгээрээ нэвтэрнэ үү.',
  denied: 'Microsoft-ын нэвтрэлтийг цуцаллаа.',
  state: 'Нэвтрэх хугацаа дууссан байна. Дахин оролдоно уу.',
  tenant: 'Зөвхөн СЭЗИС-ийн Microsoft 365 бүртгэлээр нэвтэрнэ.',
  domain: 'Зөвхөн сургуулийн (@ufe.edu.mn) имэйлээр нэвтэрнэ.',
  not_registered: 'Таны сургуулийн имэйл системд бүртгэлгүй байна. Тэнхимийн нарийн бичигт хандана уу.',
  mismatch: 'Энэ бүртгэл өөр Microsoft бүртгэлтэй холбогдсон байна. Тэнхимийн нарийн бичигт хандана уу.',
  inactive: 'Таны бүртгэл идэвхгүй байна. Тэнхимийн нарийн бичигт хандана уу.',
  failed: 'Microsoft-оор нэвтрэхэд алдаа гарлаа. Дахин оролдоно уу.',
}

function MicrosoftLogo() {
  return (
    <svg viewBox="0 0 21 21" className="size-4" aria-hidden>
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  )
}

const STAGES = ['Бүртгэл', 'Сэдэв', 'I үзлэг', 'II үзлэг', 'III үзлэг', 'Урьдчилсан', 'Хамгаалалт']

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[1.15fr_1fr]">
      <div className="relative hidden overflow-hidden bg-navy-950 p-12 text-white lg:flex lg:flex-col">
        <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_30%_40%,black,transparent_75%)]" aria-hidden />
        <div className="absolute -top-40 -right-32 size-[520px] rounded-full bg-brand-600/30 blur-3xl" aria-hidden />
        <div className="absolute -bottom-48 -left-24 size-[440px] rounded-full bg-ai-500/20 blur-3xl" aria-hidden />

        <div className="relative flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15 backdrop-blur">
            <GraduationCap className="size-5 text-accent-400" aria-hidden />
          </span>
          <div className="leading-tight">
            <p className="font-display text-[15px] font-semibold">Дипломын явц</p>
            <p className="text-[13px] text-slate-400">СЭЗИС · Мэдээллийн системийн менежментийн тэнхим</p>
          </div>
        </div>

        <div className="relative mt-auto max-w-xl">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs text-slate-200 ring-1 ring-white/15">
            <Sparkles className="size-3.5 text-accent-400" aria-hidden /> Forms, Teams, Excel-ийг нэг дор
          </p>
          <h2 className="font-display text-[44px] leading-[1.05] font-semibold">
            Сэдвээс хамгаалалт хүртэлх <span className="text-accent-400">бүх алхам</span> нэг дор.
          </h2>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-slate-300">
            Оюутан материалаа илгээнэ, AI шаардлагад хэр нийцэж буйг шалгана, багш оноо, feedback-ээ шууд өгнө. Дүн автоматаар нэгтгэгдэнэ.
          </p>
        </div>

        <ol className="relative mt-12 flex items-center gap-0" aria-label="Дипломын үе шат">
          {STAGES.map((s, i) => (
            <li key={s} className="flex flex-1 flex-col items-start">
              <div className="flex w-full items-center">
                <span
                  className={
                    'size-2.5 shrink-0 rounded-full ring-4 ' +
                    (i < 3 ? 'bg-accent-400 ring-accent-400/20' : i === 3 ? 'bg-white ring-white/20' : 'bg-white/25 ring-transparent')
                  }
                />
                {i < STAGES.length - 1 && <span className={'h-px flex-1 ' + (i < 3 ? 'bg-accent-400/60' : 'bg-white/15')} />}
              </div>
              <span className={'mt-3 text-[11px] ' + (i <= 3 ? 'text-slate-200' : 'text-slate-500')}>{s}</span>
            </li>
          ))}
        </ol>
        <p className="relative mt-10 text-xs text-slate-500">© {new Date().getFullYear()} СЭЗИС, МСМ-ийн тэнхим</p>
      </div>

      <div className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-[380px] animate-rise">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-navy-900">
              <GraduationCap className="size-5 text-accent-400" aria-hidden />
            </span>
            <p className="font-display text-sm font-semibold text-navy-900">Дипломын явц</p>
          </div>
          <h1 className="font-display text-[28px] font-semibold text-navy-900">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  )
}

export function LoginPage() {
  const { profile, signIn, signInWithMicrosoft, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [microsoft, setMicrosoft] = useState(false)
  const [msBusy, setMsBusy] = useState(false)
  const handled = useRef(false)

  useEffect(() => {
    api<{ microsoft: boolean }>('/auth/providers')
      .then((p) => setMicrosoft(p.microsoft))
      .catch(() => setMicrosoft(false))
  }, [])

  // Microsoft-оос буцаж ирэхэд: #ms=<нэг удаагийн код> эсвэл #ms_error=<шалтгаан>
  useEffect(() => {
    if (handled.current) return
    const hash = new URLSearchParams(window.location.hash.slice(1))
    const code = hash.get('ms')
    const msError = hash.get('ms_error')
    if (!code && !msError) return
    handled.current = true
    window.history.replaceState(null, '', window.location.pathname)
    if (msError) {
      setError(MS_ERRORS[msError] ?? MS_ERRORS.failed)
      return
    }
    setMsBusy(true)
    signInWithMicrosoft(code!)
      .then(() => navigate('/', { replace: true }))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setMsBusy(false))
  }, [signInWithMicrosoft, navigate])

  if (!loading && profile) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setFields({})
    if (!email.trim() || !password) {
      setError('Имэйл болон нууц үгээ оруулна уу.')
      return
    }
    setSubmitting(true)
    try {
      await signIn(email.trim(), password)
      navigate('/', { replace: true })
    } catch (err) {
      setFields(fieldErrors(err))
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Системд нэвтрэх"
      subtitle={microsoft ? 'Сургуулийн Microsoft 365 бүртгэлээрээ, эсвэл тэнхимээс олгосон нууц үгээр нэвтэрнэ үү.' : 'Тэнхимээс олгосон имэйл, нууц үгээ ашиглан нэвтэрнэ үү.'}
    >
      {microsoft && (
        <>
          <Button
            variant="secondary"
            size="lg"
            className="w-full"
            loading={msBusy}
            icon={<MicrosoftLogo />}
            onClick={() => {
              setMsBusy(true)
              window.location.assign('/api/auth/microsoft/start')
            }}
          >
            Microsoft 365-аар нэвтрэх
          </Button>
          <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-line" />
            эсвэл нууц үгээр
            <span className="h-px flex-1 bg-line" />
          </div>
        </>
      )}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Имэйл хаяг" required error={fields.email}>
          {(id) => (
            <Input id={id} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@ufe.edu.mn" />
          )}
        </Field>
        <Field label="Нууц үг" required error={fields.password}>
          {(id) => <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
        <Button type="submit" size="lg" className="w-full" loading={submitting}>
          Нэвтрэх
          {!submitting && <ArrowRight className="size-4" aria-hidden />}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">Бүртгэлгүй бол тэнхимийн нарийн бичигт хандана уу.</p>
    </AuthShell>
  )
}

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, GraduationCap, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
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

const STAGES = ['Бүртгэл', 'Сэдэв', 'I–III үзлэг', 'Урьдчилсан', 'Шүүмж', 'Хамгаалалт']

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white">
      <header className="flex h-[60px] items-center gap-2.5 border-b border-line px-4 sm:px-6">
        <span className="flex size-9 items-center justify-center rounded-full bg-brand-600 text-white" aria-hidden>
          <GraduationCap className="size-5" />
        </span>
        <span className="leading-tight">
          <span className="block text-base font-bold text-black">Дипломын явц</span>
          <span className="hidden text-xs text-slate-500 sm:block">СЭЗИС · Мэдээллийн системийн менежментийн тэнхим</span>
        </span>
      </header>

      <main className="mx-auto max-w-[1100px] px-4 py-6 sm:px-6 sm:py-8">
        <section className="flex items-center justify-between gap-6 rounded-lg bg-muted px-5 py-6 sm:px-8">
          <div className="min-w-0">
            <h1 className="text-[22px] leading-tight font-bold text-black sm:text-[26px]">Дипломын ажлын явцын систем</h1>
            <p className="mt-2 max-w-2xl text-sm font-semibold text-slate-500 sm:text-base">
              Сэдвээс хамгаалалт хүртэлх бүх алхам нэг дор: материал илгээх, AI шалгалт, багшийн үнэлгээ, дүнгийн нэгтгэл.
            </p>
          </div>
          <span className="hidden size-[88px] shrink-0 items-center justify-center rounded-full bg-brand-500 text-white sm:flex" aria-hidden>
            <GraduationCap className="size-11" />
          </span>
        </section>

        <div className="mt-4 flex items-start gap-3 rounded-lg bg-brand-100 px-4 py-3.5 text-sm text-brand-700">
          <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Google Forms, Teams, Excel-ийг орлоно. Бүртгэлгүй бол тэнхимийн нарийн бичигт хандана уу.</p>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,420px)_1fr] md:items-start">
          <section className="rounded-lg border border-line bg-white p-5 animate-rise sm:p-6">
            <h2 className="text-xl font-bold text-black">{title}</h2>
            <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </section>

          <section className="hidden rounded-lg border border-line md:block" aria-label="Дипломын үе шат">
            <p className="border-b border-line px-5 py-4 text-sm font-bold text-black">Дипломын үе шат</p>
            <ol>
              {STAGES.map((st, i) => (
                <li key={st} className={cn('flex items-center gap-3 px-5 py-3 text-sm', i % 2 === 0 && 'bg-paper')}>
                  <span className="flex size-6 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{i + 1}</span>
                  <span className="text-navy-900">{st}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <p className="mt-10 text-center text-xs text-slate-400">© {new Date().getFullYear()} СЭЗИС, МСМ-ийн тэнхим</p>
      </main>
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
  const [canReset, setCanReset] = useState(false)
  const [msBusy, setMsBusy] = useState(false)
  const handled = useRef(false)

  useEffect(() => {
    api<{ microsoft: boolean; password_reset?: boolean }>('/auth/providers')
      .then((p) => {
        setMicrosoft(p.microsoft)
        setCanReset(Boolean(p.password_reset))
      })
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
          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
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
        {canReset && (
          <div className="-mt-2 text-right">
            <Link to="/forgot" className="text-sm font-medium text-brand-700 hover:underline">
              Нууц үгээ мартсан уу?
            </Link>
          </div>
        )}
        {error && <Notice tone="red">{error}</Notice>}
        <Button type="submit" size="lg" className="w-full" loading={submitting}>
          Нэвтрэх
          {!submitting && <ArrowRight className="size-4" aria-hidden />}
        </Button>
      </form>
    </AuthShell>
  )
}

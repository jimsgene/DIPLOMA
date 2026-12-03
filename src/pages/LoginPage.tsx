import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, GraduationCap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth, type MicrosoftOtp } from '@/auth/AuthProvider'
import { Button, Field, Input, Notice } from '@/components/ui'
import { api, fieldErrors } from '@/lib/http'
import { errorMessage } from '@/lib/utils'

// Сервер /login#ms_error=... гэж буцаадаг алдааны тайлбар
const MS_ERRORS: Record<string, string> = {
  disabled: 'Microsoft 365-аар нэвтрэх тохиргоо хараахан хийгдээгүй байна. Имэйл, нууц үгээрээ нэвтэрнэ үү.',
  denied: 'Microsoft-ын нэвтрэлтийг цуцаллаа.',
  state: 'Нэвтрэх хугацаа дууссан байна. Дахин оролдоно уу.',
  tenant: 'Зөвхөн СЭЗИС-ийн Microsoft 365 бүртгэлээр нэвтэрнэ.',
  domain: 'Зөвхөн сургуулийн имэйлээр нэвтэрнэ.',
  not_registered: 'Таны сургуулийн имэйл системд бүртгэлгүй байна. Эхлээд бүртгүүлэх эсвэл тэнхимийн нарийн бичигт хандана уу.',
  mismatch: 'Энэ бүртгэл өөр Microsoft бүртгэлтэй холбогдсон байна. Тэнхимийн нарийн бичигт хандана уу.',
  inactive: 'Таны бүртгэл идэвхгүй байна. Тэнхимийн нарийн бичигт хандана уу.',
  failed: 'Microsoft-оор нэвтрэхэд алдаа гарлаа. Дахин оролдоно уу.',
}

interface Providers {
  microsoft: boolean
  password_reset?: boolean
  signup?: boolean
  signup_domains?: string[]
}

function useProviders() {
  const [p, setP] = useState<Providers | null>(null)
  useEffect(() => {
    api<Providers>('/auth/providers')
      .then(setP)
      .catch(() => setP({ microsoft: false }))
  }, [])
  return p
}

function MicrosoftLogo() {
  return (
    <svg viewBox="0 0 21 21" className="size-[18px]" aria-hidden>
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  )
}

/** Нэвтрэх, бүртгүүлэх, нууц үг сэргээх хуудасны нийтлэг төв карт */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-4 py-10">
      <main className="w-full max-w-[400px] animate-rise">
        <section className="rounded-b-[5px] border-t-[5px] border-t-brand-600 bg-white px-6 pt-8 pb-6 shadow-card sm:px-8">
          <div className="flex flex-col items-center text-center">
            <span className="flex size-14 items-center justify-center rounded-xl bg-brand-600 text-white" aria-hidden>
              <GraduationCap className="size-7" />
            </span>
            <h1 className="mt-4 text-[22px] leading-tight font-bold text-heading">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>}
          </div>
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 text-center text-xs leading-relaxed text-slate-500">{footer}</div>}
        </section>
        <p className="mt-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} СЭЗИС · Мэдээллийн системийн менежментийн тэнхим</p>
      </main>
    </div>
  )
}

const authInput = 'h-11 border-transparent bg-muted text-[15px] focus:bg-white'

function PasswordInput({ id, value, onChange, autoComplete }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Нууц үг"
        className={cn(authInput, 'pr-11')}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-navy-900"
        aria-label={show ? 'Нууц үгийг нуух' : 'Нууц үгийг харуулах'}
      >
        {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  )
}

/** «эсвэл» хуваагч ба Microsoft 365 товч */
function MicrosoftSection({ enabled, onDisabled, busy, setBusy }: { enabled: boolean; onDisabled: () => void; busy: boolean; setBusy: (b: boolean) => void }) {
  return (
    <>
      <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-line" />
        эсвэл
        <span className="h-px flex-1 bg-line" />
      </div>
      <Button
        variant="ink"
        size="lg"
        className="h-11 w-full text-[15px]"
        loading={busy}
        icon={<MicrosoftLogo />}
        onClick={() => {
          if (!enabled) return onDisabled()
          setBusy(true)
          window.location.assign('/api/auth/microsoft/start')
        }}
      >
        Microsoft 365-аар нэвтрэх
      </Button>
    </>
  )
}

function useRedirectIfSignedIn() {
  const { profile, loading } = useAuth()
  const location = useLocation()
  if (loading || !profile) return null
  const from = (location.state as { from?: string } | null)?.from
  return <Navigate to={from && from !== '/login' && from !== '/signup' ? from : '/'} replace />
}

export function LoginPage() {
  const { signIn, signInWithMicrosoft, verifyMicrosoftOtp } = useAuth()
  const navigate = useNavigate()
  const providers = useProviders()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [msBusy, setMsBusy] = useState(false)
  const [otp, setOtp] = useState<MicrosoftOtp | null>(null)
  const [otpCode, setOtpCode] = useState('')
  const handled = useRef(false)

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
      .then(setOtp)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setMsBusy(false))
  }, [signInWithMicrosoft])

  const redirect = useRedirectIfSignedIn()
  if (redirect) return redirect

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

  async function onVerify(e: FormEvent) {
    e.preventDefault()
    if (!otp) return
    setError(null)
    setFields({})
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setFields({ code: '6 оронтой кодоо оруулна уу.' })
      return
    }
    setSubmitting(true)
    try {
      await verifyMicrosoftOtp(otp.challenge, otpCode.trim())
      navigate('/', { replace: true })
    } catch (err) {
      const f = fieldErrors(err)
      if (f.code) setFields(f)
      else {
        setOtp(null)
        setError(errorMessage(err))
      }
      setOtpCode('')
    } finally {
      setSubmitting(false)
    }
  }

  if (otp) {
    return (
      <AuthShell title="Нэвтрэх код" subtitle={`${otp.email} хаяг руу илгээлээ`}>
        <form onSubmit={onVerify} className="space-y-4" noValidate>
          <Field label="6 оронтой код" error={fields.code}>
            {(id) => (
              <Input
                id={id}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                placeholder="000000"
                className={cn(authInput, 'text-center font-mono text-lg tracking-[0.5em]')}
              />
            )}
          </Field>
          {error && <Notice tone="red">{error}</Notice>}
          <Button type="submit" size="lg" className="h-11 w-full text-[15px]" loading={submitting}>
            Баталгаажуулах
          </Button>
          <button
            type="button"
            onClick={() => {
              setOtp(null)
              setOtpCode('')
              setFields({})
            }}
            className="w-full text-center text-[13px] text-slate-500 hover:text-brand-700 hover:underline"
          >
            Буцах
          </button>
        </form>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Системд нэвтрэх"
      footer={
        providers?.signup ? (
          <>
            Бүртгэлгүй юу?{' '}
            <Link to="/signup" className="font-semibold text-brand-700 hover:underline">
              Оюутнаар бүртгүүлэх
            </Link>
          </>
        ) : (
          'Бүртгэлтэй холбоотой асуудлаар тэнхимийн нарийн бичигт хандана уу.'
        )
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Имэйл" error={fields.email}>
          {(id) => (
            <Input id={id} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@ufe.edu.mn" className={authInput} />
          )}
        </Field>
        <Field label="Нууц үг" error={fields.password}>
          {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="current-password" />}
        </Field>
        {providers?.password_reset && (
          <div className="-mt-1 text-right">
            <Link to="/forgot" className="text-[13px] text-slate-500 hover:text-brand-700 hover:underline">
              Нууц үгээ мартсан уу?
            </Link>
          </div>
        )}
        {error && <Notice tone="red">{error}</Notice>}
        <Button type="submit" size="lg" className="h-11 w-full text-[15px]" loading={submitting}>
          Нэвтрэх
        </Button>
      </form>
      <MicrosoftSection enabled={Boolean(providers?.microsoft)} onDisabled={() => setError(MS_ERRORS.disabled)} busy={msBusy} setBusy={setMsBusy} />
    </AuthShell>
  )
}

/** Имэйлийн @-ийн өмнөх хэсгээс оюутны код (серверийн дүрэмтэй ижил) */
function studentCodeOf(email: string): string | null {
  const local = email.trim().split('@')[0]?.toUpperCase() ?? ''
  return /^(?=.*\d)(?=.*[A-Z])[A-Z0-9]{6,12}$/.test(local) ? local : null
}

export function SignupPage() {
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const providers = useProviders()
  const [lastName, setLastName] = useState('')
  const [firstName, setFirstName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [msBusy, setMsBusy] = useState(false)

  const redirect = useRedirectIfSignedIn()
  if (redirect) return redirect

  const domain = providers?.signup_domains?.[0]
  const code = studentCodeOf(email)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const f: Record<string, string> = {}
    if (lastName.trim().length < 2) f.last_name = 'Овгоо оруулна уу.'
    if (firstName.trim().length < 2) f.first_name = 'Нэрээ оруулна уу.'
    if (!email.trim()) f.email = 'Сургуулийн имэйлээ оруулна уу.'
    if (password.length < 8) f.password = 'Нууц үг хамгийн багадаа 8 тэмдэгт байна.'
    setFields(f)
    if (Object.keys(f).length) return
    setSubmitting(true)
    try {
      await signUp({ full_name: `${lastName.trim()} ${firstName.trim()}`, email: email.trim(), password })
      navigate('/welcome', { replace: true })
    } catch (err) {
      const { full_name, ...rest } = fieldErrors(err)
      setFields(full_name ? { ...rest, first_name: full_name } : rest)
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const footer = (
    <>
      Бүртгэлтэй юу?{' '}
      <Link to="/login" className="font-semibold text-brand-700 hover:underline">
        Нэвтрэх
      </Link>
    </>
  )

  if (providers && !providers.signup) {
    return (
      <AuthShell title="Бүртгэл хаалттай" footer={footer}>
        <Notice tone="amber">Нарийн бичиг бүртгэлийг нээсний дараа бүртгүүлнэ.</Notice>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Шинэ бүртгэл үүсгэх"
      footer={
        <>
          <p>Бүртгүүлснээр та оруулсан мэдээллээ үнэн зөв гэдгийг баталж байна.</p>
          <p className="mt-3">{footer}</p>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Овог" error={fields.last_name}>
            {(id) => <Input id={id} autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Батын" className={authInput} />}
          </Field>
          <Field label="Нэр" error={fields.first_name}>
            {(id) => <Input id={id} autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="Сараа" className={authInput} />}
          </Field>
        </div>
        <Field
          label="Сургуулийн имэйл"
          error={fields.email}
          hint={code ? `Оюутны код: ${code}` : undefined}
        >
          {(id) => (
            <Input
              id={id}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={`b23fa0101@${domain ?? 'ufenu.edu.mn'}`}
              className={authInput}
            />
          )}
        </Field>
        <Field label="Нууц үг" error={fields.password}>
          {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="new-password" />}
        </Field>
        {error && !Object.keys(fields).length && <Notice tone="red">{error}</Notice>}
        <Button type="submit" size="lg" className="h-11 w-full text-[15px]" loading={submitting}>
          Бүртгэл үүсгэх
        </Button>
      </form>
      <MicrosoftSection enabled={Boolean(providers?.microsoft)} onDisabled={() => setError(MS_ERRORS.disabled)} busy={msBusy} setBusy={setMsBusy} />
    </AuthShell>
  )
}

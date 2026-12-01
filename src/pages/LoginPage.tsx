import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { GraduationCap, LogIn } from 'lucide-react'
import { useAuth, HOME_BY_ROLE } from '@/auth/AuthProvider'
import { Button, Field, Input, Notice } from '@/components/ui'
import { isSupabaseConfigured } from '@/lib/supabase'
import { errorMessage } from '@/lib/utils'

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="hidden flex-col justify-between bg-navy-900 p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-md bg-white/10">
            <GraduationCap className="size-5 text-accent-500" aria-hidden />
          </span>
          <div className="leading-tight">
            <p className="font-semibold">Дипломын явц</p>
            <p className="text-sm text-slate-300">СЭЗИС · Мэдээллийн системийн менежментийн тэнхим</p>
          </div>
        </div>
        <div className="max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">Дипломын төслийн явцыг нэг дороос хянах систем</h2>
          <ul className="mt-6 space-y-3 text-sm text-slate-300">
            <li>— Сэдэв санал болгох, батлуулах</li>
            <li>— Удирдагч, шүүмжлэгч хуваарилах</li>
            <li>— I, II, III үзлэгийн оноо, тайлбар</li>
            <li>— Онооны нэгдсэн тайлан</li>
          </ul>
        </div>
        <p className="text-xs text-slate-400">© {new Date().getFullYear()} СЭЗИС, МСМ-ийн тэнхим</p>
      </div>
      <div className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <GraduationCap className="size-8 text-navy-900" aria-hidden />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  )
}

export function LoginPage() {
  const { session, profile, signIn, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!loading && session && profile) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/' ? from : HOME_BY_ROLE[profile.role]} replace />
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!email.trim() || !password) {
      setError('Имэйл болон нууц үгээ оруулна уу.')
      return
    }
    setSubmitting(true)
    try {
      await signIn(email.trim(), password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell title="Системд нэвтрэх" subtitle="Сургуулийн имэйл хаяг, нууц үгээ ашиглан нэвтэрнэ үү.">
      {!isSupabaseConfigured && (
        <div className="mb-6">
          <Notice tone="amber" title="Өгөгдлийн сан тохируулагдаагүй байна">
            <code>.env</code> файлд <code>VITE_SUPABASE_URL</code> болон <code>VITE_SUPABASE_ANON_KEY</code>-г тохируулаад серверээ дахин эхлүүлнэ үү. Дэлгэрэнгүйг README-с харна уу.
          </Notice>
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Имэйл хаяг" required>
          {(id) => (
            <Input id={id} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@ufe.edu.mn" />
          )}
        </Field>
        <Field label="Нууц үг" required>
          {(id) => (
            <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
        <Button type="submit" className="w-full" loading={submitting} disabled={!isSupabaseConfigured} icon={<LogIn className="size-4" />}>
          Нэвтрэх
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Оюутан бүртгэлгүй бол{' '}
        <Link to="/signup" className="font-medium text-brand-600 hover:underline">
          бүртгүүлэх
        </Link>
      </p>
    </AuthShell>
  )
}

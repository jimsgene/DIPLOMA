// FR-USR-03: нууц үг сэргээх — имэйлээр 30 минутын нэг удаагийн холбоос
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, MailCheck } from 'lucide-react'
import { Button, Field, Input, Notice } from '@/components/ui'
import { api, fieldErrors } from '@/lib/http'
import { errorMessage } from '@/lib/utils'
import { AuthShell } from '@/pages/LoginPage'

const BackToLogin = () => (
  <Link to="/login" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
    <ArrowLeft className="size-4" aria-hidden /> Нэвтрэх хуудас руу буцах
  </Link>
)

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!email.trim()) {
      setError('Имэйл хаягаа оруулна уу.')
      return
    }
    setBusy(true)
    try {
      await api('/auth/forgot', { method: 'POST', body: { email: email.trim() } })
      setSent(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <AuthShell title="Имэйлээ шалгана уу" subtitle="Хэрэв энэ хаяг системд бүртгэлтэй бол нууц үг сэргээх холбоос илгээгдлээ.">
        <Notice tone="blue">
          <span className="flex items-start gap-2">
            <MailCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            Холбоос 30 минутын дотор, нэг л удаа ажиллана. Имэйл ирэхгүй бол «Spam» хавтсаа шалгах эсвэл тэнхимийн нарийн бичигт хандана уу.
          </span>
        </Notice>
        <BackToLogin />
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Нууц үг сэргээх" subtitle="Бүртгэлтэй имэйл хаягаа оруулна уу. Шинэ нууц үг тохируулах холбоос имэйлээр очно.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Имэйл хаяг" required>
          {(id) => <Input id={id} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@ufe.edu.mn" />}
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Холбоос илгээх
        </Button>
      </form>
      <BackToLogin />
    </AuthShell>
  )
}

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const [token, setToken] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string, string>>({})

  // Токен #token=... хэлбэрээр ирнэ (серверийн лог, Referer-т орохгүй); уншаад хаягаас арилгана
  useEffect(() => {
    const t = new URLSearchParams(window.location.hash.slice(1)).get('token')
    setToken(t)
    if (t) window.history.replaceState(null, '', window.location.pathname)
  }, [])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setFields({})
    if (password.length < 8) {
      setFields({ new_password: 'Нууц үг хамгийн багадаа 8 тэмдэгт байна.' })
      return
    }
    if (password !== confirm) {
      setFields({ confirm: 'Нууц үг таарахгүй байна.' })
      return
    }
    setBusy(true)
    try {
      await api('/auth/reset', { method: 'POST', body: { token, new_password: password } })
      setDone(true)
    } catch (err) {
      setFields(fieldErrors(err))
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <AuthShell title="Нууц үг шинэчлэгдлээ" subtitle="Шинэ нууц үгээрээ нэвтэрнэ үү.">
        <Button size="lg" className="w-full" onClick={() => navigate('/login', { replace: true })}>
          Нэвтрэх
        </Button>
      </AuthShell>
    )
  }

  if (token === null) {
    return (
      <AuthShell title="Холбоос буруу байна" subtitle="Имэйлээр ирсэн холбоосыг бүтнээр нь нээнэ үү, эсвэл шинээр хүсэлт илгээнэ үү.">
        <Link to="/forgot">
          <Button size="lg" className="w-full">
            Шинэ холбоос авах
          </Button>
        </Link>
        <BackToLogin />
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Шинэ нууц үг" subtitle="Хамгийн багадаа 8 тэмдэгттэй, бусдад таагдахааргүй нууц үг сонгоно уу.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Шинэ нууц үг" required error={fields.new_password}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <Field label="Шинэ нууц үгээ давтах" required error={fields.confirm}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Нууц үг хадгалах
        </Button>
      </form>
      <BackToLogin />
    </AuthShell>
  )
}

import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { UserPlus } from 'lucide-react'
import { AuthShell } from './LoginPage'
import { Button, Field, Input, Notice } from '@/components/ui'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { errorMessage } from '@/lib/utils'

/** Оюутны өөрийн бүртгэл. Шинэ хэрэглэгч үргэлж "Оюутан" эрхтэй үүснэ (DB trigger). */
export function SignupPage() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ full_name: '', student_code: '', email: '', password: '', confirm: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  function validate() {
    const e: Record<string, string> = {}
    if (form.full_name.trim().length < 3) e.full_name = 'Овог, нэрээ бүтэн бичнэ үү.'
    if (!/^[A-Za-z0-9]{6,12}$/.test(form.student_code.trim())) e.student_code = 'Оюутны код 6–12 үсэг, тооноос бүрдэнэ.'
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = 'Имэйл хаяг буруу байна.'
    if (form.password.length < 8) e.password = 'Нууц үг хамгийн багадаа 8 тэмдэгт байна.'
    if (form.password !== form.confirm) e.confirm = 'Нууц үг таарахгүй байна.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!validate()) return
    setSubmitting(true)
    try {
      const { data, error } = await supabase.auth.signUp({
        email: form.email.trim(),
        password: form.password,
        options: { data: { full_name: form.full_name.trim(), student_code: form.student_code.trim().toUpperCase() } },
      })
      if (error) throw error
      if (data.session) navigate('/', { replace: true })
      else setDone(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <AuthShell title="Бүртгэл үүслээ" subtitle="Имэйл хаягаа баталгаажуулна уу.">
        <Notice tone="green">
          {form.email} хаяг руу баталгаажуулах холбоос илгээлээ. Холбоосоор орсны дараа системд нэвтэрнэ үү.
        </Notice>
        <Link to="/login" className="mt-6 inline-block text-sm font-medium text-brand-600 hover:underline">
          Нэвтрэх хуудас руу буцах
        </Link>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Оюутны бүртгэл" subtitle="Багш, шүүмжлэгчийн эрхийг тэнхимийн администратор олгоно.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Овог, нэр" required error={errors.full_name}>
          {(id) => <Input id={id} value={form.full_name} onChange={set('full_name')} placeholder="Б. Батболд" autoComplete="name" />}
        </Field>
        <Field label="Оюутны код" required error={errors.student_code}>
          {(id) => <Input id={id} value={form.student_code} onChange={set('student_code')} placeholder="B21FA1001" />}
        </Field>
        <Field label="Имэйл хаяг" required error={errors.email}>
          {(id) => <Input id={id} type="email" value={form.email} onChange={set('email')} autoComplete="email" />}
        </Field>
        <Field label="Нууц үг" required error={errors.password} hint="Хамгийн багадаа 8 тэмдэгт">
          {(id) => <Input id={id} type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />}
        </Field>
        <Field label="Нууц үг давтах" required error={errors.confirm}>
          {(id) => <Input id={id} type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />}
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
        <Button type="submit" className="w-full" loading={submitting} disabled={!isSupabaseConfigured} icon={<UserPlus className="size-4" />}>
          Бүртгүүлэх
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Бүртгэлтэй юу?{' '}
        <Link to="/login" className="font-medium text-brand-600 hover:underline">
          Нэвтрэх
        </Link>
      </p>
    </AuthShell>
  )
}

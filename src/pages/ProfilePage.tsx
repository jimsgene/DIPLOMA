import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardCheck, KeyRound, Save } from 'lucide-react'
import { useAuth, useProfile } from '@/auth/AuthProvider'
import { Button, Card, CardBody, CardHeader, Field, InfoRow, Input, PageHeader } from '@/components/ui'
import { useToast } from '@/components/toast'
import { api, fieldErrors } from '@/lib/http'
import { ROLE_LABEL } from '@/lib/labels'
import type { User } from '@/lib/types'
import { errorMessage, formatDate } from '@/lib/utils'

function PasswordCard() {
  const toast = useToast()
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (form.new_password !== form.confirm) {
      setErrors({ confirm: 'Шинэ нууц үг таарахгүй байна.' })
      return
    }
    setErrors({})
    setSaving(true)
    try {
      await api('/auth/password', { method: 'POST', body: { current_password: form.current_password, new_password: form.new_password } })
      setForm({ current_password: '', new_password: '', confirm: '' })
      toast.success('Нууц үг солигдлоо.')
    } catch (err) {
      setErrors(fieldErrors(err))
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  return (
    <Card>
      <CardHeader title="Нууц үг солих" description="Тэнхимээс олгосон анхны нууц үгээ солихыг зөвлөж байна." />
      <CardBody>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Field label="Одоогийн нууц үг" required error={errors.current_password}>
            {(id) => <Input id={id} type="password" autoComplete="current-password" value={form.current_password} onChange={set('current_password')} />}
          </Field>
          <Field label="Шинэ нууц үг" required hint="Хамгийн багадаа 8 тэмдэгт" error={errors.new_password}>
            {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.new_password} onChange={set('new_password')} />}
          </Field>
          <Field label="Шинэ нууц үг давтах" required error={errors.confirm}>
            {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />}
          </Field>
          <Button type="submit" variant="secondary" loading={saving} icon={<KeyRound className="size-4" />}>
            Нууц үг солих
          </Button>
        </form>
      </CardBody>
    </Card>
  )
}

export function ProfilePage() {
  const profile = useProfile()
  const { setProfile } = useAuth()
  const toast = useToast()
  const [fullName, setFullName] = useState(profile.full_name)
  const [phone, setPhone] = useState(profile.phone ?? '')
  const [position, setPosition] = useState(profile.position ?? '')
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setErrors({})
    setSaving(true)
    try {
      const body: Record<string, string> = { full_name: fullName, phone }
      if (profile.role !== 'student') body.position = position
      const { user } = await api<{ user: User }>('/auth/me', { method: 'PATCH', body })
      setProfile(user)
      toast.success('Профайл хадгалагдлаа.')
    } catch (err) {
      setErrors(fieldErrors(err))
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title="Миний профайл" />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Хувийн мэдээлэл" />
            <CardBody>
              <form onSubmit={onSubmit} className="space-y-4" noValidate>
                <Field label="Овог, нэр" required error={errors.full_name}>
                  {(id) => <Input id={id} value={fullName} onChange={(e) => setFullName(e.target.value)} />}
                </Field>
                <Field label="Утасны дугаар" error={errors.phone}>
                  {(id) => <Input id={id} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="99xxxxxx" />}
                </Field>
                {profile.role !== 'student' && (
                  <Field label="Албан тушаал, эрдмийн зэрэг" error={errors.position}>
                    {(id) => <Input id={id} value={position} onChange={(e) => setPosition(e.target.value)} placeholder="Дэд профессор, Ph.D" />}
                  </Field>
                )}
                <Button type="submit" loading={saving} icon={<Save className="size-4" />}>
                  Хадгалах
                </Button>
              </form>
            </CardBody>
          </Card>
          <PasswordCard />
        </div>
        <Card>
          <CardHeader title="Бүртгэлийн мэдээлэл" />
          <CardBody>
            <dl className="divide-y divide-slate-100">
              <InfoRow label="Имэйл">{profile.email}</InfoRow>
              <InfoRow label="Эрх">{ROLE_LABEL[profile.role]}</InfoRow>
              {profile.student_code && <InfoRow label="Оюутны код">{profile.student_code}</InfoRow>}
              {profile.organization && <InfoRow label="Байгууллага">{profile.organization}</InfoRow>}
              <InfoRow label="Бүртгэсэн огноо">{formatDate(profile.created_at)}</InfoRow>
            </dl>
            {profile.role === 'student' && (
              <Link
                to="/welcome"
                className="mt-4 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2.5 text-sm font-medium text-brand-700 hover:bg-brand-100"
              >
                <ClipboardCheck className="size-4" aria-hidden /> Өөрийн үнэлгээгээ шинэчлэх
              </Link>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  )
}

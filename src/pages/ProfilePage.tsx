import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Camera, ClipboardCheck, KeyRound, Save, Trash2 } from 'lucide-react'
import { useAuth, useProfile } from '@/auth/AuthProvider'
import { Button, Card, CardBody, CardHeader, Field, Input, PageHeader } from '@/components/ui'
import { useToast } from '@/components/toast'
import { invalidatePhoto, PersonAvatar } from '@/components/PersonAvatar'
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

const PHOTO_MAX = 3 * 1024 * 1024

/** Профайл зураг: оруулах, солих, устгах */
function PhotoCard() {
  const profile = useProfile()
  const { setProfile } = useAuth()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<{ user: User }>, ok: string) {
    setBusy(true)
    try {
      const { user } = await action()
      setProfile(user)
      invalidatePhoto(user.id)
      toast.success(ok)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function onPick(file: File | undefined) {
    if (input.current) input.current.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return toast.error('Зөвхөн JPEG, PNG, WebP зураг оруулна.')
    if (file.size > PHOTO_MAX) return toast.error('Зураг 3 MB-аас ихгүй байна.')
    const form = new FormData()
    form.append('photo', file)
    void run(() => api<{ user: User }>('/auth/me/photo', { form }), 'Зураг шинэчлэгдлээ.')
  }

  return (
    <Card>
      <CardBody className="flex flex-col items-center pt-6 text-center">
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="group relative rounded-full"
          aria-label={profile.has_photo ? 'Зураг солих' : 'Зураг оруулах'}
        >
          <PersonAvatar id={profile.id} name={profile.full_name} hasPhoto={profile.has_photo} size="xl" className="size-28 text-2xl" />
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100">
            <Camera className="size-6" aria-hidden />
          </span>
        </button>
        <p className="mt-3 text-base font-bold text-heading">{profile.full_name}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button size="sm" variant="secondary" loading={busy} icon={<Camera className="size-4" />} onClick={() => input.current?.click()}>
            {profile.has_photo ? 'Зураг солих' : 'Зураг оруулах'}
          </Button>
          {profile.has_photo && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              icon={<Trash2 className="size-4" />}
              onClick={() => void run(() => api<{ user: User }>('/auth/me/photo', { method: 'DELETE' }), 'Зураг устгагдлаа.')}
            >
              Устгах
            </Button>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">JPEG, PNG, WebP · 3 MB хүртэл</p>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => onPick(e.target.files?.[0])} />
      </CardBody>
    </Card>
  )
}

/** Нарийн баганад: шошго дээр, утга доор (урт имэйл хуваагдахгүй) */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-2.5">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-navy-950 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

/** «Батын Сараа» → [«Батын», «Сараа»]; «Н.Саранчимэг» → [«Н», «Саранчимэг»] */
function splitName(full: string): [string, string] {
  const t = full.trim()
  const dotted = t.match(/^([^\s.]+)\.\s*(.+)$/)
  if (dotted) return [dotted[1], dotted[2]]
  const parts = t.split(/\s+/)
  return parts.length > 1 ? [parts[0], parts.slice(1).join(' ')] : ['', parts[0] ?? '']
}

/** Овог нэг үсэг бол «Н.Саранчимэг», бүтэн бол «Батын Сараа» */
function joinName(last: string, first: string): string {
  const l = last.trim().replace(/\.$/, '')
  return l.length === 1 ? `${l}.${first.trim()}` : `${l} ${first.trim()}`
}

export function ProfilePage() {
  const profile = useProfile()
  const { setProfile } = useAuth()
  const toast = useToast()
  const [lastName, setLastName] = useState(() => splitName(profile.full_name)[0])
  const [firstName, setFirstName] = useState(() => splitName(profile.full_name)[1])
  const [phone, setPhone] = useState(profile.phone ?? '')
  const [position, setPosition] = useState(profile.position ?? '')
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const f: Record<string, string> = {}
    if (!lastName.trim()) f.last_name = 'Овгоо оруулна уу.'
    if (!firstName.trim()) f.first_name = 'Нэрээ оруулна уу.'
    setErrors(f)
    if (Object.keys(f).length) return
    setSaving(true)
    try {
      const body: Record<string, string> = { full_name: joinName(lastName, firstName), phone }
      if (profile.role !== 'student') body.position = position
      const { user } = await api<{ user: User }>('/auth/me', { method: 'PATCH', body })
      setProfile(user)
      toast.success('Профайл хадгалагдлаа.')
    } catch (err) {
      const { full_name, ...rest } = fieldErrors(err)
      setErrors(full_name ? { ...rest, first_name: full_name } : rest)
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
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Овог" required error={errors.last_name}>
                    {(id) => <Input id={id} autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />}
                  </Field>
                  <Field label="Нэр" required error={errors.first_name}>
                    {(id) => <Input id={id} autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />}
                  </Field>
                </div>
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
        <div className="space-y-6">
          <PhotoCard />
          <Card>
            <CardHeader title="Бүртгэлийн мэдээлэл" />
            <CardBody>
              <dl className="-mt-2.5 divide-y divide-slate-100">
                <Row label="Имэйл">{profile.email}</Row>
                <Row label="Эрх">{ROLE_LABEL[profile.role]}</Row>
                {profile.student_code && <Row label="Оюутны код">{profile.student_code}</Row>}
                {profile.organization && <Row label="Байгууллага">{profile.organization}</Row>}
                <Row label="Бүртгэсэн огноо">{formatDate(profile.created_at)}</Row>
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
      </div>
    </>
  )
}

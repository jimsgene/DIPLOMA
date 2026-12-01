// UC1 — хэрэглэгч удирдах (нарийн бичиг, эрхлэгч). API: /api/users
import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound, Search, UserPlus } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, LoadingState, PageHeader, Select, Table, Td, Th } from '@/components/ui'
import { useToast } from '@/components/toast'
import { api, fieldErrors } from '@/lib/http'
import { ROLE_LABEL, ROLES } from '@/lib/labels'
import type { AppRole, User } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { errorMessage, formatDate } from '@/lib/utils'

const EMPTY_FORM = { email: '', full_name: '', role: 'student' as AppRole, student_code: '', position: '', organization: '', password: '' }

function CreateUserDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const toast = useToast()
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (open) {
      setForm(EMPTY_FORM)
      setErrors({})
    }
  }, [open])

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function onSubmit(e?: FormEvent) {
    e?.preventDefault()
    setErrors({})
    setSaving(true)
    try {
      const body: Record<string, string> = { email: form.email, full_name: form.full_name, role: form.role, password: form.password }
      if (form.student_code) body.student_code = form.student_code
      if (form.position) body.position = form.position
      if (form.organization) body.organization = form.organization
      await api('/users', { method: 'POST', body })
      toast.success(`${form.full_name} бүртгэгдлээ.`)
      onCreated()
      onClose()
    } catch (err) {
      setErrors(fieldErrors(err))
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => !saving && onClose()}
      title="Шинэ хэрэглэгч"
      description="Нэвтрэх мэдээллийг хэрэглэгчид өөрөө хүргүүлнэ; анхны нэвтрэлтийн дараа нууц үгээ солихыг сануулна уу."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Болих
          </Button>
          <Button loading={saving} onClick={() => void onSubmit()}>
            Бүртгэх
          </Button>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Овог, нэр" required error={errors.full_name}>
          {(id) => <Input id={id} value={form.full_name} onChange={set('full_name')} placeholder="Б. Батболд" />}
        </Field>
        <Field label="Имэйл хаяг" required error={errors.email}>
          {(id) => <Input id={id} type="email" value={form.email} onChange={set('email')} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Эрх" required error={errors.role}>
            {(id) => (
              <Select id={id} value={form.role} onChange={set('role')}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {form.role === 'student' ? (
            <Field label="Оюутны код" required error={errors.student_code}>
              {(id) => <Input id={id} value={form.student_code} onChange={set('student_code')} placeholder="B21FA1001" />}
            </Field>
          ) : (
            <Field label="Албан тушаал" error={errors.position}>
              {(id) => <Input id={id} value={form.position} onChange={set('position')} />}
            </Field>
          )}
        </div>
        {form.role === 'reviewer' && (
          <Field label="Байгууллага" hint="Гадны шүүмжлэгчийн ажилладаг байгууллага" error={errors.organization}>
            {(id) => <Input id={id} value={form.organization} onChange={set('organization')} />}
          </Field>
        )}
        <Field label="Анхны нууц үг" required hint="Хамгийн багадаа 8 тэмдэгт" error={errors.password}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />}
        </Field>
      </form>
    </Dialog>
  )
}

function ResetPasswordDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setPassword('')
    setError(undefined)
  }, [user])

  async function save() {
    if (!user) return
    setSaving(true)
    try {
      await api(`/users/${user.id}/reset-password`, { method: 'POST', body: { password } })
      toast.success(`${user.full_name} хэрэглэгчийн нууц үг шинэчлэгдлээ.`)
      onClose()
    } catch (err) {
      setError(fieldErrors(err).password ?? errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={!!user}
      onClose={() => !saving && onClose()}
      title="Нууц үг шинэчлэх"
      description={user?.full_name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Болих
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            Шинэчлэх
          </Button>
        </>
      }
    >
      <Field label="Шинэ нууц үг" required hint="Хамгийн багадаа 8 тэмдэгт" error={error}>
        {(id) => <Input id={id} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
      </Field>
    </Dialog>
  )
}

export function UsersPage() {
  const me = useProfile()
  const toast = useToast()
  const [role, setRole] = useState<AppRole | ''>('')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [resetUser, setResetUser] = useState<User | null>(null)
  const [pending, setPending] = useState<{ user: User; change: { role?: AppRole; is_active?: boolean } } | null>(null)
  const [saving, setSaving] = useState(false)

  // Хайлтыг 300 мс хүлээж серверт илгээнэ
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const { data, loading, error, reload } = useAsync(() => {
    const p = new URLSearchParams()
    if (role) p.set('role', role)
    if (query) p.set('q', query)
    return api<{ users: User[] }>(`/users${p.size ? `?${p}` : ''}`).then((r) => r.users)
  }, [role, query])

  async function applyChange() {
    if (!pending) return
    setSaving(true)
    try {
      await api(`/users/${pending.user.id}`, { method: 'PATCH', body: pending.change })
      toast.success('Өөрчлөлт хадгалагдлаа. Тухайн хэрэглэгч дахин нэвтэрнэ.')
      setPending(null)
      await reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const describe = (p: NonNullable<typeof pending>) =>
    p.change.role
      ? `${p.user.full_name} хэрэглэгчийн эрхийг «${ROLE_LABEL[p.user.role]}»-с «${ROLE_LABEL[p.change.role]}» болгоно.`
      : p.change.is_active
        ? `${p.user.full_name} хэрэглэгчийг идэвхжүүлнэ.`
        : `${p.user.full_name} хэрэглэгчийг идэвхгүй болгоно. Тэр системд нэвтрэх боломжгүй болно.`

  return (
    <>
      <PageHeader
        title="Хэрэглэгчид"
        description="Оюутан, багш, шүүмжлэгчийн бүртгэл ба эрхийн түвшин"
        actions={
          <Button icon={<UserPlus className="size-4" />} onClick={() => setCreateOpen(true)}>
            Хэрэглэгч нэмэх
          </Button>
        }
      />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 px-5 py-4">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Нэр, имэйл, оюутны кодоор хайх" className="pl-9" aria-label="Хайх" />
          </div>
          <Select value={role} onChange={(e) => setRole(e.target.value as AppRole | '')} className="w-56" aria-label="Эрхээр шүүх">
            <option value="">Бүх эрх</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </div>
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <div className="p-5">
            <ErrorState error={error} onRetry={reload} />
          </div>
        ) : !data?.length ? (
          <EmptyState title="Хэрэглэгч олдсонгүй" description="Шүүлтүүрээ өөрчлөх эсвэл шинэ хэрэглэгч нэмнэ үү." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Нэр</Th>
                <Th>Имэйл</Th>
                <Th>Код / албан тушаал</Th>
                <Th>Бүртгэсэн</Th>
                <Th>Эрх</Th>
                <Th>Төлөв</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {data.map((u) => {
                const self = u.id === me.id
                return (
                  <tr key={u.id} className={u.is_active ? 'hover:bg-slate-50' : 'bg-slate-50/60 text-slate-500'}>
                    <Td className="font-medium text-slate-900">
                      {u.full_name} {self && <Badge tone="blue">Та</Badge>}
                    </Td>
                    <Td className="text-slate-600">{u.email}</Td>
                    <Td className="text-slate-600">{u.student_code ?? u.position ?? u.organization ?? '—'}</Td>
                    <Td className="text-slate-600">{formatDate(u.created_at)}</Td>
                    <Td>
                      <Select
                        value={u.role}
                        disabled={self}
                        title={self ? 'Өөрийн эрхийг өөрчлөх боломжгүй' : undefined}
                        onChange={(e) => setPending({ user: u, change: { role: e.target.value as AppRole } })}
                        className="h-8 w-48"
                        aria-label={`${u.full_name} эрх`}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </Select>
                    </Td>
                    <Td>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="-ml-2"
                        disabled={self}
                        onClick={() => setPending({ user: u, change: { is_active: !u.is_active } })}
                      >
                        <Badge tone={u.is_active ? 'green' : 'slate'}>{u.is_active ? 'Идэвхтэй' : 'Идэвхгүй'}</Badge>
                      </Button>
                    </Td>
                    <Td className="text-right">
                      <Button size="sm" variant="ghost" icon={<KeyRound className="size-4" />} onClick={() => setResetUser(u)} aria-label={`${u.full_name} нууц үг шинэчлэх`}>
                        Нууц үг
                      </Button>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <CreateUserDialog open={createOpen} onClose={() => setCreateOpen(false)} onCreated={() => void reload()} />
      <ResetPasswordDialog user={resetUser} onClose={() => setResetUser(null)} />
      <ConfirmDialog
        open={!!pending}
        onClose={() => setPending(null)}
        title="Өөрчлөлтийг баталгаажуулах"
        description={pending ? describe(pending) : ''}
        confirmLabel="Тийм, өөрчлөх"
        confirmVariant={pending?.change.is_active === false ? 'danger' : 'primary'}
        loading={saving}
        onConfirm={() => void applyChange()}
      />
    </>
  )
}

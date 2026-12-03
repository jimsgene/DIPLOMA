// Төгсөгчийн бүртгэл — Google Forms-ийн оронд: оюутан бөглөнө, тэнхим хянаж баталгаажуулна
import { useMemo, useState, type FormEvent } from 'react'
import { CheckCircle2, Download, FileSignature, Lock, Search, Undo2 } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Notice,
  PageHeader,
  Select,
  Table,
  Tabs,
  Td,
  Textarea,
  Th,
} from '@/components/ui'
import { api, fieldErrors } from '@/lib/http'
import { MANAGER_ROLES, REGISTRATION_STATUS } from '@/lib/labels'
import { timeAgo, useMeta } from '@/lib/meta'
import type { Registration } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { downloadCsv, errorMessage, formatDateTime } from '@/lib/utils'
import { SelfAssessmentsPanel } from '@/pages/SelfAssessmentPage'

export function RegistrationPage() {
  const me = useProfile()
  const toast = useToast()
  const { meta } = useMeta()
  const { data, loading, error, reload } = useAsync(() => api<{ registration: Registration | null; registration_open: boolean }>('/registrations/me'), [])
  const [form, setForm] = useState<Record<string, string> | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  const r = data.registration
  const v =
    form ??
    ({
      phone: r?.phone ?? me.phone ?? '',
      thesis_type: r?.thesis_type ?? '',
      organization: r?.organization ?? '',
      interests: r?.interests ?? '',
      skills: r?.skills ?? '',
      team_note: r?.team_note ?? '',
      preferred_advisor_id: r?.preferred_advisor_id ? String(r.preferred_advisor_id) : '',
    } as Record<string, string>)
  const set = (k: string) => (e: { target: { value: string } }) => setForm({ ...v, [k]: e.target.value })
  const locked = r?.status === 'confirmed' || !data.registration_open

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setErrors({})
    try {
      await api('/registrations/me', {
        method: 'PUT',
        body: { ...v, thesis_type: v.thesis_type || null, preferred_advisor_id: v.preferred_advisor_id ? Number(v.preferred_advisor_id) : null },
      })
      toast.success('Бүртгэл хадгалагдлаа. Тэнхим хянаж баталгаажуулна.')
      setForm(null)
      await reload()
    } catch (err) {
      setErrors(fieldErrors(err))
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        title={`${meta?.year?.name ?? ''} оны төгсөгчийн бүртгэл`}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <form onSubmit={submit} noValidate>
            <CardBody className="grid gap-5 pt-6 sm:grid-cols-2">
              <Field label="Овог, нэр">{(id) => <Input id={id} value={me.full_name} disabled />}</Field>
              <Field label="Оюутны код">{(id) => <Input id={id} value={me.student_code ?? ''} disabled />}</Field>
              <Field label="Имэйл">{(id) => <Input id={id} value={me.email} disabled />}</Field>
              <Field label="Утасны дугаар" required error={errors.phone}>
                {(id) => <Input id={id} value={v.phone} onChange={set('phone')} disabled={locked} inputMode="tel" placeholder="99112233" />}
              </Field>
              <Field label="Сонирхож буй дипломын төрөл" error={errors.thesis_type}>
                {(id) => (
                  <Select id={id} value={v.thesis_type} onChange={set('thesis_type')} disabled={locked}>
                    <option value="">— Шийдээгүй —</option>
                    {meta?.thesis_types.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Удирдагчаар авах хүсэлтэй багш" error={errors.preferred_advisor_id}>
                {(id) => (
                  <Select id={id} value={v.preferred_advisor_id} onChange={set('preferred_advisor_id')} disabled={locked}>
                    <option value="">— Хамаагүй —</option>
                    {meta?.advisors.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.full_name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Дадлага хийсэн / судлах байгууллага" className="sm:col-span-2" error={errors.organization}>
                {(id) => <Input id={id} value={v.organization} onChange={set('organization')} disabled={locked} />}
              </Field>
              <Field label="Сонирхож буй чиглэл, асуудал" className="sm:col-span-2" error={errors.interests}>
                {(id) => <Textarea id={id} rows={3} value={v.interests} onChange={set('interests')} disabled={locked} placeholder="Жишээ: санхүүгийн систем, өгөгдлийн шинжилгээ…" />}
              </Field>
              <Field label="Эзэмшсэн технологи, ур чадвар" className="sm:col-span-2" error={errors.skills}>
                {(id) => <Textarea id={id} rows={2} value={v.skills} onChange={set('skills')} disabled={locked} placeholder="React, Python, SQL, Figma…" />}
              </Field>
              <Field label="Хамт хийх оюутнууд" hint="Багаар хийх бол хамтрагчдын оюутны код" className="sm:col-span-2" error={errors.team_note}>
                {(id) => <Input id={id} value={v.team_note} onChange={set('team_note')} disabled={locked} />}
              </Field>
            </CardBody>
            {!locked && (
              <div className="flex justify-end gap-2 border-t border-line bg-paper px-5 py-3.5">
                <Button type="submit" loading={saving}>
                  {r ? 'Шинэчлэх' : 'Бүртгүүлэх'}
                </Button>
              </div>
            )}
          </form>
        </Card>
        <aside className="space-y-4">
          <Card>
            <CardBody className="pt-5">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Төлөв</p>
              {r ? (
                <>
                  <div className="mt-2">
                    <Badge tone={REGISTRATION_STATUS[r.status].tone} dot>
                      {REGISTRATION_STATUS[r.status].label}
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">Сүүлд шинэчилсэн: {formatDateTime(r.updated_at)}</p>
                  {r.staff_note && <p className="mt-3 rounded-xl bg-paper px-3 py-2.5 text-[13px] text-slate-700 ring-1 ring-line">{r.staff_note}</p>}
                </>
              ) : (
                <p className="mt-2 text-sm text-slate-600">Та хараахан бүртгүүлээгүй байна.</p>
              )}
            </CardBody>
          </Card>
          {locked && (
            <Notice tone="blue" icon={<Lock className="size-4" />}>
              {data.registration_open ? 'Бүртгэл баталгаажсан тул засах шаардлагатай бол нарийн бичигт хандана уу.' : 'Бүртгэлийн хугацаа хаагдсан байна.'}
            </Notice>
          )}
        </aside>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ Тэнхим: бүртгэлийн жагсаалт
export function RegistrationsPage() {
  const me = useProfile()
  const manager = MANAGER_ROLES.includes(me.role)
  const toast = useToast()
  const { meta, reload: reloadMeta } = useMeta()
  const { data, loading, error, reload } = useAsync(
    () => api<{ registrations: Registration[]; missing: { id: number; full_name: string; student_code: string; email: string }[]; registration_open: boolean }>('/registrations'),
    [],
  )
  const [tab, setTab] = useState<'all' | 'submitted' | 'confirmed' | 'missing' | 'assessment'>('all')
  const [q, setQ] = useState('')
  const [review, setReview] = useState<Registration | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data?.registrations ?? [])
      .filter((r) => tab === 'all' || r.status === tab)
      .filter((r) => !term || `${r.student_name} ${r.student_code} ${r.interests} ${r.organization}`.toLowerCase().includes(term))
  }, [data, tab, q])

  async function decide(status: 'confirmed' | 'returned') {
    if (!review) return
    setBusy(true)
    try {
      await api(`/registrations/${review.id}`, { method: 'PATCH', body: { status, staff_note: note || null } })
      toast.success(status === 'confirmed' ? 'Баталгаажууллаа.' : 'Засвар хүслээ.')
      setReview(null)
      await reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function toggleOpen() {
    try {
      await api('/years/active', { method: 'PATCH', body: { registration_open: !data?.registration_open } })
      toast.success(data?.registration_open ? 'Бүртгэлийг хаалаа.' : 'Бүртгэлийг нээлээ.')
      await Promise.all([reload(), reloadMeta()])
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  function exportCsv() {
    downloadCsv(`tugsugchdiin-burtgel-${meta?.year?.name ?? ''}.csv`, [
      ['Оюутны код', 'Овог нэр', 'Имэйл', 'Утас', 'Төрөл', 'Байгууллага', 'Сонирхол', 'Ур чадвар', 'Баг', 'Хүссэн удирдагч', 'Төлөв', 'Огноо'],
      ...(data?.registrations ?? []).map((r) => [
        r.student_code,
        r.student_name,
        r.student_email,
        r.phone,
        r.thesis_type_name,
        r.organization,
        r.interests,
        r.skills,
        r.team_note,
        r.preferred_advisor_name,
        REGISTRATION_STATUS[r.status].label,
        formatDateTime(r.created_at),
      ]),
    ])
  }

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  const total = data.registrations.length + data.missing.length

  return (
    <>
      <PageHeader
        title="Бүртгэлийн маягтын хариулт"
        description={`${data.registrations.length} оюутан бүртгүүлсэн, ${data.missing.length} оюутан хараахан бөглөөгүй (нийт ${total}).`}
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} onClick={exportCsv}>
              Excel-д татах
            </Button>
            {manager && (
              <Button variant={data.registration_open ? 'secondary' : 'success'} onClick={() => void toggleOpen()}>
                {data.registration_open ? 'Бүртгэл хаах' : 'Бүртгэл нээх'}
              </Button>
            )}
          </>
        }
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'all', label: 'Бүгд', count: data.registrations.length },
            { value: 'submitted', label: 'Шинэ', count: data.registrations.filter((r) => r.status === 'submitted').length },
            { value: 'confirmed', label: 'Баталгаажсан', count: data.registrations.filter((r) => r.status === 'confirmed').length },
            { value: 'missing', label: 'Бөглөөгүй', count: data.missing.length },
            ...(manager ? [{ value: 'assessment' as const, label: 'Өөрийн үнэлгээ' }] : []),
          ]}
        />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Нэр, код, сонирхлоор хайх" className="h-10 pl-9" aria-label="Хайх" />
        </div>
      </div>
      {tab === 'assessment' ? (
        <SelfAssessmentsPanel search={q} />
      ) : (
      <Card>
        {tab === 'missing' ? (
          data.missing.length === 0 ? (
            <EmptyState icon={<CheckCircle2 className="size-5" />} title="Бүх оюутан бүртгүүлсэн" />
          ) : (
            <ul className="divide-y divide-line">
              {data.missing.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                  <Avatar name={m.full_name} size="sm" />
                  <span className="flex-1 text-[13px] font-medium text-slate-800">{m.full_name}</span>
                  <span className="text-xs text-slate-500">{m.student_code}</span>
                  <span className="hidden text-xs text-slate-500 sm:inline">{m.email}</span>
                </li>
              ))}
            </ul>
          )
        ) : rows.length === 0 ? (
          <EmptyState icon={<FileSignature className="size-5" />} title="Бүртгэл алга" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Оюутан</Th>
                <Th>Төрөл</Th>
                <Th>Сонирхол / ур чадвар</Th>
                <Th>Хүссэн удирдагч</Th>
                <Th>Төлөв</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className={manager ? 'cursor-pointer hover:bg-paper' : undefined}
                  onClick={() => {
                    if (!manager) return
                    setReview(r)
                    setNote(r.staff_note ?? '')
                  }}
                >
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar name={r.student_name} size="sm" />
                      <div className="leading-tight">
                        <p className="text-[13px] font-medium text-slate-900">{r.student_name}</p>
                        <p className="text-xs text-slate-500">
                          {r.student_code} · {r.phone}
                        </p>
                      </div>
                    </div>
                  </Td>
                  <Td className="text-[13px] text-slate-700">{r.thesis_type_name ?? '—'}</Td>
                  <Td className="max-w-[320px]">
                    <p className="line-clamp-1 text-[13px] text-slate-700">{r.interests || '—'}</p>
                    <p className="line-clamp-1 text-xs text-slate-500">{r.skills}</p>
                  </Td>
                  <Td className="text-[13px] text-slate-700">{r.preferred_advisor_name ?? '—'}</Td>
                  <Td>
                    <Badge tone={REGISTRATION_STATUS[r.status].tone} dot>
                      {REGISTRATION_STATUS[r.status].label}
                    </Badge>
                    <p className="mt-0.5 text-[11px] text-slate-400">{timeAgo(r.updated_at)}</p>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      )}
      <Dialog
        open={Boolean(review)}
        onClose={() => setReview(null)}
        size="lg"
        title={review?.student_name ?? ''}
        description={review ? `${review.student_code} · ${review.student_email} · ${review.phone}` : undefined}
        footer={
          <>
            <Button variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => void decide('returned')} loading={busy} disabled={!note.trim()}>
              Засвар хүсэх
            </Button>
            <Button variant="success" icon={<CheckCircle2 className="size-4" />} onClick={() => void decide('confirmed')} loading={busy}>
              Баталгаажуулах
            </Button>
          </>
        }
      >
        {review && (
          <div className="space-y-4 text-[13.5px]">
            <dl className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ['Төрөл', review.thesis_type_name],
                  ['Хүссэн удирдагч', review.preferred_advisor_name],
                  ['Байгууллага', review.organization],
                  ['Баг', review.team_note],
                ] as const
              ).map(([k, val]) => (
                <div key={k} className="rounded-xl bg-paper px-3 py-2.5 ring-1 ring-line">
                  <dt className="text-[11px] text-slate-500">{k}</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">{val || '—'}</dd>
                </div>
              ))}
            </dl>
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Сонирхол</p>
              <p className="mt-1 whitespace-pre-line text-slate-700">{review.interests || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Ур чадвар</p>
              <p className="mt-1 whitespace-pre-line text-slate-700">{review.skills || '—'}</p>
            </div>
            <Field label="Оюутанд очих тэмдэглэл" hint="Засвар хүсэх үед заавал бичнэ.">
              {(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}
            </Field>
          </div>
        )}
      </Dialog>
    </>
  )
}

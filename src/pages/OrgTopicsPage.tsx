// Байгууллагад илгээсэн холбоос: нэвтрэлтгүйгээр нээлттэй сэдвүүдийг харж, шинэ сэдэв санал болгоно
import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Building2, CheckCircle2, GraduationCap, Search, Send } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingState, Select, Textarea } from '@/components/ui'
import { api, fieldErrors } from '@/lib/http'
import { useAsync } from '@/lib/useAsync'
import { errorMessage } from '@/lib/utils'

interface OrgData {
  year: string
  thesis_types: { code: string; name: string }[]
  topics: { id: number; title: string; thesis_type_name: string; direction: string; organization: string | null }[]
}

const EMPTY = { organization: '', contact_name: '', contact_email: '', contact_phone: '', thesis_type: '', title: '', problem: '', expected_result: '', website: '' }

export function OrgTopicsPage() {
  const { token = '' } = useParams()
  const { data, loading, error, reload } = useAsync(() => api<OrgData>(`/public/org/${encodeURIComponent(token)}`), [token])
  const [q, setQ] = useState('')

  return (
    <div className="min-h-screen bg-paper">
      <header className="bg-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-brand-600 text-white" aria-hidden>
            <GraduationCap className="size-5" />
          </span>
          <div>
            <p className="font-bold text-heading">Дипломын сэдвийн сан</p>
            <p className="text-xs text-slate-500">СЭЗИС · МСМ-ийн тэнхим{data ? ` · ${data.year}` : ''}</p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : data ? (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
            <Card>
              <CardHeader
                title={`Нээлттэй сэдвүүд · ${data.topics.length}`}
                actions={
                  <div className="relative w-56">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
                    <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Хайх" className="pl-9" aria-label="Сэдэв хайх" />
                  </div>
                }
              />
              <TopicList topics={data.topics.filter((t) => !q.trim() || `${t.title} ${t.direction} ${t.thesis_type_name}`.toLowerCase().includes(q.trim().toLowerCase()))} />
            </Card>
            <ProposalForm token={token} types={data.thesis_types} />
          </div>
        ) : null}
      </main>
    </div>
  )
}

function TopicList({ topics }: { topics: OrgData['topics'] }) {
  if (!topics.length) return <CardBody><EmptyState title="Сэдэв олдсонгүй" /></CardBody>
  return (
    <ul className="-mt-4 divide-y divide-line">
      {topics.map((t) => (
        <li key={t.id} className="px-5 py-3.5">
          <p className="font-semibold text-slate-900">{t.title}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="rounded bg-brand-50 px-2 py-0.5 text-brand-700">{t.thesis_type_name}</span>
            {t.organization && (
              <span className="inline-flex items-center gap-1">
                <Building2 className="size-3.5" aria-hidden /> {t.organization}
              </span>
            )}
          </p>
          {t.direction && <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">{t.direction}</p>}
        </li>
      ))}
    </ul>
  )
}

function ProposalForm({ token, types }: { token: string; types: OrgData['thesis_types'] }) {
  const [v, setV] = useState(EMPTY)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [formErr, setFormErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const local: Record<string, string> = {}
    if (v.organization.trim().length < 2) local.organization = 'Байгууллагын нэрийг оруулна уу.'
    if (v.contact_name.trim().length < 2) local.contact_name = 'Нэрээ оруулна уу.'
    if (!/^\S+@\S+\.\S+$/.test(v.contact_email.trim())) local.contact_email = 'Имэйл хаяг буруу байна.'
    if (!v.thesis_type) local.thesis_type = 'Төрлийг сонгоно уу.'
    if (v.title.trim().length < 5) local.title = 'Сэдвийн нэр хамгийн багадаа 5 тэмдэгт байна.'
    setErrs(local)
    setFormErr(null)
    if (Object.keys(local).length) return
    setBusy(true)
    try {
      await api(`/public/org/${encodeURIComponent(token)}/topics`, { method: 'POST', body: v })
      setSent(true)
      setV((s) => ({ ...EMPTY, organization: s.organization, contact_name: s.contact_name, contact_email: s.contact_email, contact_phone: s.contact_phone }))
    } catch (err) {
      setErrs(fieldErrors(err))
      setFormErr(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (sent)
    return (
      <Card className="lg:sticky lg:top-6">
        <div className="flex flex-col items-center py-6 text-center">
          <CheckCircle2 className="size-12 text-green-600" aria-hidden />
          <p className="mt-3 text-lg font-bold text-heading">Санал илгээгдлээ</p>
          <p className="mt-1 text-sm text-slate-500">Тэнхим хэлэлцээд имэйлээр холбогдоно.</p>
          <Button variant="secondary" className="mt-5" onClick={() => setSent(false)}>
            Өөр сэдэв санал болгох
          </Button>
        </div>
      </Card>
    )

  return (
    <Card className="lg:sticky lg:top-6">
      <CardHeader title="Сэдэв санал болгох" />
      <form onSubmit={submit} noValidate className="space-y-4 px-5 pb-5">
        <Field label="Байгууллага" required error={errs.organization}>
          {(id) => <Input id={id} value={v.organization} onChange={set('organization')} autoComplete="organization" />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <Field label="Холбоо барих хүн" required error={errs.contact_name}>
            {(id) => <Input id={id} value={v.contact_name} onChange={set('contact_name')} autoComplete="name" />}
          </Field>
          <Field label="Утас" error={errs.contact_phone}>
            {(id) => <Input id={id} value={v.contact_phone} onChange={set('contact_phone')} autoComplete="tel" inputMode="tel" />}
          </Field>
        </div>
        <Field label="Имэйл" required error={errs.contact_email}>
          {(id) => <Input id={id} type="email" value={v.contact_email} onChange={set('contact_email')} autoComplete="email" />}
        </Field>
        <Field label="Сэдвийн нэр" required error={errs.title}>
          {(id) => <Input id={id} value={v.title} onChange={set('title')} />}
        </Field>
        <Field label="Төрөл" required error={errs.thesis_type}>
          {(id) => (
            <Select id={id} value={v.thesis_type} onChange={set('thesis_type')}>
              <option value="">Сонгох</option>
              {types.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Шийдэх асуудал" error={errs.problem}>
          {(id) => <Textarea id={id} rows={3} value={v.problem} onChange={set('problem')} />}
        </Field>
        <Field label="Хүлээгдэж буй үр дүн" error={errs.expected_result}>
          {(id) => <Textarea id={id} rows={2} value={v.expected_result} onChange={set('expected_result')} />}
        </Field>
        <input type="text" tabIndex={-1} autoComplete="off" value={v.website} onChange={set('website')} className="hidden" aria-hidden />
        {formErr && !Object.keys(errs).length && <p className="text-sm text-red-700">{formErr}</p>}
        <Button type="submit" loading={busy} icon={<Send className="size-4" />} className="w-full">
          Илгээх
        </Button>
      </form>
    </Card>
  )
}

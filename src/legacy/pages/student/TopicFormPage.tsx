import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Save, Send } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Button, Card, CardBody, CardHeader, ConfirmDialog, ErrorState, Field, Input, LoadingState, Notice, PageHeader, Select, Textarea } from '@/components/ui'
import { TopicStatusBadge } from '@/components/StatusBadge'
import { useToast } from '@/components/toast'
import { saveMyThesis, type ThesisDraft } from '@/lib/api'
import { THESIS_FIELDS, THESIS_TYPE_LABEL } from '@/lib/labels'
import type { ThesisType } from '@/lib/types'
import { errorMessage } from '@/lib/utils'
import { useMyThesis } from './useMyThesis'

const EMPTY: ThesisDraft = {
  title: '',
  thesis_type: 'development',
  organization: '',
  description: '',
  problem_statement: '',
  objectives: '',
  methodology: '',
  expected_results: '',
}

export function TopicFormPage() {
  const profile = useProfile()
  const toast = useToast()
  const navigate = useNavigate()
  const { data: bundle, loading, error, reload } = useMyThesis()
  const [form, setForm] = useState<ThesisDraft>(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<'draft' | 'submitted' | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    if (bundle) {
      const p = bundle.project
      setForm({
        title: p.title,
        thesis_type: p.thesis_type,
        organization: p.organization,
        description: p.description,
        problem_statement: p.problem_statement,
        objectives: p.objectives,
        methodology: p.methodology,
        expected_results: p.expected_results,
      })
    }
  }, [bundle])

  if (loading) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />

  const status = bundle?.project.status
  const editable = !status || status === 'draft' || status === 'revision_requested' || status === 'rejected'

  const set = (k: keyof ThesisDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }))
    if (errors[k]) setErrors((x) => ({ ...x, [k]: '' }))
  }

  function validate(forSubmit: boolean) {
    const e: Record<string, string> = {}
    if (form.title.trim().length < 5) e.title = 'Сэдвийн нэр хамгийн багадаа 5 тэмдэгт байна.'
    if (forSubmit) {
      for (const f of THESIS_FIELDS) {
        if (form[f.key].trim().length < 10) e[f.key] = `${f.label} хэсгийг дэлгэрэнгүй бөглөнө үү (10-аас доошгүй тэмдэгт).`
      }
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function save(target: 'draft' | 'submitted') {
    setSaving(target)
    try {
      const trimmed = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as ThesisDraft
      await saveMyThesis(profile.id, bundle?.project.id ?? null, trimmed, target)
      setConfirmOpen(false)
      if (target === 'submitted') {
        toast.success('Сэдэв тэнхимд амжилттай илгээгдлээ.')
        navigate('/student')
      } else {
        toast.success('Ноорог хадгалагдлаа.')
        await reload()
      }
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(null)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (validate(true)) setConfirmOpen(true)
  }

  return (
    <>
      <PageHeader
        title="Сэдэв санал болгох"
        description="Дипломын сэдвийн саналаа бөглөж тэнхимд илгээнэ. Илгээсний дараа тэнхим хянаж шийдвэр гаргана."
        actions={status ? <TopicStatusBadge status={status} /> : undefined}
      />

      {!editable && (
        <div className="mb-6">
          <Notice tone="blue" title={status === 'approved' ? 'Таны сэдэв батлагдсан' : 'Таны сэдэв хянагдаж байна'}>
            Энэ төлөвт сэдвийг засах боломжгүй. Өөрчлөлт шаардлагатай бол тэнхимд хандана уу.{' '}
            <Link to="/student/thesis" className="font-medium underline">
              Миний диплом
            </Link>
          </Notice>
        </div>
      )}
      {(status === 'revision_requested' || status === 'rejected') && bundle?.project.admin_comment && (
        <div className="mb-6">
          <Notice tone="amber" title="Тэнхимийн тайлбар">
            {bundle.project.admin_comment}
          </Notice>
        </div>
      )}

      <form onSubmit={onSubmit} noValidate>
        <Card>
          <CardHeader title="Сэдвийн мэдээлэл" description="* тэмдэгтэй талбарыг заавал бөглөнө" />
          <CardBody className="space-y-5">
            <Field label="Сэдвийн нэр" required error={errors.title}>
              {(id) => <Input id={id} value={form.title} onChange={set('title')} disabled={!editable} maxLength={250} placeholder="Жишээ: Агуулахын бүртгэлийн веб систем" />}
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Дипломын төрөл" required>
                {(id) => (
                  <Select id={id} value={form.thesis_type} onChange={set('thesis_type')} disabled={!editable}>
                    {(Object.keys(THESIS_TYPE_LABEL) as ThesisType[]).map((t) => (
                      <option key={t} value={t}>
                        {THESIS_TYPE_LABEL[t]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Захиалагч / судалгааны байгууллага" hint="Байхгүй бол хоосон үлдээнэ">
                {(id) => <Input id={id} value={form.organization} onChange={set('organization')} disabled={!editable} />}
              </Field>
            </div>
            {THESIS_FIELDS.map((f) => (
              <Field key={f.key} label={f.label} required hint={f.hint} error={errors[f.key]}>
                {(id) => <Textarea id={id} value={form[f.key]} onChange={set(f.key)} disabled={!editable} rows={f.key === 'description' ? 3 : 4} />}
              </Field>
            ))}
          </CardBody>
          {editable && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
              <Button
                variant="secondary"
                icon={<Save className="size-4" />}
                loading={saving === 'draft'}
                disabled={saving !== null}
                onClick={() => validate(false) && void save('draft')}
              >
                Ноорог хадгалах
              </Button>
              <Button type="submit" icon={<Send className="size-4" />} disabled={saving !== null}>
                {status === 'revision_requested' || status === 'rejected' ? 'Засаад дахин илгээх' : 'Тэнхимд илгээх'}
              </Button>
            </div>
          )}
        </Card>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Сэдвийг тэнхимд илгээх үү?"
        description="Илгээсний дараа тэнхим шийдвэр гаргах хүртэл сэдвийг засах боломжгүй болно."
        confirmLabel="Илгээх"
        loading={saving === 'submitted'}
        onConfirm={() => void save('submitted')}
      />
    </>
  )
}

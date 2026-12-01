import { useEffect, useState } from 'react'
import { Lock, LockOpen, Plus, Save, Trash2 } from 'lucide-react'
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, ErrorState, Field, Input, LoadingState, Notice, PageHeader, Textarea } from '@/components/ui'
import { useToast } from '@/components/toast'
import { fetchInspections, fetchScoreComponents, inspectionMax } from '@/lib/api'
import { supabase, unwrap } from '@/lib/supabase'
import type { Inspection, InspectionCriterion, ScoreComponent } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { errorMessage, formatScore } from '@/lib/utils'

function parseScore(v: string) {
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) ? n : NaN
}

function CriterionRow({ c, onChanged, onDelete }: { c: InspectionCriterion; onChanged: () => void; onDelete: (c: InspectionCriterion) => void }) {
  const toast = useToast()
  const [name, setName] = useState(c.name)
  const [max, setMax] = useState(String(c.max_score))
  const [saving, setSaving] = useState(false)
  const dirty = name !== c.name || parseScore(max) !== c.max_score

  async function save() {
    const m = parseScore(max)
    if (name.trim().length < 3) return toast.error('Шалгуурын нэрийг бичнэ үү.')
    if (!(m > 0 && m <= 100)) return toast.error('Дээд оноо 0-ээс их, 100-аас бага байна.')
    setSaving(true)
    try {
      unwrap(await supabase.from('inspection_criteria').update({ name: name.trim(), max_score: m }).eq('id', c.id))
      toast.success('Шалгуур хадгалагдлаа.')
      onChanged()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Шалгуурын нэр" />
      <Input value={max} onChange={(e) => setMax(e.target.value)} inputMode="decimal" className="w-20 tabular" aria-label="Дээд оноо" />
      <Button variant="secondary" disabled={!dirty} loading={saving} onClick={() => void save()} aria-label="Шалгуур хадгалах">
        <Save className="size-4" />
      </Button>
      <Button variant="ghost" onClick={() => onDelete(c)} aria-label="Шалгуур устгах">
        <Trash2 className="size-4 text-red-700" />
      </Button>
    </div>
  )
}

function InspectionCard({ inspection, onChanged }: { inspection: Inspection; onChanged: () => void }) {
  const toast = useToast()
  const [form, setForm] = useState({
    name: inspection.name,
    description: inspection.description,
    start_date: inspection.start_date ?? '',
    due_date: inspection.due_date ?? '',
  })
  const [saving, setSaving] = useState(false)
  const [newCrit, setNewCrit] = useState({ name: '', max: '' })
  const [adding, setAdding] = useState(false)
  const [toDelete, setToDelete] = useState<InspectionCriterion | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    setForm({ name: inspection.name, description: inspection.description, start_date: inspection.start_date ?? '', due_date: inspection.due_date ?? '' })
  }, [inspection])

  async function saveInfo() {
    if (form.name.trim().length < 2) return toast.error('Үзлэгийн нэрийг бичнэ үү.')
    if (form.start_date && form.due_date && form.start_date > form.due_date) return toast.error('Эхлэх огноо дуусах огнооноос өмнө байх ёстой.')
    setSaving(true)
    try {
      unwrap(
        await supabase
          .from('inspections')
          .update({ name: form.name.trim(), description: form.description.trim(), start_date: form.start_date || null, due_date: form.due_date || null })
          .eq('id', inspection.id),
      )
      toast.success(`${form.name} хадгалагдлаа.`)
      onChanged()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function toggleOpen() {
    try {
      unwrap(await supabase.from('inspections').update({ is_open: !inspection.is_open }).eq('id', inspection.id))
      toast.success(inspection.is_open ? 'Үзлэгийг хаалаа. Багш нар оноо засах боломжгүй боллоо.' : 'Үзлэгийг нээлээ.')
      onChanged()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function addCriterion() {
    const m = parseScore(newCrit.max)
    if (newCrit.name.trim().length < 3) return toast.error('Шалгуурын нэрийг бичнэ үү.')
    if (!(m > 0 && m <= 100)) return toast.error('Дээд оноо 0-ээс их, 100-аас бага байна.')
    setAdding(true)
    try {
      const nextOrder = Math.max(0, ...inspection.inspection_criteria.map((c) => c.sort_order)) + 1
      unwrap(await supabase.from('inspection_criteria').insert({ inspection_id: inspection.id, name: newCrit.name.trim(), max_score: m, sort_order: nextOrder }))
      setNewCrit({ name: '', max: '' })
      toast.success('Шалгуур нэмэгдлээ.')
      onChanged()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setAdding(false)
    }
  }

  async function deleteCriterion() {
    if (!toDelete) return
    setDeleting(true)
    try {
      unwrap(await supabase.from('inspection_criteria').delete().eq('id', toDelete.id))
      toast.success('Шалгуур устгагдлаа.')
      setToDelete(null)
      onChanged()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            {inspection.name}
            <Badge tone={inspection.is_open ? 'green' : 'slate'}>{inspection.is_open ? 'Нээлттэй' : 'Хаалттай'}</Badge>
          </span>
        }
        description={`Дээд оноо: ${formatScore(inspectionMax(inspection))} (шалгууруудын нийлбэр)`}
        actions={
          <Button variant="secondary" size="sm" icon={inspection.is_open ? <Lock className="size-4" /> : <LockOpen className="size-4" />} onClick={() => void toggleOpen()}>
            {inspection.is_open ? 'Үнэлгээг хаах' : 'Үнэлгээг нээх'}
          </Button>
        }
      />
      <CardBody className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <Field label="Нэр" required>
            {(id) => <Input id={id} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />}
          </Field>
          <Field label="Тавигдах шаардлага">
            {(id) => <Textarea id={id} rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Эхлэх огноо">
              {(id) => <Input id={id} type="date" value={form.start_date} onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))} />}
            </Field>
            <Field label="Дуусах огноо">
              {(id) => <Input id={id} type="date" value={form.due_date} onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))} />}
            </Field>
          </div>
          <Button icon={<Save className="size-4" />} loading={saving} onClick={() => void saveInfo()}>
            Хадгалах
          </Button>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-slate-800">Шалгуурууд ба дээд оноо</p>
          <div className="space-y-2">
            {inspection.inspection_criteria.map((c) => (
              <CriterionRow key={`${c.id}-${c.name}-${c.max_score}`} c={c} onChanged={onChanged} onDelete={setToDelete} />
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2 border-t border-dashed border-slate-200 pt-4">
            <Input value={newCrit.name} onChange={(e) => setNewCrit((v) => ({ ...v, name: e.target.value }))} placeholder="Шинэ шалгуур" aria-label="Шинэ шалгуурын нэр" />
            <Input value={newCrit.max} onChange={(e) => setNewCrit((v) => ({ ...v, max: e.target.value }))} placeholder="Оноо" inputMode="decimal" className="w-20" aria-label="Шинэ шалгуурын дээд оноо" />
            <Button variant="secondary" loading={adding} onClick={() => void addCriterion()} aria-label="Шалгуур нэмэх">
              <Plus className="size-4" />
            </Button>
          </div>
        </div>
      </CardBody>
      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title="Шалгуур устгах уу?"
        description={
          <>
            “{toDelete?.name}” шалгуурыг устгахад энэ шалгуураар өгсөн бүх оноо мөн устаж, үзлэгийн нийт оноо дахин тооцогдоно. Энэ үйлдлийг буцаах боломжгүй.
          </>
        }
        confirmLabel="Устгах"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={() => void deleteCriterion()}
      />
    </Card>
  )
}

function ComponentsCard({ components, onChanged }: { components: ScoreComponent[]; onChanged: () => void }) {
  const toast = useToast()
  const [values, setValues] = useState<Record<string, { name: string; max: string }>>({})
  const [saving, setSaving] = useState<string | null>(null)
  useEffect(() => {
    setValues(Object.fromEntries(components.map((c) => [c.id, { name: c.name, max: String(c.max_score) }])))
  }, [components])

  async function save(c: ScoreComponent) {
    const v = values[c.id]
    const m = parseScore(v.max)
    if (v.name.trim().length < 3) return toast.error('Нэрийг бичнэ үү.')
    if (!(m > 0 && m <= 100)) return toast.error('Дээд оноо 0-ээс их, 100-аас бага байна.')
    setSaving(c.id)
    try {
      unwrap(await supabase.from('score_components').update({ name: v.name.trim(), max_score: m }).eq('id', c.id))
      toast.success('Хадгалагдлаа.')
      onChanged()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(null)
    }
  }

  return (
    <Card>
      <CardHeader title="Бусад онооны бүрэлдэхүүн" description="Хамгаалалт болон шүүмжийн дээд оноо (тэнхимийн үнэлгээний хүснэгтийн дагуу)" />
      <CardBody className="space-y-2">
        {components.map((c) => (
          <div key={c.id} className="flex items-center gap-2">
            <Input value={values[c.id]?.name ?? ''} onChange={(e) => setValues((v) => ({ ...v, [c.id]: { ...v[c.id], name: e.target.value } }))} aria-label="Бүрэлдэхүүний нэр" />
            <Input
              value={values[c.id]?.max ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, [c.id]: { ...v[c.id], max: e.target.value } }))}
              inputMode="decimal"
              className="w-20 tabular"
              aria-label="Дээд оноо"
            />
            <Badge tone="slate" className="hidden sm:inline-flex">
              {c.source === 'review' ? 'Шүүмжээс' : 'Гараар'}
            </Badge>
            <Button variant="secondary" loading={saving === c.id} onClick={() => void save(c)} aria-label="Хадгалах">
              <Save className="size-4" />
            </Button>
          </div>
        ))}
      </CardBody>
    </Card>
  )
}

export function InspectionsPage() {
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(async () => {
    const [inspections, components] = await Promise.all([fetchInspections(), fetchScoreComponents()])
    return { inspections, components }
  }, [])
  const [creating, setCreating] = useState(false)

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />

  const inspectionTotal = data.inspections.reduce((s, i) => s + inspectionMax(i), 0)
  const componentTotal = data.components.reduce((s, c) => s + c.max_score, 0)
  const grand = inspectionTotal + componentTotal

  async function addInspection() {
    setCreating(true)
    try {
      const next = Math.max(0, ...data!.inspections.map((i) => i.sort_order)) + 1
      const roman = ['I', 'II', 'III', 'IV', 'V', 'VI'][next - 1] ?? String(next)
      unwrap(await supabase.from('inspections').insert({ name: `${roman} үзлэг`, sort_order: next }))
      toast.success('Шинэ үзлэг нэмэгдлээ. Шалгуураа тохируулна уу.')
      await reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setCreating(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Үзлэг удирдах"
        description="Үзлэгийн хугацаа, шалгуур, дээд оноог тохируулна. Оноо кодонд биш, энд тохируулсны дагуу тооцогдоно."
        actions={
          <Button variant="secondary" icon={<Plus className="size-4" />} loading={creating} onClick={() => void addInspection()}>
            Үзлэг нэмэх
          </Button>
        }
      />
      <div className="mb-6">
        <Notice tone={grand === 100 ? 'green' : 'amber'} title={`Нийт боломжит оноо: ${formatScore(grand)}`}>
          Үзлэгүүд {formatScore(inspectionTotal)} + бусад бүрэлдэхүүн {formatScore(componentTotal)}.
          {grand !== 100 && ' Тэнхимийн хүснэгтэд нийт 100 оноо байх ёстой тул тохиргоог шалгана уу.'}
        </Notice>
      </div>
      <div className="space-y-6">
        {data.inspections.map((i) => (
          <InspectionCard key={i.id} inspection={i} onChanged={() => void reload()} />
        ))}
        <ComponentsCard components={data.components} onChanged={() => void reload()} />
      </div>
    </>
  )
}

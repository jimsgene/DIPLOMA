// Үзлэгийн тохиргоо: хугацаа, нээх/хаах, заавар, шалгуур (AI шалгалтын шаардлага), комисс
import { useState } from 'react'
import { ChevronDown, Plus, Save, Trash2, Users } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import { Badge, Button, Card, ErrorState, Field, Input, LoadingState, Notice, PageHeader, Select, Tabs, Textarea } from '@/components/ui'
import { api } from '@/lib/http'
import { MANAGER_ROLES } from '@/lib/labels'
import { cohortLabel, useMeta } from '@/lib/meta'
import type { Criterion, Milestone } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage, formatScore } from '@/lib/utils'

interface SettingsMilestone extends Milestone {
  room: string | null
  criteria: (Criterion & { thesis_type: string })[]
  committee: { user_id: number; full_name: string; role: string }[]
}

function CriteriaEditor({ m, onChanged, readOnly }: { m: SettingsMilestone; onChanged: () => void; readOnly: boolean }) {
  const { meta } = useMeta()
  const toast = useToast()
  const [type, setType] = useState(meta?.thesis_types[0]?.code ?? 'development')
  const [draft, setDraft] = useState({ name: '', description: '', max_score: '' })
  const [edits, setEdits] = useState<Record<number, Partial<Criterion>>>({})
  const list = m.criteria.filter((c) => c.thesis_type === type)
  const sum = list.reduce((s, c) => s + Number(c.max_score), 0)

  async function add() {
    try {
      await api(`/milestones/${m.id}/criteria`, { method: 'POST', body: { thesis_type: type, name: draft.name, description: draft.description, max_score: Number(draft.max_score) } })
      setDraft({ name: '', description: '', max_score: '' })
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  async function save(c: Criterion) {
    try {
      await api(`/criteria/${c.id}`, { method: 'PATCH', body: edits[c.id] })
      setEdits(({ [c.id]: _, ...rest }) => rest)
      toast.success('Шалгуур хадгалагдлаа.')
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  async function remove(c: Criterion) {
    try {
      await api(`/criteria/${c.id}`, { method: 'DELETE' })
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={type} onChange={setType} items={(meta?.thesis_types ?? []).map((t) => ({ value: t.code, label: t.name, count: m.criteria.filter((c) => c.thesis_type === t.code).length }))} />
        <span className={cn('text-xs font-medium', Math.abs(sum - m.max_score) < 0.001 || sum === 0 ? 'text-slate-500' : 'text-accent-600')}>
          Шалгуурын нийлбэр {formatScore(sum)} · үзлэгийн дээд оноо {formatScore(m.max_score)}
        </span>
      </div>
      {list.length === 0 && <Notice tone="amber">Энэ төрөлд шалгуур алга. Шалгуургүй бол багш оноо өгөх, AI шалгалт хийх боломжгүй.</Notice>}
      <ul className="space-y-2">
        {list.map((c, i) => {
          const e = edits[c.id] ?? {}
          const dirty = Object.keys(e).length > 0
          return (
            <li key={c.id} className="rounded-xl border border-line bg-white p-3">
              <div className="flex items-start gap-3">
                <span className="mt-2 flex size-6 shrink-0 items-center justify-center rounded-lg bg-paper text-[11px] font-semibold text-slate-500 ring-1 ring-line">{i + 1}</span>
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_90px]">
                  <Input value={e.name ?? c.name} disabled={readOnly} onChange={(ev) => setEdits({ ...edits, [c.id]: { ...e, name: ev.target.value } })} aria-label="Шалгуурын нэр" className="h-9" />
                  <Input
                    type="number"
                    step={0.25}
                    value={e.max_score ?? c.max_score}
                    disabled={readOnly}
                    onChange={(ev) => setEdits({ ...edits, [c.id]: { ...e, max_score: Number(ev.target.value) } })}
                    aria-label="Дээд оноо"
                    className="h-9 text-right"
                  />
                  <Textarea
                    rows={2}
                    value={e.description ?? c.description}
                    disabled={readOnly}
                    onChange={(ev) => setEdits({ ...edits, [c.id]: { ...e, description: ev.target.value } })}
                    placeholder="Материалд юу байх ёстойг тодорхой бичнэ үү — AI энэ тайлбартай тулгаж шалгана."
                    aria-label="Шалгуурын тайлбар"
                    className="text-[13px] sm:col-span-2"
                  />
                </div>
                {!readOnly && (
                  <div className="flex flex-col gap-1">
                    <Button size="sm" variant={dirty ? 'primary' : 'ghost'} disabled={!dirty} onClick={() => void save(c)} aria-label="Хадгалах" icon={<Save className="size-3.5" />} />
                    <Button size="sm" variant="ghost" onClick={() => void remove(c)} aria-label="Устгах" icon={<Trash2 className="size-3.5 text-red-600" />} />
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {!readOnly && (
        <div className="mt-3 grid gap-2 rounded-xl border border-dashed border-line bg-paper p-3 sm:grid-cols-[1fr_90px_auto]">
          <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Шинэ шалгуурын нэр" className="h-9" aria-label="Шинэ шалгуур" />
          <Input type="number" step={0.25} value={draft.max_score} onChange={(e) => setDraft({ ...draft, max_score: e.target.value })} placeholder="Оноо" className="h-9 text-right" aria-label="Дээд оноо" />
          <Button size="sm" className="h-9" onClick={() => void add()} disabled={!draft.name.trim() || !Number(draft.max_score)} icon={<Plus className="size-4" />}>
            Нэмэх
          </Button>
          <Textarea rows={2} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Тайлбар (AI шалгалтын шаардлага)" className="text-[13px] sm:col-span-3" aria-label="Шинэ шалгуурын тайлбар" />
        </div>
      )}
    </div>
  )
}

function Committee({ m, onChanged, readOnly }: { m: SettingsMilestone; onChanged: () => void; readOnly: boolean }) {
  const { meta } = useMeta()
  const toast = useToast()
  const [sel, setSel] = useState<Set<number>>(new Set(m.committee.map((c) => c.user_id)))
  const [saving, setSaving] = useState(false)
  const dirty = sel.size !== m.committee.length || m.committee.some((c) => !sel.has(c.user_id))
  async function save() {
    setSaving(true)
    try {
      await api(`/milestones/${m.id}/committee`, { method: 'PUT', body: { members: [...sel].map((user_id) => ({ user_id })) } })
      toast.success('Комисс хадгалагдлаа.')
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {meta?.advisors.map((a) => {
          const on = sel.has(a.id)
          return (
            <button
              key={a.id}
              type="button"
              disabled={readOnly}
              onClick={() => setSel((s) => {
                const n = new Set(s)
                if (n.has(a.id)) n.delete(a.id)
                else n.add(a.id)
                return n
              })}
              className={cn(
                'rounded-full px-3 py-1.5 text-[13px] font-medium ring-1 transition ring-inset',
                on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-line hover:bg-paper',
              )}
              aria-pressed={on}
            >
              {a.full_name}
            </button>
          )
        })}
      </div>
      {!readOnly && dirty && (
        <Button size="sm" className="mt-3" onClick={() => void save()} loading={saving} icon={<Users className="size-4" />}>
          Комисс хадгалах
        </Button>
      )}
    </div>
  )
}

function MilestoneCard({ m, onChanged, readOnly }: { m: SettingsMilestone; onChanged: () => void; readOnly: boolean }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ start_date: m.start_date ?? '', due_date: m.due_date ?? '', instructions: m.instructions, max_score: String(m.max_score) })
  const [saving, setSaving] = useState(false)
  async function patch(body: Record<string, unknown>) {
    setSaving(true)
    try {
      await api(`/milestones/${m.id}`, { method: 'PATCH', body })
      toast.success('Хадгалагдлаа.')
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-paper/60" aria-expanded={open}>
        <span className="flex size-10 items-center justify-center rounded-xl bg-navy-900 font-display text-sm font-semibold text-white">{m.sort_order}</span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[15px] font-semibold text-navy-900">{m.name}</p>
          <p className="text-xs text-slate-500">
            {formatScore(m.max_score)} оноо · {m.due_date ?? 'хугацаагүй'} · {m.criteria.length} шалгуур · {m.committee.length} комисс
          </p>
        </div>
        <Badge tone={m.is_open ? 'green' : 'slate'} dot>
          {m.is_open ? 'Нээлттэй' : 'Хаагдсан'}
        </Badge>
        <ChevronDown className={cn('size-4 text-slate-400 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="space-y-6 border-t border-line px-5 py-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Эхлэх огноо">{(id) => <Input id={id} type="date" value={form.start_date} disabled={readOnly} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />}</Field>
            <Field label="Дуусах огноо">{(id) => <Input id={id} type="date" value={form.due_date} disabled={readOnly} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />}</Field>
            <Field label="Дээд оноо">{(id) => <Input id={id} type="number" value={form.max_score} disabled={readOnly} onChange={(e) => setForm({ ...form, max_score: e.target.value })} />}</Field>
            <Field label="Оюутанд харагдах заавар" className="sm:col-span-3">
              {(id) => <Textarea id={id} rows={3} value={form.instructions} disabled={readOnly} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />}
            </Field>
          </div>
          {!readOnly && (
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() =>
                  void patch({ start_date: form.start_date || null, due_date: form.due_date || null, instructions: form.instructions, max_score: Number(form.max_score) })
                }
                loading={saving}
                icon={<Save className="size-4" />}
              >
                Хадгалах
              </Button>
              <Button variant={m.is_open ? 'secondary' : 'success'} onClick={() => void patch({ is_open: !m.is_open })} loading={saving}>
                {m.is_open ? 'Материал хүлээн авахыг хаах' : 'Нээх'}
              </Button>
            </div>
          )}
          {m.code !== 'review' && (
            <>
              <section>
                <h3 className="mb-3 text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Шалгуур ба AI шаардлага</h3>
                <CriteriaEditor m={m} onChanged={onChanged} readOnly={readOnly} />
              </section>
              <section>
                <h3 className="mb-3 text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Комисс (үнэлэх багш нар)</h3>
                <Committee key={m.committee.map((c) => c.user_id).join()} m={m} onChanged={onChanged} readOnly={readOnly} />
              </section>
            </>
          )}
        </div>
      )}
    </Card>
  )
}

/** Төгсөлтийн тохиргоо: эрхлэгч энэ төгсөлтийн нарийн бичгийг томилно (BPMN алхам 3) */
function CohortCard() {
  const me = useProfile()
  const toast = useToast()
  const { meta, reload } = useMeta()
  const year = meta?.year
  const canAppoint = me.base_role === 'head' || me.base_role === 'secretary' || me.role === 'head'
  const [sec, setSec] = useState<string | null>(null)
  const [days, setDays] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  if (!year) return null
  const secValue = sec ?? (year.secretary_id ? String(year.secretary_id) : '')
  const daysValue = days ?? String(year.review_days_before)
  async function save() {
    setSaving(true)
    try {
      const body: Record<string, unknown> = { review_days_before: Number(daysValue) }
      if (canAppoint) body.secretary_id = secValue ? Number(secValue) : null
      await api('/years/active', { method: 'PATCH', body })
      toast.success('Төгсөлтийн тохиргоо хадгалагдлаа.')
      setSec(null)
      setDays(null)
      await reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Card className="mb-6">
      <div className="grid gap-5 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label={`${cohortLabel(year)}: нарийн бичиг`} hint={canAppoint ? 'Тэнхимийн эрхлэгч төгсөлт бүрт нэг багшийг томилно.' : 'Эрхлэгч томилно.'}>
          {(id) => (
            <Select id={id} value={secValue} onChange={(e) => setSec(e.target.value)} disabled={!canAppoint}>
              <option value="">— Томилоогүй —</option>
              {meta?.advisors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.full_name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Шүүмжийг хамгаалалтаас өмнө (хоног)" hint="Нарийн бичгийн ажлын дараалал, 12-р ажил">
          {(id) => <Input id={id} type="number" min={0} max={30} value={daysValue} onChange={(e) => setDays(e.target.value)} />}
        </Field>
        <Button onClick={() => void save()} loading={saving} disabled={sec === null && days === null} icon={<Save className="size-4" />}>
          Хадгалах
        </Button>
      </div>
    </Card>
  )
}

export function SettingsPage() {
  const me = useProfile()
  const readOnly = !MANAGER_ROLES.includes(me.role)
  const { reload: reloadMeta } = useMeta()
  const { data, loading, error, reload } = useAsync(() => api<{ milestones: SettingsMilestone[]; total_max: number }>('/milestones'), [])
  const changed = () => void Promise.all([reload(), reloadMeta()])
  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  return (
    <>
      <PageHeader
        eyebrow="Тохиргоо"
        title="Үзлэг, шалгуур, комисс"
        description="Оноо кодонд хатуу тогтоогдоогүй: үзлэг бүрийн хугацаа, дээд оноо, шалгуур, комиссыг эндээс тохируулна. Шалгуурын тайлбарыг AI шалгалт шаардлага болгон ашиглана."
      />
      {!readOnly && <CohortCard />}
      {Math.abs(Number(data.total_max) - 100) > 0.001 && (
        <div className="mb-5">
          <Notice tone="amber">Үе шатуудын дээд онооны нийлбэр {formatScore(data.total_max)} байна (100 байх ёстой).</Notice>
        </div>
      )}
      <div className="space-y-3">
        {data.milestones.map((m) => (
          <MilestoneCard key={m.id} m={m} onChanged={changed} readOnly={readOnly} />
        ))}
      </div>
    </>
  )
}

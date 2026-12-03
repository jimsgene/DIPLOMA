// Төслийн процессын картууд: ажлын төлөвлөгөө, удирдагчийн тодорхойлолт, урьдчилсан хамгаалалт ба хавтас хувь, хуваарь
import { useState } from 'react'
import { CalendarClock, Check, FileCheck2, Plus, Send, Trash2, Undo2 } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import { Badge, Button, Card, CardBody, CardHeader, Input, Notice, Textarea } from '@/components/ui'
import { api } from '@/lib/http'
import { MANAGER_ROLES } from '@/lib/labels'
import { timeAgo, useMeta } from '@/lib/meta'
import type { PlanItem, Project, ProjectPlan, ScheduleRow } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage, formatDate } from '@/lib/utils'

const PLAN_STATUS: Record<ProjectPlan['status'], { label: string; tone: 'slate' | 'amber' | 'green' | 'red' }> = {
  draft: { label: 'Ноорог', tone: 'slate' },
  submitted: { label: 'Батлуулахаар илгээсэн', tone: 'amber' },
  approved: { label: 'Батлагдсан', tone: 'green' },
  returned: { label: 'Засвар хүссэн', tone: 'red' },
}

export function PlanCard({ project, onChanged }: { project: Project; onChanged?: () => void }) {
  const me = useProfile()
  const toast = useToast()
  const { data, reload } = useAsync(() => api<{ plan: ProjectPlan | null }>(`/projects/${project.id}/plan`).then((r) => r.plan), [project.id])
  const isMember = project.members.some((m) => m.id === me.id)
  const canDecide = MANAGER_ROLES.includes(me.role) || project.advisor_id === me.id
  const [items, setItems] = useState<PlanItem[] | null>(null)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const plan = data
  const list = items ?? plan?.items ?? []
  const editable = isMember && project.status === 'approved' && plan?.status !== 'submitted'

  async function save(submit: boolean) {
    setBusy(submit ? 'submit' : 'save')
    try {
      await api(`/projects/${project.id}/plan`, { method: 'PUT', body: { items: list.filter((i) => i.title.trim()), submit } })
      toast.success(submit ? 'Төлөвлөгөө удирдагчид илгээгдлээ.' : 'Хадгалагдлаа.')
      setItems(null)
      await reload()
      onChanged?.()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  async function decide(decision: 'approved' | 'returned') {
    setBusy(decision)
    try {
      await api(`/projects/${project.id}/plan/decision`, { method: 'POST', body: { decision, comment: comment || undefined } })
      toast.success(decision === 'approved' ? 'Төлөвлөгөө батлагдлаа.' : 'Засвар хүслээ.')
      setComment('')
      await reload()
      onChanged?.()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card>
      <CardHeader
        eyebrow="Ажлын төлөвлөгөө"
        title="Дипломын ажлын хуваарь"
        description="Оюутан оруулж, удирдагч багш батална."
        actions={plan && <Badge tone={PLAN_STATUS[plan.status].tone} dot>{PLAN_STATUS[plan.status].label}</Badge>}
      />
      <CardBody className="space-y-3">
        {plan?.status === 'returned' && plan.advisor_comment && <Notice tone="red" title="Удирдагчийн тайлбар">{plan.advisor_comment}</Notice>}
        {list.length === 0 && !editable && <p className="text-sm text-slate-500">Төлөвлөгөө хараахан ороогүй.</p>}
        <ol className="space-y-2">
          {list.map((it, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold', it.done ? 'bg-emerald-50 text-emerald-700' : 'bg-paper text-slate-500 ring-1 ring-line')}>
                {it.done ? <Check className="size-3.5" /> : i + 1}
              </span>
              {editable ? (
                <>
                  <Input value={it.title} onChange={(e) => setItems(list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} className="h-9 flex-1" aria-label="Ажил" />
                  <Input type="date" value={it.due ?? ''} onChange={(e) => setItems(list.map((x, j) => (j === i ? { ...x, due: e.target.value || null } : x)))} className="h-9 w-40" aria-label="Хугацаа" />
                  <label className="flex items-center gap-1 text-xs text-slate-500">
                    <input type="checkbox" checked={it.done} onChange={(e) => setItems(list.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} className="accent-brand-600" />
                    хийсэн
                  </label>
                  <button type="button" className="rounded p-1 text-slate-400 hover:text-red-600" onClick={() => setItems(list.filter((_, j) => j !== i))} aria-label="Хасах">
                    <Trash2 className="size-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-[13.5px] text-slate-800">{it.title}</span>
                  {it.due && <span className="text-xs text-slate-500 tabular">{formatDate(it.due)}</span>}
                </>
              )}
            </li>
          ))}
        </ol>
        {editable && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => setItems([...list, { title: '', due: null, done: false }])}>
              Ажил нэмэх
            </Button>
            <Button size="sm" variant="secondary" className="ml-auto" onClick={() => void save(false)} loading={busy === 'save'}>
              Хадгалах
            </Button>
            <Button size="sm" onClick={() => void save(true)} loading={busy === 'submit'} disabled={!list.some((i) => i.title.trim())} icon={<Send className="size-3.5" />}>
              Удирдагчид илгээх
            </Button>
          </div>
        )}
        {canDecide && plan?.status === 'submitted' && (
          <div className="space-y-2 border-t border-line pt-3">
            <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Тайлбар (буцаах үед заавал)" aria-label="Тайлбар" />
            <div className="flex gap-2">
              <Button size="sm" variant="success" onClick={() => void decide('approved')} loading={busy === 'approved'} icon={<Check className="size-3.5" />}>
                Батлах
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void decide('returned')} loading={busy === 'returned'} disabled={!comment.trim()} icon={<Undo2 className="size-3.5" />}>
                Засвар хүсэх
              </Button>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  )
}

export function ReferenceCard({ project, onChanged }: { project: Project; onChanged?: () => void }) {
  const me = useProfile()
  const toast = useToast()
  const canEdit = project.advisor_id === me.id || MANAGER_ROLES.includes(me.role)
  const [text, setText] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const value = text ?? project.advisor_reference
  async function save() {
    setSaving(true)
    try {
      await api(`/projects/${project.id}/reference`, { method: 'PUT', body: { text: value } })
      toast.success('Тодорхойлолт хадгалагдлаа.')
      setText(null)
      onChanged?.()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Card>
      <CardHeader eyebrow="Удирдагчийн тодорхойлолт" title="Оюутны ажлын тодорхойлолт" description={project.advisor_reference_at ? `Шинэчилсэн ${timeAgo(project.advisor_reference_at)}` : 'Хамгаалалтын өмнө удирдагч бичнэ.'} />
      <CardBody className="space-y-3">
        {canEdit ? (
          <>
            <Textarea rows={5} value={value} onChange={(e) => setText(e.target.value)} placeholder="Оюутны идэвх, бие даасан байдал, ажлын чанар, хамгаалалтад оруулах санал…" aria-label="Тодорхойлолт" />
            <Button size="sm" onClick={() => void save()} loading={saving} disabled={text === null}>
              Хадгалах
            </Button>
          </>
        ) : project.advisor_reference ? (
          <p className="text-[14px] leading-relaxed whitespace-pre-line text-slate-700">{project.advisor_reference}</p>
        ) : (
          <p className="text-sm text-slate-500">Удирдагч хараахан бичээгүй.</p>
        )}
      </CardBody>
    </Card>
  )
}

/** Тэнхим: урьдчилсан хамгаалалтын үр дүн, хавтас хувь хүлээн авсан эсэх */
export function ClosingCard({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function toggleHardcopy() {
    setBusy(true)
    try {
      await api(`/projects/${project.id}/hardcopy`, { method: 'POST', body: { received: !project.hardcopy_received_at } })
      toast.success(project.hardcopy_received_at ? 'Тэмдэглэгээг цуцаллаа.' : 'Хавтас хувийг хүлээн авсан гэж тэмдэглэлээ.')
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader eyebrow="Хамгаалалт" title="Урьдчилсан хамгаалалт ба хавтас хувь" />
      <CardBody className="space-y-4 text-[13.5px]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-600">Урьдчилсан хамгаалалт</span>
          {project.pre_defense_result ? (
            <Badge tone={project.pre_defense_result === 'passed' ? 'green' : 'red'} dot>
              {project.pre_defense_result === 'passed' ? 'Тэнцсэн' : 'Тэнцээгүй, хойшилсон'}
            </Badge>
          ) : (
            <span className="text-xs text-slate-400">Шийдвэр гараагүй (Хуваарь хэсгээс)</span>
          )}
        </div>
        {project.pre_defense_note && <p className="rounded-lg bg-paper px-3 py-2 text-slate-700 ring-1 ring-line">{project.pre_defense_note}</p>}
        <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-slate-600">
            Хавтас хувь
            {project.hardcopy_received_at && <span className="block text-xs text-slate-400">{formatDate(project.hardcopy_received_at)}</span>}
          </span>
          <Button size="sm" variant={project.hardcopy_received_at ? 'secondary' : 'primary'} onClick={() => void toggleHardcopy()} loading={busy} icon={<FileCheck2 className="size-3.5" />}>
            {project.hardcopy_received_at ? 'Хүлээн авсан' : 'Хүлээн авсан гэж тэмдэглэх'}
          </Button>
        </div>
      </CardBody>
    </Card>
  )
}

/** Оюутны үзлэг, хамгаалалтын цагийн хуваарь */
export function MyScheduleCard() {
  const { meta } = useMeta()
  const stages = (meta?.milestones ?? []).filter((m) => m.code !== 'review')
  const { data } = useAsync(
    () =>
      Promise.all(stages.map((m) => api<{ rows: ScheduleRow[] }>(`/milestones/${m.id}/schedule`).then((r) => ({ m, slot: r.rows[0] ?? null })))),
    [stages.map((m) => m.id).join()],
  )
  const slots = (data ?? []).filter((x) => x.slot?.starts_at)
  return (
    <Card>
      <CardHeader eyebrow="Хуваарь" title="Миний цагууд" />
      <CardBody>
        {slots.length === 0 ? (
          <p className="text-sm text-slate-500">Нарийн бичиг хуваарь гаргахад үзлэг, хамгаалалтын цаг тань энд гарна.</p>
        ) : (
          <ul className="space-y-2.5">
            {slots.map(({ m, slot }) => (
              <li key={m.id} className="flex items-center gap-3">
                <CalendarClock className="size-4 text-brand-600" />
                <span className="w-44 text-[13.5px] font-medium text-slate-800">{m.name}</span>
                <span className="text-[13.5px] text-slate-700 tabular">
                  {new Date(slot!.starts_at!).toLocaleString('mn-MN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </span>
                {slot!.room && <Badge tone="blue">{slot!.room}</Badge>}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}

interface Readiness {
  final_submitted: boolean
  review_submitted: boolean
  reference_done: boolean
  plagiarism_checked: boolean
  similarity_pct: number | null
  ready: boolean
}

/** FR-BEL-01, 02: жинхэнэ хамгаалалтын бэлтгэлийн нөхцөл — оюутан, удирдагч, нарийн бичигт ижил харагдана */
export function ReadinessCard({ project }: { project: Project }) {
  const { data } = useAsync(() => api<{ readiness: Readiness | null }>(`/projects/${project.id}/readiness`).then((r) => r.readiness), [project.id])
  if (!data) return null
  const items = [
    { ok: data.final_submitted, label: 'Эцсийн хувилбар илгээсэн', who: 'Оюутан' },
    { ok: data.review_submitted, label: 'Шүүмж ирсэн', who: 'Шүүмжлэгч' },
    { ok: data.reference_done, label: 'Удирдагчийн тодорхойлолт', who: 'Удирдагч' },
    {
      ok: data.plagiarism_checked,
      label: data.plagiarism_checked ? `Хуулбарлалтын шалгалт · ${data.similarity_pct}%` : 'Хуулбарлалтын шалгалт (Turnitin)',
      who: 'Нарийн бичиг',
    },
  ]
  return (
    <Card>
      <CardHeader
        eyebrow="Жинхэнэ хамгаалалт"
        title="Бэлтгэлийн жагсаалт"
        actions={<Badge tone={data.ready ? 'green' : 'amber'}>{data.ready ? 'Бэлэн' : `${items.filter((i) => i.ok).length}/${items.length}`}</Badge>}
      />
      <CardBody>
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.label} className="flex items-center gap-2.5 text-[13.5px]">
              <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full', i.ok ? 'bg-emerald-600 text-white' : 'bg-paper ring-1 ring-line')}>
                {i.ok && <Check className="size-3" aria-hidden />}
              </span>
              <span className={cn('flex-1', i.ok ? 'text-slate-800' : 'text-slate-600')}>{i.label}</span>
              {!i.ok && <span className="text-[11px] text-slate-400">{i.who}</span>}
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  )
}

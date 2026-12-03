// Үзлэг, хамгаалалтын хуваарь, хурлын протокол, гадны гишүүний оноо, урьдчилсан хамгаалалтын шийдвэр
// (нарийн бичгийн даргын ажил 3, 5, 6, 8, 10, 16, 17)
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, CheckCircle2, ClipboardPen, Save, UserPlus, Wand2, XCircle } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import { Badge, Button, Card, CardBody, Dialog, EmptyState, ErrorState, Field, Input, LoadingState, Notice, PageHeader, Tabs, Textarea } from '@/components/ui'
import { api } from '@/lib/http'
import { MANAGER_ROLES } from '@/lib/labels'
import { timeAgo, useMeta } from '@/lib/meta'
import type { Criterion, ScheduleRow } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage, formatScore } from '@/lib/utils'

interface ScheduleData {
  milestone: { id: number; code: string; name: string; due_date: string | null }
  committee: { id: number; full_name: string; role: string }[]
  rows: ScheduleRow[]
}

const pad = (n: number) => String(n).padStart(2, '0')
/** ISO → datetime-local утга (хэрэглэгчийн цагийн бүсээр) */
function toLocalInput(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('mn-MN', { hour: '2-digit', minute: '2-digit' }) : '')
const COMMITTEE_ROLE: Record<string, string> = { chair: 'дарга', member: 'гишүүн', secretary: 'нарийн бичиг' }

function ProtocolPanel({ projectId, milestoneId }: { projectId: number; milestoneId: number }) {
  const toast = useToast()
  const { data, reload } = useAsync(
    () => api<{ notes: { id: number; note: string; created_at: string; author_name: string }[] }>(`/projects/${projectId}/milestones/${milestoneId}/protocol`).then((r) => r.notes),
    [projectId, milestoneId],
  )
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  async function add() {
    setSaving(true)
    try {
      await api(`/projects/${projectId}/milestones/${milestoneId}/protocol`, { method: 'POST', body: { note } })
      setNote('')
      await reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="space-y-3 rounded-xl bg-paper p-4 ring-1 ring-line">
      <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Хурлын тэмдэглэл</p>
      {(data ?? []).length === 0 && <p className="text-sm text-slate-500">Тэмдэглэл алга.</p>}
      <ol className="space-y-2">
        {(data ?? []).map((n) => (
          <li key={n.id} className="text-[13.5px]">
            <p className="whitespace-pre-line text-slate-800">{n.note}</p>
            <p className="text-[11px] text-slate-400">
              {n.author_name} · {timeAgo(n.created_at)}
            </p>
          </li>
        ))}
      </ol>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Асуулт, хариулт, комиссын зөвлөмж…" aria-label="Протоколын тэмдэглэл" />
      <Button size="sm" onClick={() => void add()} loading={saving} disabled={!note.trim()}>
        Тэмдэглэх
      </Button>
    </div>
  )
}

function ExternalScoreDialog({ row, milestoneId, onClose }: { row: ScheduleRow | null; milestoneId: number; onClose: () => void }) {
  const toast = useToast()
  const criteria = useAsync(
    () => (row ? api<{ criteria: Criterion[] }>(`/projects/${row.project_id}/milestones/${milestoneId}`).then((r) => r.criteria) : Promise.resolve([])),
    [row?.project_id, milestoneId],
  )
  const [name, setName] = useState('')
  const [scores, setScores] = useState<Record<number, string>>({})
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setName('')
    setScores({})
    setFeedback('')
  }, [row?.project_id])
  const list = criteria.data ?? []
  const complete = list.length > 0 && list.every((c) => scores[c.id] !== undefined && scores[c.id] !== '')
  async function save() {
    if (!row) return
    setSaving(true)
    try {
      await api(`/projects/${row.project_id}/milestones/${milestoneId}/external`, {
        method: 'PUT',
        body: { external_evaluator: name, feedback, submit: true, scores: list.map((c) => ({ criterion_id: c.id, score: Number(scores[c.id]) })) },
      })
      toast.success('Гадны гишүүний оноо хадгалагдлаа.')
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog
      open={Boolean(row)}
      onClose={onClose}
      title="Гадны гишүүний оноо"
      description={row ? `${row.members} · ${row.title}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Болих
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={name.trim().length < 2 || !complete}>
            Хадгалах
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Notice tone="blue">Гадны гишүүн системд бүртгэлгүй тул түүний рубрикийн оноог нарийн бичиг оруулна. Оноо комиссын дундажид орно.</Notice>
        <Field label="Гишүүний овог, нэр, байгууллага" required>
          {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Б. Батболд, «Хаан банк» ХХК" />}
        </Field>
        {list.map((c) => (
          <div key={c.id} className="flex items-center gap-3">
            <label htmlFor={`ext-${c.id}`} className="flex-1 text-[13.5px] text-slate-800">
              {c.name}
            </label>
            <Input
              id={`ext-${c.id}`}
              type="number"
              step={0.5}
              min={0}
              max={c.max_score}
              value={scores[c.id] ?? ''}
              onChange={(e) => setScores({ ...scores, [c.id]: e.target.value })}
              className="h-9 w-24 text-right"
            />
            <span className="w-10 text-xs text-slate-400">/ {formatScore(c.max_score)}</span>
          </div>
        ))}
        <Field label="Санал, зөвлөмж">{(id) => <Textarea id={id} rows={2} value={feedback} onChange={(e) => setFeedback(e.target.value)} />}</Field>
      </div>
    </Dialog>
  )
}

function PreDefenseDecision({ row, onDone }: { row: ScheduleRow; onDone: () => void }) {
  const toast = useToast()
  const [choice, setChoice] = useState<'passed' | 'failed' | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const s = row.suggestion
  // Санал бүрэн өгөгдөл дээр гарсан бөгөөд шийдвэр түүнээс өөр бол тайлбар заавал (AC-14)
  const needsNote = (r: 'passed' | 'failed') => r === 'failed' || (s?.complete === true && s.suggestion !== r)
  async function decide(result: 'passed' | 'failed' | null) {
    setBusy(true)
    try {
      await api(`/projects/${row.project_id}/pre-defense`, { method: 'POST', body: { result, note: note.trim() || undefined } })
      toast.success(result === 'passed' ? 'Тэнцсэн гэж тэмдэглэлээ.' : result === 'failed' ? 'Тэнцээгүй: төгсөлт хойшилсон.' : 'Шийдвэрийг цуцаллаа.')
      setChoice(null)
      setNote('')
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const hint = s && (
    <span
      className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular', s.suggestion === 'passed' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700')}
      title={`Систем санал: I–III үзлэг ба урьдчилсан хамгаалалтын оноо ${formatScore(s.u)}/${formatScore(s.w)} = ${Math.round(s.p * 100)}% (босго ${Math.round(s.threshold * 100)}%)${s.complete ? '' : '. Зарим үе шатны үнэлгээ дутуу тул урьдчилсан тооцоо.'}`}
    >
      Санал: {s.suggestion === 'passed' ? 'тэнцэнэ' : 'тэнцэхгүй'} · {Math.round(s.p * 100)}%{!s.complete && ' *'}
    </span>
  )
  if (row.pre_defense_result) {
    return (
      <div className="flex items-center gap-2">
        <Badge tone={row.pre_defense_result === 'passed' ? 'green' : 'red'} dot>
          {row.pre_defense_result === 'passed' ? 'Тэнцсэн' : 'Тэнцээгүй'}
        </Badge>
        {hint}
        <button type="button" className="text-xs text-slate-400 hover:text-slate-700" onClick={() => void decide(null)} disabled={busy}>
          цуцлах
        </button>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {hint}
      <Button
        size="sm"
        variant="secondary"
        onClick={() => (needsNote('passed') ? setChoice('passed') : void decide('passed'))}
        loading={busy && choice === null}
        icon={<CheckCircle2 className="size-3.5 text-emerald-600" />}
      >
        Тэнцсэн
      </Button>
      <Button size="sm" variant="secondary" onClick={() => setChoice('failed')} icon={<XCircle className="size-3.5 text-red-600" />}>
        Тэнцээгүй
      </Button>
      <Dialog
        open={choice !== null}
        onClose={() => setChoice(null)}
        title={choice === 'failed' ? 'Урьдчилсан хамгаалалтад тэнцээгүй' : 'Системийн саналаас өөр шийдвэр'}
        description={
          choice === 'failed'
            ? 'Оюутны төгсөлт хойшилж, жинхэнэ хамгаалалтад материал илгээх, үнэлэх боломжгүй болно.'
            : 'Систем онооны хувиар «тэнцэхгүй» гэж санал болгосон. Тэнцүүлэх бол шалтгааныг бичнэ; санал, шийдвэр хоёул аудитад хадгалагдана.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setChoice(null)}>
              Болих
            </Button>
            <Button variant={choice === 'failed' ? 'danger' : 'success'} onClick={() => choice && void decide(choice)} loading={busy} disabled={!note.trim()}>
              {choice === 'failed' ? 'Тэнцээгүй гэж тэмдэглэх' : 'Тэнцсэн гэж тэмдэглэх'}
            </Button>
          </>
        }
      >
        {s && (
          <p className="mb-3 text-sm text-slate-600">
            Онооны хувь {Math.round(s.p * 100)}% (босго {Math.round(s.threshold * 100)}%) — систем «{s.suggestion === 'passed' ? 'тэнцэнэ' : 'тэнцэхгүй'}» гэж санал болгож байна.
          </p>
        )}
        <Field label="Шалтгаан" required>
          {(id) => <Textarea id={id} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </Dialog>
    </div>
  )
}

export function SchedulePage() {
  const me = useProfile()
  const toast = useToast()
  const { meta } = useMeta()
  const manager = MANAGER_ROLES.includes(me.role)
  const stages = (meta?.milestones ?? []).filter((m) => m.code !== 'review')
  const [mid, setMid] = useState<number | null>(null)
  const current = mid ?? stages.find((m) => m.is_open)?.id ?? stages[0]?.id ?? null
  const { data, loading, error, reload } = useAsync(() => (current ? api<ScheduleData>(`/milestones/${current}/schedule`) : Promise.resolve(undefined)), [current])
  const [edits, setEdits] = useState<Record<number, { start: string; minutes: string; room: string }>>({})
  const [openProtocol, setOpenProtocol] = useState<number | null>(null)
  const [external, setExternal] = useState<ScheduleRow | null>(null)
  const [notifyStudents, setNotifyStudents] = useState(true)
  const [saving, setSaving] = useState(false)
  const [auto, setAuto] = useState({ date: data?.milestone.due_date ?? '', time: '09:00', minutes: '20', room: '' })

  useEffect(() => {
    setEdits({})
    setOpenProtocol(null)
    setAuto((a) => ({ ...a, date: data?.milestone.due_date ?? a.date }))
  }, [data])

  const rows = data?.rows ?? []
  const value = (r: ScheduleRow) =>
    edits[r.project_id] ?? {
      start: toLocalInput(r.starts_at),
      minutes: r.starts_at && r.ends_at ? String(Math.round((new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()) / 60000)) : '20',
      room: r.room ?? '',
    }
  const dirty = Object.keys(edits).length > 0
  const isPre = data?.milestone.code === 'pre_defense'

  function autofill() {
    const base = new Date(`${auto.date}T${auto.time}`)
    if (Number.isNaN(base.getTime())) return toast.error('Огноо, эхлэх цагаа оруулна уу.')
    const step = Number(auto.minutes) || 20
    const next: typeof edits = {}
    rows.forEach((r, i) => {
      const s = new Date(base.getTime() + i * step * 60000)
      next[r.project_id] = { start: toLocalInput(s.toISOString()), minutes: String(step), room: auto.room }
    })
    setEdits(next)
  }

  async function save() {
    if (!current) return
    setSaving(true)
    try {
      const slots = rows
        .filter((r) => edits[r.project_id])
        .map((r) => {
          const v = edits[r.project_id]
          if (!v.start) return { project_id: r.project_id, starts_at: null, ends_at: null, room: null }
          const s = new Date(v.start)
          const e = new Date(s.getTime() + (Number(v.minutes) || 20) * 60000)
          return { project_id: r.project_id, starts_at: s.toISOString(), ends_at: e.toISOString(), room: v.room || null }
        })
      await api(`/milestones/${current}/schedule`, { method: 'PUT', body: { slots, notify: notifyStudents } })
      toast.success(notifyStudents ? 'Хуваарь хадгалагдаж, оюутнуудад мэдэгдлээ.' : 'Хуваарь хадгалагдлаа.')
      await reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const sorted = useMemo(() => rows, [rows])

  return (
    <>
      <PageHeader
        eyebrow="Хуваарь ба протокол"
        title="Үзлэг, хамгаалалтын хуваарь"
        description="Төсөл бүрийн цаг, өрөөг тавьж оюутнуудад мэдэгдэнэ. Хурлын үеэр протокол хөтөлж, гадны гишүүний оноог оруулна."
      />
      <Tabs className="mb-5" value={String(current ?? '')} onChange={(v) => setMid(Number(v))} items={stages.map((m) => ({ value: String(m.id), label: m.name }))} />
      {loading && !data ? (
        <LoadingState />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <div className="space-y-5">
          <Card>
            <CardBody className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-4">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Комисс</p>
              {data.committee.length === 0 ? (
                <span className="text-sm text-slate-500">
                  Комисс томилоогүй. <Link to="/settings" className="font-medium text-brand-600 underline">Үзлэгийн тохиргоо</Link>
                </span>
              ) : (
                data.committee.map((c) => (
                  <span key={c.id} className="text-[13.5px] text-slate-800">
                    {c.full_name} <span className="text-xs text-slate-400">{COMMITTEE_ROLE[c.role] ?? c.role}</span>
                  </span>
                ))
              )}
            </CardBody>
          </Card>

          {manager && rows.length > 0 && (
            <Card>
              <CardBody className="flex flex-wrap items-end gap-3 pt-4">
                <Field label="Огноо">{(id) => <Input id={id} type="date" value={auto.date} onChange={(e) => setAuto({ ...auto, date: e.target.value })} className="h-10" />}</Field>
                <Field label="Эхлэх цаг">{(id) => <Input id={id} type="time" value={auto.time} onChange={(e) => setAuto({ ...auto, time: e.target.value })} className="h-10" />}</Field>
                <Field label="Нэг төсөлд (мин)">{(id) => <Input id={id} type="number" min={5} value={auto.minutes} onChange={(e) => setAuto({ ...auto, minutes: e.target.value })} className="h-10 w-28" />}</Field>
                <Field label="Өрөө">{(id) => <Input id={id} value={auto.room} onChange={(e) => setAuto({ ...auto, room: e.target.value })} placeholder="С-205" className="h-10 w-32" />}</Field>
                <Button variant="secondary" onClick={autofill} icon={<Wand2 className="size-4" />}>
                  Дараалуулж бөглөх
                </Button>
              </CardBody>
            </Card>
          )}

          <Card className="overflow-hidden">
            {rows.length === 0 ? (
              <EmptyState icon={<CalendarClock className="size-5" />} title="Батлагдсан төсөл алга" />
            ) : (
              <ul className="divide-y divide-line">
                {sorted.map((r) => {
                  const v = value(r)
                  return (
                    <li key={r.project_id} className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="min-w-[220px] flex-1">
                          <p className="text-[14px] font-semibold text-slate-900">{r.members}</p>
                          <Link to={`/projects/${r.project_id}`} className="line-clamp-1 text-xs text-slate-500 hover:text-brand-700">
                            {r.title}
                          </Link>
                          {r.advisor_name && <p className="text-[11px] text-slate-400">Удирдагч: {r.advisor_name}</p>}
                        </div>
                        {manager ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              type="datetime-local"
                              value={v.start}
                              onChange={(e) => setEdits({ ...edits, [r.project_id]: { ...v, start: e.target.value } })}
                              className="h-9 w-[200px]"
                              aria-label="Эхлэх цаг"
                            />
                            <Input
                              type="number"
                              min={5}
                              value={v.minutes}
                              onChange={(e) => setEdits({ ...edits, [r.project_id]: { ...v, minutes: e.target.value } })}
                              className="h-9 w-20 text-right"
                              aria-label="Үргэлжлэх минут"
                            />
                            <Input
                              value={v.room}
                              onChange={(e) => setEdits({ ...edits, [r.project_id]: { ...v, room: e.target.value } })}
                              placeholder="Өрөө"
                              className="h-9 w-24"
                              aria-label="Өрөө"
                            />
                          </div>
                        ) : (
                          <p className="text-[13.5px] text-slate-700">
                            {r.starts_at ? `${new Date(r.starts_at).toLocaleDateString('mn-MN')} ${fmtTime(r.starts_at)}–${fmtTime(r.ends_at)}` : 'Цаг тавиагүй'}
                            {r.room && <span className="ml-2 text-slate-500">{r.room}</span>}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          {isPre && manager && <PreDefenseDecision row={r} onDone={() => void reload()} />}
                          <Button size="sm" variant={openProtocol === r.project_id ? 'primary' : 'ghost'} onClick={() => setOpenProtocol(openProtocol === r.project_id ? null : r.project_id)} icon={<ClipboardPen className="size-3.5" />}>
                            Протокол
                          </Button>
                          {me.role === 'secretary' && (
                            <Button size="sm" variant="ghost" onClick={() => setExternal(r)} icon={<UserPlus className="size-3.5" />}>
                              Гадны гишүүн
                            </Button>
                          )}
                        </div>
                      </div>
                      {openProtocol === r.project_id && current && (
                        <div className="mt-3">
                          <ProtocolPanel projectId={r.project_id} milestoneId={current} />
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            {manager && rows.length > 0 && (
              <div className={cn('flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper px-5 py-3.5')}>
                <label className="flex items-center gap-2 text-[13px] text-slate-600">
                  <input type="checkbox" checked={notifyStudents} onChange={(e) => setNotifyStudents(e.target.checked)} className="size-4 accent-brand-600" />
                  Оюутнуудад цагийг нь мэдэгдэх
                </label>
                <Button onClick={() => void save()} loading={saving} disabled={!dirty} icon={<Save className="size-4" />}>
                  Хуваарь хадгалах
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}
      {current && <ExternalScoreDialog row={external} milestoneId={current} onClose={() => setExternal(null)} />}
    </>
  )
}

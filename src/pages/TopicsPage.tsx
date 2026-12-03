// Сэдвийн сан: багш нар сэдэв боловсруулж хэлэлцэнэ (proposed), тэнхим нийтэлнэ (open), оюутан сонгоно
import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Copy, ExternalLink, LayoutGrid, Link2, Lightbulb, List, Lock, MessageCircle, Pencil, Plus, RefreshCw, Search, Send, Trash2, Undo2, Users } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { useToast } from '@/components/toast'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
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
import { CommentThread } from '@/components/workflow'
import { api, fieldErrors } from '@/lib/http'
import { MANAGER_ROLES, STAFF_ROLES, TOPIC_STATUS } from '@/lib/labels'
import { timeAgo, useMeta } from '@/lib/meta'
import type { Topic, TopicComment, TopicStatus } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { cn, errorMessage } from '@/lib/utils'

// ------------------------------------------------------------------ Сэдвийн маягт (багшийн Excel-ийн багануудтай ижил)
export interface TopicDraft {
  thesis_type: string
  title: string
  title_en: string
  problem: string
  objective: string
  expected_result: string
  direction: string
  organization: string
}
const EMPTY: TopicDraft = { thesis_type: '', title: '', title_en: '', problem: '', objective: '', expected_result: '', direction: '', organization: '' }

export function TopicFormFields({ value, onChange, errors }: { value: TopicDraft; onChange: (v: TopicDraft) => void; errors: Record<string, string> }) {
  const { meta } = useMeta()
  const set = (k: keyof TopicDraft) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value })
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Дипломын төслийн төрөл" required error={errors.thesis_type} className="sm:col-span-2">
        {(id) => (
          <Select id={id} value={value.thesis_type} onChange={set('thesis_type')}>
            <option value="">— Сонгох —</option>
            {meta?.thesis_types.map((t) => (
              <option key={t.code} value={t.code}>
                {t.name} ({t.min_members === t.max_members ? `${t.max_members} оюутан` : `${t.min_members}–${t.max_members} оюутан`})
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Дипломын сэдэв" required error={errors.title} className="sm:col-span-2">
        {(id) => <Input id={id} value={value.title} onChange={set('title')} placeholder="Жишээ: Жижиг бизнесийн бараа материалын бүртгэлийн систем" />}
      </Field>
      <Field label="Сэдэв англи хэлээр" error={errors.title_en} className="sm:col-span-2">
        {(id) => <Input id={id} value={value.title_en} onChange={set('title_en')} />}
      </Field>
      <Field label="Сэдвийн асуудал, үндэслэл" error={errors.problem} className="sm:col-span-2">
        {(id) => <Textarea id={id} rows={3} value={value.problem} onChange={set('problem')} />}
      </Field>
      <Field label="Сэдвийн зорилго" error={errors.objective}>
        {(id) => <Textarea id={id} rows={3} value={value.objective} onChange={set('objective')} />}
      </Field>
      <Field label="Хүлээгдэж буй үр дүн" error={errors.expected_result}>
        {(id) => <Textarea id={id} rows={3} value={value.expected_result} onChange={set('expected_result')} />}
      </Field>
      <Field label="Санал болгож буй чиглэл" hint="Технологи, арга зүй" error={errors.direction}>
        {(id) => <Input id={id} value={value.direction} onChange={set('direction')} />}
      </Field>
      <Field label="Байгууллага" hint="Судалгааны объект байгууллага" error={errors.organization}>
        {(id) => <Input id={id} value={value.organization} onChange={set('organization')} />}
      </Field>
    </div>
  )
}

export function toPayload(v: TopicDraft) {
  return { ...v, title_en: v.title_en || null, organization: v.organization || null }
}

function TopicDialog({ open, onClose, topic, onSaved }: { open: boolean; onClose: () => void; topic?: Topic; onSaved: (t: Topic) => void }) {
  const toast = useToast()
  const [value, setValue] = useState<TopicDraft>(() =>
    topic
      ? { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, (topic as unknown as Record<string, string | null>)[k] ?? ''])) }
      : EMPTY,
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  async function save(e?: FormEvent) {
    e?.preventDefault()
    setSaving(true)
    setErrors({})
    try {
      const res = await api<{ topic: Topic }>(topic ? `/topics/${topic.id}` : '/topics', { method: topic ? 'PATCH' : 'POST', body: toPayload(value) })
      toast.success(topic ? 'Сэдэв шинэчлэгдлээ.' : 'Сэдэв хэлэлцүүлэгт нэмэгдлээ.')
      onSaved(res.topic)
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
      onClose={onClose}
      size="lg"
      title={topic ? 'Сэдэв засах' : 'Шинэ сэдэв санал болгох'}
      description="Сэдэв эхлээд багш нарын хэлэлцүүлэгт орж, тэнхим нийтэлсний дараа оюутнуудад харагдана."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Болих
          </Button>
          <Button onClick={() => void save()} loading={saving}>
            {topic ? 'Хадгалах' : 'Хэлэлцүүлэгт оруулах'}
          </Button>
        </>
      }
    >
      <form onSubmit={save}>
        <TopicFormFields value={value} onChange={setValue} errors={errors} />
      </form>
    </Dialog>
  )
}

// ------------------------------------------------------------------ Оюутан сэдэв сонгох
function ChooseDialog({ topic, onClose }: { topic: Topic | null; onClose: () => void }) {
  const { meta } = useMeta()
  const toast = useToast()
  const navigate = useNavigate()
  const [codes, setCodes] = useState('')
  const [saving, setSaving] = useState(false)
  const max = meta?.thesis_types.find((t) => t.code === topic?.thesis_type)?.max_members ?? 1
  async function choose() {
    if (!topic) return
    setSaving(true)
    try {
      const member_codes = codes
        .split(/[\s,;]+/)
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)
      await api('/projects', { method: 'POST', body: { topic_id: topic.id, member_codes } })
      toast.success('Сэдвийн хүсэлт илгээгдлээ. Тэнхим батлахыг хүлээнэ үү.')
      navigate('/my-thesis')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog
      open={Boolean(topic)}
      onClose={onClose}
      title="Энэ сэдвийг сонгох уу?"
      description={topic?.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Болих
          </Button>
          <Button onClick={() => void choose()} loading={saving} icon={<Check className="size-4" />}>
            Сонгож илгээх
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-slate-600">
        <p>Сонгосны дараа тэнхим хянаж батална. Нэг улиралд зөвхөн нэг сэдэв сонгоно.</p>
        {max > 1 && (
          <Field label="Хамтрагч оюутнуудын код" hint={`Энэ төрөлд ${max} хүртэл оюутан. Кодыг таслалаар тусгаарлана.`}>
            {(id) => <Input id={id} value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="B21FA0000, B21FA0001" />}
          </Field>
        )}
      </div>
    </Dialog>
  )
}

// ------------------------------------------------------------------ Жагсаалт
function TopicCard({ t, onChoose, canChoose }: { t: Topic; onChoose?: () => void; canChoose: boolean }) {
  const me = useProfile()
  const staff = STAFF_ROLES.includes(me.role)
  const st = TOPIC_STATUS[t.status]
  const student = me.role === 'student'
  const pending = !student && t.project_id && t.project_status !== 'approved'
  const takenByOther = student && t.is_taken && !t.is_mine
  return (
    <article
      className={cn(
        'group flex flex-col rounded-lg border bg-surface p-5 transition-colors hover:border-brand-300',
        t.is_mine ? 'border-brand-500 ring-1 ring-brand-500' : 'border-line',
        takenByOther && 'opacity-70',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {t.is_mine ? (
          <Badge tone="blue" dot>
            Таны сэдэв
          </Badge>
        ) : takenByOther ? (
          <Badge tone="slate">Өөр оюутан сонгосон</Badge>
        ) : (
          <Badge tone={st.tone} dot>
            {st.label}
          </Badge>
        )}
        <Badge tone="slate">{t.thesis_type_name}</Badge>
        {pending && <Badge tone="amber">Хүсэлт ирсэн</Badge>}
        {t.staff_only && (
          <Lock className="size-3.5 shrink-0 text-slate-500" role="img" aria-label="Зөвхөн багш нарт" />
        )}
        {staff && (t.similar?.length ?? 0) > 0 && (
          <span title={`Төстэй: ${t.similar!.map((x) => `«${x.title}»`).join(', ')}`}>
            <Badge tone="amber">Давхцаж магадгүй</Badge>
          </span>
        )}
      </div>
      {staff && (t.similar?.length ?? 0) > 0 && (
        <p className="mt-2 text-xs text-accent-600">
          Төстэй сэдэв:{' '}
          {t.similar!.map((x, i) => (
            <span key={x.id}>
              {i > 0 && ', '}
              <Link to={`/topics/${x.id}`} className="underline">
                {x.title}
              </Link>
            </span>
          ))}
        </p>
      )}
      <Link to={`/topics/${t.id}`} className="mt-3 text-base leading-snug font-bold text-navy-900 group-hover:text-brand-700">
        {t.title}
      </Link>
      {t.problem && <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-slate-500">{t.problem}</p>}
      {t.selected_students && !t.members.length && (
        <p className="mt-3 flex items-center gap-1.5 text-[13px] text-slate-700">
          <Users className="size-3.5 text-slate-400" />
          <span className="font-medium">{t.selected_students}</span>
        </p>
      )}
      {t.direction && (
        <p className="mt-3 text-xs text-slate-500">
          <span className="font-medium text-slate-700">Чиглэл:</span> {t.direction}
        </p>
      )}
      <div className="mt-auto flex items-center gap-2 pt-5">
        <Avatar name={t.proposed_by_name} size="sm" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[12.5px] font-medium text-slate-700">{t.proposed_by_name}</p>
          <p className="text-[11px] text-slate-400">{timeAgo(t.created_at)}</p>
        </div>
        {staff && t.comment_count > 0 && (
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <MessageCircle className="size-3.5" /> {t.comment_count}
          </span>
        )}
        {t.members.length > 0 && (
          <span className="inline-flex items-center gap-1 text-xs text-slate-500" title={t.members.map((m) => m.full_name).join(', ')}>
            <Users className="size-3.5" /> {t.members.length}
          </span>
        )}
        {t.is_mine && (
          <Link to="/my-thesis" className="text-[13px] font-medium text-brand-600 hover:underline">
            Миний диплом →
          </Link>
        )}
        {canChoose && t.status === 'open' && !t.project_id && !t.is_taken && onChoose && (
          <Button size="sm" onClick={onChoose}>
            Сонгох
          </Button>
        )}
      </div>
    </article>
  )
}

function TopicBadges({ t }: { t: Topic }) {
  const me = useProfile()
  const staff = STAFF_ROLES.includes(me.role)
  const student = me.role === 'student'
  const st = TOPIC_STATUS[t.status]
  const pending = !student && t.project_id && t.project_status !== 'approved'
  return (
    <>
      {t.is_mine ? (
        <Badge tone="blue" dot>Таны сэдэв</Badge>
      ) : student && t.is_taken ? (
        <Badge tone="slate">Сонгогдсон</Badge>
      ) : (
        <Badge tone={st.tone} dot>{st.label}</Badge>
      )}
      {pending && <Badge tone="amber">Хүсэлт ирсэн</Badge>}
      {t.staff_only && (
        <Lock className="size-3.5 shrink-0 text-slate-500" role="img" aria-label="Зөвхөн багш нарт" />
      )}
      {staff && (t.similar?.length ?? 0) > 0 && (
        <span title={`Төстэй: ${t.similar!.map((x) => `«${x.title}»`).join(', ')}`}>
          <Badge tone="amber">Давхцаж магадгүй</Badge>
        </span>
      )}
    </>
  )
}

function TopicTable({ list, canChoose, onChoose }: { list: Topic[]; canChoose: boolean; onChoose: (t: Topic) => void }) {
  const me = useProfile()
  const staff = STAFF_ROLES.includes(me.role)
  return (
    <div className="rounded-lg border border-line">
      <Table className="rounded-lg">
        <thead>
          <tr>
            <Th>Сэдэв</Th>
            <Th className="w-[180px]">Төрөл</Th>
            <Th className="w-[200px]">Санал болгосон багш</Th>
            <Th className="w-[120px] text-right">Үйлдэл</Th>
          </tr>
        </thead>
        <tbody>
          {list.map((t) => (
            <tr key={t.id} className={cn(t.is_mine && 'bg-brand-50!')}>
              <Td>
                <Link to={`/topics/${t.id}`} className="font-semibold text-navy-900 hover:text-brand-700 hover:underline">
                  {t.title}
                </Link>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <TopicBadges t={t} />
                  {staff && t.comment_count > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <MessageCircle className="size-3.5" /> {t.comment_count}
                    </span>
                  )}
                  {t.members.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500" title={t.members.map((m) => m.full_name).join(', ')}>
                      <Users className="size-3.5" /> {t.members.length}
                    </span>
                  )}
                </div>
              </Td>
              <Td className="text-slate-700">{t.thesis_type_name}</Td>
              <Td>
                <div className="flex items-center gap-2">
                  <Avatar name={t.proposed_by_name} size="sm" />
                  <span className="text-slate-700">{t.proposed_by_name}</span>
                </div>
              </Td>
              <Td className="text-right">
                {t.is_mine ? (
                  <Link to="/my-thesis" className="text-[13px] font-semibold text-brand-600 hover:underline">
                    Миний диплом →
                  </Link>
                ) : canChoose && t.status === 'open' && !t.project_id && !t.is_taken ? (
                  <Button size="sm" onClick={() => onChoose(t)}>
                    Сонгох
                  </Button>
                ) : (
                  <Link to={`/topics/${t.id}`} className="inline-flex h-[30px] items-center rounded-lg bg-brand-50 px-3.5 text-xs font-semibold text-brand-700 hover:bg-brand-100">
                    Харах
                  </Link>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  )
}

type TopicView = 'list' | 'grid'
const VIEW_KEY = 'dtyaus.topics.view'

/** Байгууллагад илгээх нийтийн холбоос: үүсгэх, хуулах, шинэчлэх, хаах */
function OrgLinkButton() {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const { data: token, loading, reload } = useAsync(
    () => (open ? api<{ token: string | null }>('/topics-org-link').then((r) => r.token) : Promise.resolve(null)),
    [open],
  )
  const [busy, setBusy] = useState(false)
  const url = token ? `${window.location.origin}/org/${token}` : ''

  async function run(method: 'POST' | 'DELETE') {
    setBusy(true)
    try {
      await api('/topics-org-link', { method })
      await reload()
      toast.success(method === 'POST' ? 'Шинэ холбоос үүслээ.' : 'Холбоос хаагдлаа.')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(url)
    toast.success('Холбоос хуулагдлаа.')
  }

  return (
    <>
      <Button variant="secondary" icon={<Link2 className="size-4" />} onClick={() => setOpen(true)}>
        Байгууллагад холбоос
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Байгууллагад илгээх холбоос">
        {loading ? (
          <LoadingState />
        ) : url ? (
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Холбоос" />
              <Button icon={<Copy className="size-4" />} onClick={copy}>
                Хуулах
              </Button>
            </div>
            <div className="flex justify-between gap-2">
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline">
                <ExternalLink className="size-4" /> Нээж харах
              </a>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" loading={busy} icon={<RefreshCw className="size-4" />} onClick={() => run('POST')}>
                  Шинэчлэх
                </Button>
                <Button variant="ghost" size="sm" disabled={busy} className="text-red-700" onClick={() => run('DELETE')}>
                  Хаах
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <Button loading={busy} icon={<Link2 className="size-4" />} onClick={() => run('POST')} className="w-full">
            Холбоос үүсгэх
          </Button>
        )}
      </Dialog>
    </>
  )
}

export function TopicsPage() {
  const me = useProfile()
  const staff = STAFF_ROLES.includes(me.role)
  const { data, loading, error, reload } = useAsync(() => api<{ topics: Topic[] }>('/topics').then((r) => r.topics), [])
  const mine = useAsync(() => (me.role === 'student' ? api<{ project: unknown }>('/projects/mine').then((r) => r.project) : Promise.resolve(null)), [])
  const [tab, setTab] = useState<'all' | TopicStatus | 'mine'>(staff ? 'all' : 'open')
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [creating, setCreating] = useState(false)
  const [choosing, setChoosing] = useState<Topic | null>(null)
  const [view, setViewState] = useState<TopicView>(() => (localStorage.getItem(VIEW_KEY) === 'grid' ? 'grid' : 'list'))
  const setView = (v: TopicView) => {
    setViewState(v)
    localStorage.setItem(VIEW_KEY, v)
  }
  const { meta } = useMeta()

  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data ?? [])
      .filter((t) =>
        me.role === 'student'
          ? tab === 'mine'
            ? t.is_mine || t.proposed_by === me.id
            : t.status === 'open' && !t.is_taken && !t.is_mine
          : tab === 'all'
            ? true
            : tab === 'mine'
              ? t.proposed_by === me.id
              : t.status === tab,
      )
      .filter((t) => !type || t.thesis_type === type)
      .filter((t) => !term || `${t.title} ${t.problem} ${t.direction} ${t.proposed_by_name}`.toLowerCase().includes(term))
  }, [data, tab, q, type, me.id])

  const count = (s: TopicStatus) => (data ?? []).filter((t) => t.status === s).length
  const canChoose = me.role === 'student' && !mine.data

  return (
    <>
      <PageHeader
        title={staff ? 'Сэдэв боловсруулах, хэлэлцэх' : 'Дипломын сэдэв сонгох'}
        actions={
          staff && me.role !== 'reviewer' ? (
            <div className="flex gap-2">
              {MANAGER_ROLES.includes(me.role) && <OrgLinkButton />}
              <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
                Сэдэв санал болгох
              </Button>
            </div>
          ) : me.role === 'student' && !mine.data ? (
            <Link to="/my-thesis" className="inline-flex h-9 items-center gap-2 rounded-lg bg-surface px-[18px] text-sm font-semibold text-brand-700 ring-1 ring-brand-200 ring-inset hover:bg-brand-50">
              <Lightbulb className="size-4" /> Өөрийн сэдэв санал болгох
            </Link>
          ) : undefined
        }
      />
      {me.role === 'student' && Boolean(mine.data) && (
        <div className="mb-6">
          <Notice tone="blue" title="Та сэдвээ сонгосон байна">
            Явцаа <Link to="/my-thesis" className="font-medium underline">Миний диплом</Link> хэсгээс харна уу.
          </Notice>
        </div>
      )}
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Сэдэв, багш, чиглэлээр хайх" className="pl-9" aria-label="Сэдэв хайх" />
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Select value={type} onChange={(e) => setType(e.target.value)} className="w-full sm:w-56" aria-label="Төрлөөр шүүх">
          <option value="">Бүх төрөл</option>
          {meta?.thesis_types.map((t) => (
            <option key={t.code} value={t.code}>
              {t.name}
            </option>
          ))}
        </Select>
        <Tabs
          value={tab}
          onChange={setTab}
          items={
            staff
              ? [
                  { value: 'all', label: 'Бүгд', count: data?.length ?? 0 },
                  { value: 'proposed', label: 'Хэлэлцүүлэгт', count: count('proposed') },
                  { value: 'open', label: 'Нээлттэй', count: count('open') },
                  { value: 'taken', label: 'Сонгогдсон', count: count('taken') },
                  { value: 'mine', label: 'Миний' },
                ]
              : [
                  { value: 'open', label: 'Сонгох боломжтой', count: (data ?? []).filter((t) => t.status === 'open' && !t.is_taken).length },
                  ...((data ?? []).some((t) => t.is_mine || t.proposed_by === me.id) ? [{ value: 'mine' as const, label: 'Миний сэдэв' }] : []),
                ]
          }
        />
        <div className="ml-auto inline-flex rounded-lg bg-muted p-1" role="radiogroup" aria-label="Харагдац">
          {(
            [
              ['list', 'Жагсаалт', List],
              ['grid', 'Карт', LayoutGrid],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              onClick={() => setView(v)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-sm transition-colors',
                view === v ? 'bg-surface font-semibold text-navy-950 shadow-[0_1px_3px_rgb(0_0_0/0.1)]' : 'text-slate-600 hover:text-navy-950',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : list.length === 0 ? (
        <Card>
          {me.role === 'student' && tab === 'open' && !q.trim() && !type ? (
            <EmptyState icon={<Lightbulb className="size-5" />} title="Одоогоор сонгох боломжтой сэдэв алга" />
          ) : (
            <EmptyState icon={<Lightbulb className="size-5" />} title="Сэдэв олдсонгүй" description="Шүүлтүүрээ өөрчлөх эсвэл шинэ сэдэв санал болгоно уу." />
          )}
        </Card>
      ) : view === 'list' ? (
        <TopicTable list={list} canChoose={canChoose} onChoose={setChoosing} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((t) => (
            <TopicCard key={t.id} t={t} canChoose={canChoose} onChoose={() => setChoosing(t)} />
          ))}
        </div>
      )}
      {creating && <TopicDialog open onClose={() => setCreating(false)} onSaved={() => void reload()} />}
      <ChooseDialog topic={choosing} onClose={() => setChoosing(null)} />
    </>
  )
}

// ------------------------------------------------------------------ Дэлгэрэнгүй ба хэлэлцүүлэг
export function TopicDetailPage() {
  const { id } = useParams()
  const me = useProfile()
  const toast = useToast()
  const navigate = useNavigate()
  const { data, loading, error, reload } = useAsync(() => api<{ topic: Topic; comments: TopicComment[] }>(`/topics/${id}`), [id])
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [choosing, setChoosing] = useState<Topic | null>(null)
  const mine = useAsync(() => (me.role === 'student' ? api<{ project: unknown }>('/projects/mine').then((r) => r.project) : Promise.resolve(null)), [])

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />
  const t = data.topic
  const staff = STAFF_ROLES.includes(me.role)
  const manager = MANAGER_ROLES.includes(me.role)
  const owner = t.proposed_by === me.id
  const editable = (owner || manager) && (t.status === 'proposed' || t.status === 'open') && !t.project_id

  async function publish(publish: boolean) {
    setBusy(true)
    try {
      await api(`/topics/${t.id}/publish`, { method: 'POST', body: { publish } })
      toast.success(publish ? 'Сэдэв оюутнуудад нээгдлээ.' : 'Сэдэв хэлэлцүүлэгт буцлаа.')
      await reload()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await api(`/topics/${t.id}`, { method: 'DELETE' })
      toast.success('Сэдэв устгагдлаа.')
      navigate('/topics')
    } catch (e) {
      toast.error(errorMessage(e))
      setBusy(false)
    }
  }

  const sections: [string, string][] = [
    ['Асуудал, үндэслэл', t.problem],
    ['Зорилго', t.objective],
    ['Хүлээгдэж буй үр дүн', t.expected_result],
    ['Санал болгож буй чиглэл', t.direction],
  ]

  return (
    <>
      <Link to="/topics" className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-navy-900">
        <ArrowLeft className="size-4" /> Сэдвийн сан
      </Link>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <Card className="overflow-hidden">
            <div className="border-b border-line bg-gradient-to-br from-paper to-white px-6 py-6">
              <div className="flex flex-wrap items-center gap-2">
                {me.role === 'student' && t.is_mine ? (
                  <Badge tone="blue" dot>
                    Таны сэдэв
                  </Badge>
                ) : me.role === 'student' && t.is_taken ? (
                  <Badge tone="slate">Өөр оюутан сонгосон</Badge>
                ) : (
                  <Badge tone={TOPIC_STATUS[t.status].tone} dot>
                    {TOPIC_STATUS[t.status].label}
                  </Badge>
                )}
                <Badge>{t.thesis_type_name}</Badge>
                {t.staff_only && (
                  <Lock className="size-3.5 shrink-0 text-slate-500" role="img" aria-label="Зөвхөн багш нарт" />
                )}
              </div>
              <h1 className="mt-3 font-display text-2xl leading-tight font-semibold text-navy-900">{t.title}</h1>
              {t.title_en && <p className="mt-1 text-sm text-slate-500 italic">{t.title_en}</p>}
              <div className="mt-4 flex items-center gap-2.5">
                <Avatar name={t.proposed_by_name} size="sm" />
                <p className="text-[13px] text-slate-600">
                  <span className="font-medium text-slate-800">{t.proposed_by_name}</span> санал болгосон · {timeAgo(t.created_at)}
                </p>
              </div>
            </div>
            <CardBody className="space-y-5 pt-5">
              {sections
                .filter(([, v]) => v)
                .map(([label, v]) => (
                  <div key={label}>
                    <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">{label}</p>
                    <p className="mt-1.5 text-[14px] leading-relaxed whitespace-pre-line text-slate-700">{v}</p>
                  </div>
                ))}
              {t.organization && (
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Байгууллага</p>
                  <p className="mt-1.5 text-[14px] text-slate-700">{t.organization}</p>
                  {t.org_contact && <p className="mt-0.5 text-[13px] text-slate-500">{t.org_contact}</p>}
                </div>
              )}
              {t.note && (
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Тайлбар</p>
                  <p className="mt-1.5 text-[14px] whitespace-pre-line text-slate-700">{t.note}</p>
                </div>
              )}
              {t.selected_students && !t.members.length && staff && (
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Сонгосон оюутан (Excel)</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {t.selected_students.split(', ').map((n) => (
                      <span key={n} className="inline-flex items-center gap-2 rounded-full bg-paper py-1 pr-3 pl-1 text-[13px] ring-1 ring-line">
                        <Avatar name={n} size="sm" /> {n}
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-slate-500">Оюутны бүртгэл системд орсны дараа төсөлтэй холбогдоно.</p>
                </div>
              )}
              {t.members.length > 0 && staff && (
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">Сонгосон оюутан</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {t.members.map((m) => (
                      <span key={m.id} className="inline-flex items-center gap-2 rounded-full bg-paper py-1 pr-3 pl-1 text-[13px] ring-1 ring-line">
                        <Avatar name={m.full_name} size="sm" /> {m.full_name}
                        <span className="text-xs text-slate-400">{m.student_code}</span>
                      </span>
                    ))}
                  </div>
                  {t.project_id && (
                    <Link to={`/projects/${t.project_id}`} className="mt-3 inline-block text-[13px] font-medium text-brand-600 hover:underline">
                      Төслийг харах →
                    </Link>
                  )}
                </div>
              )}
            </CardBody>
            {(editable || manager || (me.role === 'student' && t.status === 'open' && !t.is_taken && !mine.data)) && (
              <div className="flex flex-wrap gap-2 border-t border-line bg-paper px-6 py-3.5">
                {me.role === 'student' && t.status === 'open' && !t.is_taken && !mine.data && (
                  <Button onClick={() => setChoosing(t)} icon={<Check className="size-4" />}>
                    Энэ сэдвийг сонгох
                  </Button>
                )}
                {manager && t.status === 'proposed' && t.proposed_by_role !== 'student' && (
                  <Button variant="success" onClick={() => void publish(true)} loading={busy} icon={<Send className="size-4" />}>
                    Оюутнуудад нийтлэх
                  </Button>
                )}
                {manager && t.status === 'open' && !t.project_id && (
                  <Button variant="secondary" onClick={() => void publish(false)} loading={busy} icon={<Undo2 className="size-4" />}>
                    Хэлэлцүүлэгт буцаах
                  </Button>
                )}
                {editable && (
                  <Button variant="secondary" onClick={() => setEditing(true)} icon={<Pencil className="size-4" />}>
                    Засах
                  </Button>
                )}
                {editable && (
                  <Button variant="danger" className="ml-auto" onClick={() => setDeleting(true)} icon={<Trash2 className="size-4" />}>
                    Устгах
                  </Button>
                )}
              </div>
            )}
          </Card>
        </div>
        {staff && (
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <Card>
              <CardHeader title={`Сэтгэгдэл (${data.comments.length})`} description="Зөвхөн багш, тэнхимд харагдана." />
              <CardBody>
                <CommentThread
                  items={data.comments}
                  placeholder="Сэдвийн хамрах хүрээ, тохирох оюутан, санал…"
                  emptyText="Хэлэлцүүлэг хараахан эхлээгүй."
                  onSend={async (body) => {
                    try {
                      await api(`/topics/${t.id}/comments`, { method: 'POST', body: { body } })
                      await reload()
                    } catch (e) {
                      toast.error(errorMessage(e))
                      throw e
                    }
                  }}
                />
              </CardBody>
            </Card>
          </aside>
        )}
      </div>
      {editing && <TopicDialog open topic={t} onClose={() => setEditing(false)} onSaved={() => void reload()} />}
      <ConfirmDialog
        open={deleting}
        title="Сэдвийг устгах уу?"
        description={`«${t.title}» сэдэв болон түүний хэлэлцүүлэг устна.`}
        confirmLabel="Устгах"
        confirmVariant="danger"
        loading={busy}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(false)}
      />
      <ChooseDialog topic={choosing} onClose={() => setChoosing(null)} />
    </>
  )
}

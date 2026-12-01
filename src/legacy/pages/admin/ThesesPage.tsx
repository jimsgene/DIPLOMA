import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, UserCheck, UserRoundSearch } from 'lucide-react'
import { Button, Card, CardHeader, EmptyState, ErrorState, Input, LoadingState, PageHeader, Select, Table, Td, Th } from '@/components/ui'
import { RiskBadge, TopicStatusBadge } from '@/components/StatusBadge'
import { TOPIC_STATUS_LABEL } from '@/lib/labels'
import type { TopicStatus } from '@/lib/types'
import { useDepartmentData, type ThesisRow } from '@/lib/useDepartmentData'
import { formatScore } from '@/lib/utils'
import { ReviewerDialog, SupervisorDialog } from './AssignDialogs'

export function ThesesPage() {
  const { data, loading, error, reload } = useDepartmentData()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<TopicStatus | ''>('')
  const [supervisor, setSupervisor] = useState('')
  const [supDialog, setSupDialog] = useState<ThesisRow | null>(null)
  const [revDialog, setRevDialog] = useState<ThesisRow | null>(null)

  const teachers = useMemo(() => (data?.profiles ?? []).filter((p) => p.role === 'teacher'), [data])
  const reviewerCandidates = useMemo(() => (data?.profiles ?? []).filter((p) => p.role === 'teacher' || p.role === 'reviewer'), [data])
  const supervisorCounts = useMemo(
    () => (data?.rows ?? []).reduce<Record<string, number>>((acc, r) => (r.thesis.supervisor_id && (acc[r.thesis.supervisor_id] = (acc[r.thesis.supervisor_id] ?? 0) + 1), acc), {}),
    [data],
  )
  const reviewerCounts = useMemo(
    () => (data?.rows ?? []).reduce<Record<string, number>>((acc, r) => (r.assignment && (acc[r.assignment.reviewer_id] = (acc[r.assignment.reviewer_id] ?? 0) + 1), acc), {}),
    [data],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.rows ?? []).filter((r) => {
      if (status && r.thesis.status !== status) return false
      if (supervisor === 'none' && r.thesis.supervisor_id) return false
      if (supervisor && supervisor !== 'none' && r.thesis.supervisor_id !== supervisor) return false
      if (!q) return true
      return [r.thesis.title, r.thesis.student?.full_name, r.thesis.student?.student_code].some((v) => v?.toLowerCase().includes(q))
    })
  }, [data, search, status, supervisor])

  if (loading && !data) return <LoadingState />
  if (error || !data) return <ErrorState error={error} onRetry={reload} />

  const studentsWithTopic = new Set(data.rows.map((r) => r.thesis.student_id))
  const noTopic = data.profiles.filter((p) => p.role === 'student' && !studentsWithTopic.has(p.id))

  return (
    <>
      <PageHeader title="Дипломын ажлууд" description="Бүх дипломын ажил, удирдагч, шүүмжлэгчийн хуваарилалт ба явц" />

      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 px-5 py-4">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Оюутан, код, сэдвээр хайх" className="pl-9" aria-label="Хайх" />
          </div>
          <Select value={status} onChange={(e) => setStatus(e.target.value as TopicStatus | '')} className="w-48" aria-label="Төлөв">
            <option value="">Бүх төлөв</option>
            {(Object.keys(TOPIC_STATUS_LABEL) as TopicStatus[]).map((s) => (
              <option key={s} value={s}>
                {TOPIC_STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          <Select value={supervisor} onChange={(e) => setSupervisor(e.target.value)} className="w-56" aria-label="Удирдагч">
            <option value="">Бүх удирдагч</option>
            <option value="none">Удирдагчгүй</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </Select>
        </div>
        {filtered.length === 0 ? (
          <EmptyState title="Дипломын ажил олдсонгүй" description="Шүүлтүүрээ өөрчилж үзнэ үү." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Оюутан</Th>
                <Th>Сэдэв</Th>
                <Th>Төлөв</Th>
                <Th>Удирдагч</Th>
                <Th>Шүүмжлэгч</Th>
                <Th className="text-right">Үзлэг</Th>
                <Th className="text-right">Оноо</Th>
                <Th>Явц</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const approved = r.thesis.status === 'approved'
                return (
                  <tr key={r.thesis.id} className="hover:bg-slate-50">
                    <Td>
                      <p className="font-medium text-slate-900">{r.thesis.student?.full_name}</p>
                      <p className="text-xs text-slate-500">{r.thesis.student?.student_code}</p>
                    </Td>
                    <Td className="max-w-xs">
                      <Link to={`/admin/theses/${r.thesis.id}`} className="line-clamp-2 text-slate-800 hover:underline">
                        {r.thesis.title}
                      </Link>
                    </Td>
                    <Td>
                      <TopicStatusBadge status={r.thesis.status} />
                    </Td>
                    <Td>
                      {approved ? (
                        <Button size="sm" variant={r.thesis.supervisor ? 'ghost' : 'secondary'} className="-ml-2" icon={<UserCheck className="size-4" />} onClick={() => setSupDialog(r)}>
                          {r.thesis.supervisor?.full_name ?? 'Хуваарилах'}
                        </Button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </Td>
                    <Td>
                      {approved ? (
                        <Button size="sm" variant={r.assignment ? 'ghost' : 'secondary'} className="-ml-2" icon={<UserRoundSearch className="size-4" />} onClick={() => setRevDialog(r)}>
                          {r.assignment?.reviewer?.full_name ?? 'Хуваарилах'}
                        </Button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </Td>
                    <Td className="text-right tabular">
                      {approved ? `${r.progress.submittedCount}/${data.inspections.length}` : '—'}
                    </Td>
                    <Td className="text-right tabular">
                      {r.summary ? (
                        <>
                          <span className="font-medium">{formatScore(r.summary.total_score)}</span>
                          <span className="text-slate-400">/{formatScore(r.summary.total_max)}</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </Td>
                    <Td>{approved ? <RiskBadge level={r.progress.level} /> : <span className="text-slate-400">—</span>}</Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>

      {noTopic.length > 0 && (
        <Card className="mt-6">
          <CardHeader title={`Сэдэв илгээгээгүй оюутнууд (${noTopic.length})`} description="Эдгээр оюутан системд бүртгэлтэй боловч сэдвээ санал болгоогүй байна." />
          <ul className="grid gap-x-6 px-5 py-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {noTopic.map((s) => (
              <li key={s.id} className="py-1.5 text-slate-700">
                {s.full_name || s.email} <span className="text-slate-400">· {s.student_code ?? s.email}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <SupervisorDialog
        thesis={supDialog?.thesis ?? null}
        teachers={teachers}
        supervisorCounts={supervisorCounts}
        onClose={() => setSupDialog(null)}
        onSaved={() => void reload()}
      />
      <ReviewerDialog
        thesis={revDialog?.thesis ?? null}
        currentReviewerId={revDialog?.assignment?.reviewer_id ?? null}
        currentDueDate={revDialog?.assignment?.due_date ?? null}
        candidates={reviewerCandidates}
        reviewerCounts={reviewerCounts}
        onClose={() => setRevDialog(null)}
        onSaved={() => void reload()}
      />
    </>
  )
}

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { useProfile } from '@/auth/AuthProvider'
import { Badge, Card, ConfirmDialog, EmptyState, ErrorState, Input, LoadingState, Notice, PageHeader, Select, Table, Td, Th } from '@/components/ui'
import { useToast } from '@/components/toast'
import { fetchProfiles } from '@/lib/api'
import { ROLE_LABEL } from '@/lib/labels'
import { supabase, unwrap } from '@/lib/supabase'
import type { AppRole, Profile } from '@/lib/types'
import { useAsync } from '@/lib/useAsync'
import { errorMessage, formatDate } from '@/lib/utils'

export function UsersPage() {
  const me = useProfile()
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(() => fetchProfiles(), [])
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<AppRole | ''>('')
  const [pending, setPending] = useState<{ user: Profile; role: AppRole } | null>(null)
  const [saving, setSaving] = useState(false)

  const list = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data ?? []).filter(
      (p) => (!role || p.role === role) && (!q || [p.full_name, p.email, p.student_code].some((v) => v?.toLowerCase().includes(q))),
    )
  }, [data, search, role])

  if (loading && !data) return <LoadingState />
  if (error) return <ErrorState error={error} onRetry={reload} />

  const counts = (data ?? []).reduce<Record<string, number>>((acc, p) => ((acc[p.role] = (acc[p.role] ?? 0) + 1), acc), {})

  async function applyRole() {
    if (!pending) return
    setSaving(true)
    try {
      unwrap(await supabase.from('profiles').update({ role: pending.role }).eq('id', pending.user.id))
      toast.success(`${pending.user.full_name || pending.user.email} хэрэглэгчийн эрх “${ROLE_LABEL[pending.role]}” боллоо.`)
      setPending(null)
      await reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title="Хэрэглэгчид" description="Системийн хэрэглэгчид ба эрхийн түвшин" />
      <div className="mb-6">
        <Notice tone="blue">
          Оюутнууд нэвтрэх хуудасны “бүртгүүлэх” холбоосоор өөрсдөө бүртгүүлнэ. Багш, шүүмжлэгч бүртгүүлсний дараа энд эрхийг нь “Багш” эсвэл “Шүүмжлэгч” болгож өөрчилнө.
        </Notice>
      </div>
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 px-5 py-4">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Нэр, имэйл, кодоор хайх" className="pl-9" aria-label="Хайх" />
          </div>
          <Select value={role} onChange={(e) => setRole(e.target.value as AppRole | '')} className="w-60" aria-label="Эрхээр шүүх">
            <option value="">Бүх эрх ({data?.length ?? 0})</option>
            {(Object.keys(ROLE_LABEL) as AppRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]} ({counts[r] ?? 0})
              </option>
            ))}
          </Select>
        </div>
        {list.length === 0 ? (
          <EmptyState title="Хэрэглэгч олдсонгүй" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Нэр</Th>
                <Th>Имэйл</Th>
                <Th>Код / албан тушаал</Th>
                <Th>Бүртгэсэн</Th>
                <Th>Эрх</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <Td className="font-medium text-slate-900">
                    {p.full_name || '—'} {p.id === me.id && <Badge tone="blue">Та</Badge>}
                  </Td>
                  <Td className="text-slate-600">{p.email}</Td>
                  <Td className="text-slate-600">{p.student_code ?? p.position ?? '—'}</Td>
                  <Td className="text-slate-600">{formatDate(p.created_at)}</Td>
                  <Td>
                    <Select
                      value={p.role}
                      disabled={p.id === me.id}
                      onChange={(e) => setPending({ user: p, role: e.target.value as AppRole })}
                      className="h-8 w-56"
                      aria-label={`${p.full_name} эрх`}
                      title={p.id === me.id ? 'Өөрийн эрхийг өөрчлөх боломжгүй' : undefined}
                    >
                      {(Object.keys(ROLE_LABEL) as AppRole[]).map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </Select>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <ConfirmDialog
        open={!!pending}
        onClose={() => setPending(null)}
        title="Эрх өөрчлөх үү?"
        description={
          pending && (
            <>
              <strong>{pending.user.full_name || pending.user.email}</strong> хэрэглэгчийн эрхийг “{ROLE_LABEL[pending.user.role]}”-с “{ROLE_LABEL[pending.role]}” болгоно. Хэрэглэгч дахин
              нэвтэрсний дараа шинэ цэс харагдана.
            </>
          )
        }
        confirmLabel="Өөрчлөх"
        loading={saving}
        onConfirm={() => void applyRole()}
      />
    </>
  )
}

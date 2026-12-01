import { useEffect, useState } from 'react'
import { useProfile } from '@/auth/AuthProvider'
import { Button, Dialog, Field, Input, Notice, Select } from '@/components/ui'
import { useToast } from '@/components/toast'
import { assignReviewer, assignSupervisor } from '@/lib/api'
import { ROLE_LABEL } from '@/lib/labels'
import type { Profile, ThesisProject } from '@/lib/types'
import { errorMessage } from '@/lib/utils'

/** Багш бүрийн удирдаж буй оюутны тоо (ачааллыг харуулах) */
function loadLabel(p: Profile, counts?: Record<string, number>) {
  const base = `${p.full_name || p.email}${p.position ? ` — ${p.position}` : ''}`
  return counts ? `${base} (${counts[p.id] ?? 0} оюутан)` : base
}

export function SupervisorDialog({
  thesis,
  teachers,
  supervisorCounts,
  onClose,
  onSaved,
}: {
  thesis: Pick<ThesisProject, 'id' | 'title' | 'supervisor_id' | 'status'> | null
  teachers: Profile[]
  supervisorCounts?: Record<string, number>
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => setValue(thesis?.supervisor_id ?? ''), [thesis])

  async function save() {
    if (!thesis) return
    setSaving(true)
    try {
      await assignSupervisor(thesis.id, value || null)
      toast.success(value ? 'Удирдагч багш хуваарилагдлаа.' : 'Удирдагчийн хуваарилалтыг цуцаллаа.')
      onSaved()
      onClose()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={!!thesis}
      onClose={() => !saving && onClose()}
      title="Удирдагч багш хуваарилах"
      description={thesis?.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Болих
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={thesis?.status !== 'approved'}>
            Хадгалах
          </Button>
        </>
      }
    >
      {thesis?.status !== 'approved' ? (
        <Notice tone="amber">Зөвхөн батлагдсан сэдэвт удирдагч хуваарилна.</Notice>
      ) : (
        <Field label="Удирдагч багш" hint={supervisorCounts ? "Хаалтанд багшийн одоо удирдаж буй оюутны тоо харагдана." : undefined}>
          {(id) => (
            <Select id={id} value={value} onChange={(e) => setValue(e.target.value)}>
              <option value="">— Хуваарилаагүй —</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {loadLabel(t, supervisorCounts)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
    </Dialog>
  )
}

export function ReviewerDialog({
  thesis,
  currentReviewerId,
  currentDueDate,
  candidates,
  reviewerCounts,
  onClose,
  onSaved,
}: {
  thesis: Pick<ThesisProject, 'id' | 'title' | 'supervisor_id' | 'status'> | null
  currentReviewerId: string | null
  currentDueDate: string | null
  candidates: Profile[]
  reviewerCounts?: Record<string, number>
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const admin = useProfile()
  const [value, setValue] = useState('')
  const [due, setDue] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setValue(currentReviewerId ?? '')
    setDue(currentDueDate ?? '')
  }, [thesis, currentReviewerId, currentDueDate])

  const options = candidates.filter((c) => c.id !== thesis?.supervisor_id)

  async function save() {
    if (!thesis) return
    setSaving(true)
    try {
      await assignReviewer(thesis.id, value || null, due || null, admin.id)
      toast.success(value ? 'Шүүмжлэгч хуваарилагдлаа.' : 'Шүүмжлэгчийн хуваарилалтыг цуцаллаа.')
      onSaved()
      onClose()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={!!thesis}
      onClose={() => !saving && onClose()}
      title="Шүүмжлэгч хуваарилах"
      description={thesis?.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Болих
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={thesis?.status !== 'approved'}>
            Хадгалах
          </Button>
        </>
      }
    >
      {thesis?.status !== 'approved' ? (
        <Notice tone="amber">Зөвхөн батлагдсан сэдэвт шүүмжлэгч хуваарилна.</Notice>
      ) : (
        <div className="space-y-4">
          <Field label="Шүүмжлэгч" hint="Удирдагч багш өөрийн оюутны шүүмжлэгч байж болохгүй тул жагсаалтаас хасагдсан.">
            {(id) => (
              <Select id={id} value={value} onChange={(e) => setValue(e.target.value)}>
                <option value="">— Хуваарилаагүй —</option>
                {options.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name || t.email} · {ROLE_LABEL[t.role]}
                    {reviewerCounts ? ` (${reviewerCounts[t.id] ?? 0} шүүмж)` : ''}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Шүүмж өгөх хугацаа">{(id) => <Input id={id} type="date" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
          {currentReviewerId && !value && (
            <Notice tone="amber">Хуваарилалтыг цуцлахад шүүмжлэгчийн оруулсан шүүмж (байгаа бол) устана.</Notice>
          )}
        </div>
      )}
    </Dialog>
  )
}

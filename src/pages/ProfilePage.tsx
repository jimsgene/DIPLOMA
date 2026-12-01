import { useState, type FormEvent } from 'react'
import { Save } from 'lucide-react'
import { useAuth, useProfile } from '@/auth/AuthProvider'
import { Button, Card, CardBody, CardHeader, Field, InfoRow, Input, PageHeader } from '@/components/ui'
import { useToast } from '@/components/toast'
import { ROLE_LABEL } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import { errorMessage, formatDate } from '@/lib/utils'

export function ProfilePage() {
  const profile = useProfile()
  const { refreshProfile } = useAuth()
  const toast = useToast()
  const [fullName, setFullName] = useState(profile.full_name)
  const [phone, setPhone] = useState(profile.phone ?? '')
  const [position, setPosition] = useState(profile.position ?? '')
  const [saving, setSaving] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (fullName.trim().length < 3) {
      setNameError('Овог, нэрээ бүтэн бичнэ үү.')
      return
    }
    setNameError(null)
    setSaving(true)
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: fullName.trim(), phone: phone.trim() || null, position: position.trim() || null })
        .eq('id', profile.id)
      if (error) throw error
      await refreshProfile()
      toast.success('Профайл хадгалагдлаа.')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title="Миний профайл" description="Хувийн мэдээллээ шинэчилнэ үү. Эрхийн түвшинг зөвхөн администратор өөрчилнө." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader title="Хувийн мэдээлэл" />
          <CardBody>
            <form onSubmit={onSubmit} className="space-y-4">
              <Field label="Овог, нэр" required error={nameError}>
                {(id) => <Input id={id} value={fullName} onChange={(e) => setFullName(e.target.value)} />}
              </Field>
              <Field label="Утасны дугаар">
                {(id) => <Input id={id} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="99xxxxxx" />}
              </Field>
              {profile.role !== 'student' && (
                <Field label="Албан тушаал, эрдмийн зэрэг">
                  {(id) => <Input id={id} value={position} onChange={(e) => setPosition(e.target.value)} placeholder="Дэд профессор, Ph.D" />}
                </Field>
              )}
              <Button type="submit" loading={saving} icon={<Save className="size-4" />}>
                Хадгалах
              </Button>
            </form>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Бүртгэлийн мэдээлэл" />
          <CardBody>
            <dl className="divide-y divide-slate-100">
              <InfoRow label="Имэйл">{profile.email}</InfoRow>
              <InfoRow label="Эрх">{ROLE_LABEL[profile.role]}</InfoRow>
              {profile.student_code && <InfoRow label="Оюутны код">{profile.student_code}</InfoRow>}
              <InfoRow label="Бүртгэсэн огноо">{formatDate(profile.created_at)}</InfoRow>
            </dl>
          </CardBody>
        </Card>
      </div>
    </>
  )
}

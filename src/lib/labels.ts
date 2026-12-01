import type { Tone } from '@/components/ui'
import type { AppRole, ProjectStatus, TopicStatus, Verdict } from './types'

export const ROLE_LABEL: Record<AppRole, string> = {
  student: 'Оюутан',
  advisor: 'Багш / удирдагч',
  head: 'Тэнхимийн эрхлэгч',
  reviewer: 'Шүүмжлэгч',
  secretary: 'Нарийн бичиг',
}

export const ROLES: AppRole[] = ['student', 'advisor', 'reviewer', 'head', 'secretary']

/** Хэрэглэгч удирдах эрхтэй эрхүүд (API-ийн /api/users) */
export const MANAGER_ROLES: AppRole[] = ['head', 'secretary']
export const STAFF_ROLES: AppRole[] = ['advisor', 'head', 'secretary', 'reviewer']
export const TEACHER_ROLES: AppRole[] = ['advisor', 'head', 'secretary']

export const TOPIC_STATUS: Record<TopicStatus, { label: string; tone: Tone }> = {
  proposed: { label: 'Хэлэлцүүлэгт', tone: 'amber' },
  open: { label: 'Сонгох боломжтой', tone: 'green' },
  taken: { label: 'Сонгогдсон', tone: 'blue' },
  closed: { label: 'Хаагдсан', tone: 'slate' },
}

export const PROJECT_STATUS: Record<ProjectStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Ноорог', tone: 'slate' },
  submitted: { label: 'Хянагдаж байна', tone: 'amber' },
  revision_requested: { label: 'Засвар хүссэн', tone: 'red' },
  rejected: { label: 'Татгалзсан', tone: 'red' },
  approved: { label: 'Батлагдсан', tone: 'green' },
}

export const VERDICT: Record<Verdict, { label: string; tone: Tone; bar: 'green' | 'accent' | 'red' }> = {
  met: { label: 'Хангасан', tone: 'green', bar: 'green' },
  partial: { label: 'Хэсэгчлэн', tone: 'amber', bar: 'accent' },
  missing: { label: 'Дутуу', tone: 'red', bar: 'red' },
}

export const REGISTRATION_STATUS: Record<'submitted' | 'confirmed' | 'returned', { label: string; tone: Tone }> = {
  submitted: { label: 'Хүлээн авсан', tone: 'amber' },
  confirmed: { label: 'Баталгаажсан', tone: 'green' },
  returned: { label: 'Засвар хүссэн', tone: 'red' },
}

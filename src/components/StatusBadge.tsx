import { Badge, type Tone } from './ui'
import { RECORD_STATUS_LABEL, TOPIC_STATUS_LABEL } from '@/lib/labels'
import { RISK_LABEL, type RiskLevel } from '@/lib/progress'
import type { RecordStatus, TopicStatus } from '@/lib/types'

const TOPIC_TONE: Record<TopicStatus, Tone> = {
  draft: 'slate',
  submitted: 'blue',
  revision_requested: 'amber',
  rejected: 'red',
  approved: 'green',
}

export function TopicStatusBadge({ status }: { status: TopicStatus }) {
  return <Badge tone={TOPIC_TONE[status]}>{TOPIC_STATUS_LABEL[status]}</Badge>
}

export function RecordStatusBadge({ status }: { status: RecordStatus | null | undefined }) {
  if (!status) return <Badge tone="slate">Үнэлээгүй</Badge>
  return <Badge tone={status === 'submitted' ? 'green' : 'amber'}>{RECORD_STATUS_LABEL[status]}</Badge>
}

export function RiskBadge({ level }: { level: RiskLevel }) {
  const tone: Tone = level === 'ok' ? 'green' : level === 'late' ? 'amber' : 'red'
  return <Badge tone={tone}>{RISK_LABEL[level]}</Badge>
}

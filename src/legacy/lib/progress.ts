// Дипломын явцын төлөв (хоцрогдсон / эрсдэлтэй)-ийг тооцоолох логик
import { inspectionMax } from './api'
import type { Inspection, InspectionEvaluation, ThesisProject } from './types'
import { todayISO } from './utils'

export type ProgressFlag =
  | { kind: 'topic_pending'; label: string }
  | { kind: 'topic_needs_fix'; label: string }
  | { kind: 'no_supervisor'; label: string }
  | { kind: 'overdue'; label: string; inspectionId: string }
  | { kind: 'low_score'; label: string; inspectionId: string }

export type RiskLevel = 'ok' | 'late' | 'risk'

export interface ProjectProgress {
  flags: ProgressFlag[]
  level: RiskLevel
  submittedCount: number
  missing: Inspection[] // хугацаа нь өнгөрсөн боловч илгээгдээгүй үзлэг
}

export const RISK_LABEL: Record<RiskLevel, string> = {
  ok: 'Хэвийн',
  late: 'Хоцрогдсон',
  risk: 'Эрсдэлтэй',
}

/** Нэг дипломын явцыг шинжилнэ. Үзлэгийн оноо 50%-аас доош бол эрсдэлтэй гэж үзнэ. */
export function analyzeProject(
  project: Pick<ThesisProject, 'status' | 'supervisor_id'>,
  inspections: Inspection[],
  evaluations: InspectionEvaluation[],
): ProjectProgress {
  const flags: ProgressFlag[] = []
  const today = todayISO()
  const missing: Inspection[] = []
  let submittedCount = 0

  if (project.status === 'submitted') flags.push({ kind: 'topic_pending', label: 'Сэдэв батлагдаагүй' })
  if (project.status === 'revision_requested' || project.status === 'rejected' || project.status === 'draft')
    flags.push({ kind: 'topic_needs_fix', label: 'Сэдэв илгээгдээгүй / засвартай' })

  if (project.status === 'approved') {
    if (!project.supervisor_id) flags.push({ kind: 'no_supervisor', label: 'Удирдагчгүй' })
    for (const insp of inspections) {
      const ev = evaluations.find((e) => e.inspection_id === insp.id && e.status === 'submitted')
      if (ev) {
        submittedCount++
        const max = inspectionMax(insp)
        if (max > 0 && ev.total_score / max < 0.5) {
          flags.push({ kind: 'low_score', label: `${insp.name}: бага оноо`, inspectionId: insp.id })
        }
      } else if (insp.due_date && insp.due_date < today) {
        missing.push(insp)
        flags.push({ kind: 'overdue', label: `${insp.name} хоцорсон`, inspectionId: insp.id })
      }
    }
  }

  const hasRisk = flags.some((f) => f.kind === 'low_score')
  const isLate = flags.some((f) => f.kind === 'overdue' || f.kind === 'no_supervisor')
  return { flags, level: hasRisk ? 'risk' : isLate ? 'late' : 'ok', submittedCount, missing }
}

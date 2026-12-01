// Supabase-тай харилцах нийтлэг функцууд. Эрхийн хяналтыг өгөгдлийн сангийн RLS хийнэ.
import { supabase, unwrap } from './supabase'
import type {
  ComponentScore,
  Inspection,
  InspectionEvaluation,
  Profile,
  ProfileLite,
  RecordStatus,
  ReviewerAssignment,
  ReviewerReview,
  ScoreComponent,
  ScoreSummary,
  ThesisProject,
  ThesisWithPeople,
  TopicDecision,
  TopicDecisionRow,
} from './types'

const PROFILE_LITE = 'id, full_name, email, role, student_code, position'
export const THESIS_WITH_PEOPLE = `*, student:profiles!thesis_projects_student_id_fkey(${PROFILE_LITE}), supervisor:profiles!thesis_projects_supervisor_id_fkey(${PROFILE_LITE})`

const num = (v: unknown) => (v === null || v === undefined ? v : Number(v)) as number

function normalizeInspection(i: Inspection): Inspection {
  return {
    ...i,
    inspection_criteria: [...(i.inspection_criteria ?? [])]
      .map((c) => ({ ...c, max_score: num(c.max_score) }))
      .sort((a, b) => a.sort_order - b.sort_order),
  }
}

export async function fetchInspections(): Promise<Inspection[]> {
  const rows = unwrap(
    await supabase.from('inspections').select('*, inspection_criteria(*)').order('sort_order'),
  ) as Inspection[]
  return rows.map(normalizeInspection)
}

export async function fetchScoreComponents(): Promise<ScoreComponent[]> {
  const rows = unwrap(await supabase.from('score_components').select('*').order('sort_order')) as ScoreComponent[]
  return rows.map((c) => ({ ...c, max_score: num(c.max_score) }))
}

export function inspectionMax(i: Inspection) {
  return i.inspection_criteria.reduce((s, c) => s + c.max_score, 0)
}

function normalizeEvaluation(e: InspectionEvaluation): InspectionEvaluation {
  return {
    ...e,
    total_score: num(e.total_score),
    inspection_evaluation_items: e.inspection_evaluation_items?.map((it) => ({ ...it, score: num(it.score) })),
  }
}

function normalizeSummary(s: ScoreSummary): ScoreSummary {
  return {
    ...s,
    inspection_score: num(s.inspection_score),
    inspection_max: num(s.inspection_max),
    review_score: num(s.review_score),
    component_score: num(s.component_score),
    total_max: num(s.total_max),
    total_score: num(s.total_score),
  }
}

export async function fetchEvaluations(projectIds?: string[]): Promise<InspectionEvaluation[]> {
  let q = supabase
    .from('inspection_evaluations')
    .select('*, inspection_evaluation_items(*), evaluator:profiles!inspection_evaluations_evaluator_id_fkey(id, full_name)')
  if (projectIds) {
    if (projectIds.length === 0) return []
    q = q.in('project_id', projectIds)
  }
  const rows = unwrap(await q) as InspectionEvaluation[]
  return rows.map(normalizeEvaluation)
}

export async function fetchSummaries(): Promise<ScoreSummary[]> {
  const rows = unwrap(await supabase.from('thesis_score_summary').select('*')) as ScoreSummary[]
  return rows.map(normalizeSummary)
}

export async function fetchTheses(): Promise<ThesisWithPeople[]> {
  return unwrap(await supabase.from('thesis_projects').select(THESIS_WITH_PEOPLE).order('updated_at', { ascending: false })) as ThesisWithPeople[]
}

export async function fetchReviewerAssignments(): Promise<ReviewerAssignment[]> {
  return unwrap(
    await supabase.from('reviewer_assignments').select(`*, reviewer:profiles!reviewer_assignments_reviewer_id_fkey(${PROFILE_LITE})`),
  ) as ReviewerAssignment[]
}

export async function fetchProfiles(roles?: Profile['role'][]): Promise<Profile[]> {
  let q = supabase.from('profiles').select('*').order('full_name')
  if (roles) q = q.in('role', roles)
  return unwrap(await q) as Profile[]
}

/** Нэг дипломын бүх мэдээлэл (дэлгэрэнгүй хуудсууд, оюутны хуудас ашиглана) */
export interface ProjectBundle {
  project: ThesisWithPeople
  decisions: TopicDecisionRow[]
  inspections: Inspection[]
  evaluations: InspectionEvaluation[]
  assignment: ReviewerAssignment | null
  review: ReviewerReview | null
  components: ScoreComponent[]
  componentScores: ComponentScore[]
  summary: ScoreSummary | null
}

export async function fetchProjectBundle(projectId: string): Promise<ProjectBundle | null> {
  const project = unwrap(
    await supabase.from('thesis_projects').select(THESIS_WITH_PEOPLE).eq('id', projectId).maybeSingle(),
  ) as ThesisWithPeople | null
  if (!project) return null

  const [decisions, inspections, evaluations, assignment, components, componentScores, summary] = await Promise.all([
    supabase.from('topic_decisions').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
    fetchInspections(),
    fetchEvaluations([projectId]),
    supabase
      .from('reviewer_assignments')
      .select(`*, reviewer:profiles!reviewer_assignments_reviewer_id_fkey(${PROFILE_LITE})`)
      .eq('project_id', projectId)
      .maybeSingle(),
    fetchScoreComponents(),
    supabase.from('component_scores').select('*').eq('project_id', projectId),
    supabase.from('thesis_score_summary').select('*').eq('project_id', projectId).maybeSingle(),
  ])

  const assignmentRow = unwrap(assignment) as ReviewerAssignment | null
  let review: ReviewerReview | null = null
  if (assignmentRow) {
    const r = unwrap(await supabase.from('reviewer_reviews').select('*').eq('assignment_id', assignmentRow.id).maybeSingle()) as ReviewerReview | null
    review = r ? { ...r, score: r.score === null ? null : Number(r.score) } : null
  }

  return {
    project,
    decisions: (unwrap(decisions) as TopicDecisionRow[]) ?? [],
    inspections,
    evaluations,
    assignment: assignmentRow,
    review,
    components,
    componentScores: ((unwrap(componentScores) as ComponentScore[]) ?? []).map((c) => ({ ...c, score: Number(c.score) })),
    summary: summary.data ? normalizeSummary(summary.data as ScoreSummary) : null,
  }
}

// ------------------------------------------------------------------ mutations

export type ThesisDraft = Pick<
  ThesisProject,
  'title' | 'description' | 'problem_statement' | 'objectives' | 'methodology' | 'expected_results' | 'thesis_type' | 'organization'
>

export async function saveMyThesis(studentId: string, existingId: string | null, draft: ThesisDraft, status: 'draft' | 'submitted') {
  if (existingId) {
    const res = await supabase.from('thesis_projects').update({ ...draft, status }).eq('id', existingId).select('id')
    const rows = unwrap(res) as { id: string }[]
    if (rows.length === 0) throw new Error('Энэ төлөвт байгаа сэдвийг засах боломжгүй.')
    return rows[0].id
  }
  const row = unwrap(
    await supabase.from('thesis_projects').insert({ ...draft, status, student_id: studentId }).select('id').single(),
  ) as { id: string }
  return row.id
}

export async function decideTopic(projectId: string, decision: TopicDecision, comment: string) {
  unwrap(await supabase.rpc('decide_topic', { p_project: projectId, p_decision: decision, p_comment: comment || null }))
}

export async function assignSupervisor(projectId: string, teacherId: string | null) {
  const rows = unwrap(
    await supabase.from('thesis_projects').update({ supervisor_id: teacherId }).eq('id', projectId).select('id'),
  ) as { id: string }[]
  if (rows.length === 0) throw new Error('Удирдагч оноох эрх байхгүй байна.')
}

export async function assignReviewer(projectId: string, reviewerId: string | null, dueDate: string | null, adminId: string) {
  if (!reviewerId) {
    unwrap(await supabase.from('reviewer_assignments').delete().eq('project_id', projectId))
    return
  }
  unwrap(
    await supabase
      .from('reviewer_assignments')
      .upsert({ project_id: projectId, reviewer_id: reviewerId, due_date: dueDate || null, assigned_by: adminId }, { onConflict: 'project_id' }),
  )
}

export interface EvaluationItemInput {
  criterion_id: string
  score: number | null
  comment: string
}

export async function saveEvaluation(
  projectId: string,
  inspectionId: string,
  feedback: string,
  status: RecordStatus,
  items: EvaluationItemInput[],
) {
  unwrap(
    await supabase.rpc('save_inspection_evaluation', {
      p_project: projectId,
      p_inspection: inspectionId,
      p_feedback: feedback,
      p_status: status,
      p_items: items,
    }),
  )
}

export type ReviewDraft = Pick<ReviewerReview, 'significance' | 'analysis' | 'weaknesses' | 'conclusion' | 'score'>

export async function saveReview(assignmentId: string, draft: ReviewDraft, status: RecordStatus) {
  unwrap(
    await supabase.from('reviewer_reviews').upsert({ assignment_id: assignmentId, ...draft, status }, { onConflict: 'assignment_id' }),
  )
}

export async function saveComponentScore(projectId: string, componentId: string, score: number | null, comment: string) {
  if (score === null) {
    unwrap(await supabase.from('component_scores').delete().eq('project_id', projectId).eq('component_id', componentId))
    return
  }
  unwrap(
    await supabase
      .from('component_scores')
      .upsert({ project_id: projectId, component_id: componentId, score, comment }, { onConflict: 'project_id,component_id' }),
  )
}

export type { ProfileLite }

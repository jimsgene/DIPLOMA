// Админ, багшийн самбар, тайланд ашиглах нэгдсэн өгөгдөл. RLS нь хэрэглэгчийн эрхээр шүүнэ.
import {
  fetchEvaluations,
  fetchInspections,
  fetchProfiles,
  fetchReviewerAssignments,
  fetchScoreComponents,
  fetchSummaries,
  fetchTheses,
} from './api'
import { analyzeProject, type ProjectProgress } from './progress'
import { supabase, unwrap } from './supabase'
import type {
  ComponentScore,
  Inspection,
  InspectionEvaluation,
  Profile,
  ReviewerAssignment,
  ReviewerReview,
  ScoreComponent,
  ScoreSummary,
  ThesisWithPeople,
} from './types'
import { useAsync } from './useAsync'

export interface ThesisRow {
  thesis: ThesisWithPeople
  evaluations: InspectionEvaluation[]
  summary: ScoreSummary | undefined
  assignment: ReviewerAssignment | undefined
  review: ReviewerReview | undefined
  componentScores: ComponentScore[]
  progress: ProjectProgress
}

export interface DepartmentData {
  rows: ThesisRow[]
  inspections: Inspection[]
  components: ScoreComponent[]
  profiles: Profile[]
}

export async function loadDepartmentData(includeProfiles: boolean): Promise<DepartmentData> {
  const [theses, inspections, components, summaries, assignments, profiles] = await Promise.all([
    fetchTheses(),
    fetchInspections(),
    fetchScoreComponents(),
    fetchSummaries(),
    fetchReviewerAssignments(),
    includeProfiles ? fetchProfiles() : Promise.resolve([] as Profile[]),
  ])
  const [evaluations, reviewsRes, componentScoresRes] = await Promise.all([
    fetchEvaluations(theses.map((t) => t.id)),
    supabase.from('reviewer_reviews').select('*'),
    supabase.from('component_scores').select('*'),
  ])
  const reviews = (unwrap(reviewsRes) as ReviewerReview[]).map((r) => ({ ...r, score: r.score === null ? null : Number(r.score) }))
  const componentScores = (unwrap(componentScoresRes) as ComponentScore[]).map((c) => ({ ...c, score: Number(c.score) }))
  const rows = theses.map((thesis) => {
    const evs = evaluations.filter((e) => e.project_id === thesis.id)
    const assignment = assignments.find((a) => a.project_id === thesis.id)
    return {
      thesis,
      evaluations: evs,
      summary: summaries.find((s) => s.project_id === thesis.id),
      assignment,
      review: assignment ? reviews.find((r) => r.assignment_id === assignment.id) : undefined,
      componentScores: componentScores.filter((c) => c.project_id === thesis.id),
      progress: analyzeProject(thesis, inspections, evs),
    }
  })
  return { rows, inspections, components, profiles }
}

export function useDepartmentData(includeProfiles = true) {
  return useAsync(() => loadDepartmentData(includeProfiles), [includeProfiles])
}

// Өгөгдлийн сангийн schema-тай (supabase/migrations) нийцүүлсэн төрлүүд

export type AppRole = 'admin' | 'teacher' | 'student' | 'reviewer'
export type TopicStatus = 'draft' | 'submitted' | 'revision_requested' | 'rejected' | 'approved'
export type ThesisType = 'development' | 'analysis_design' | 'research' | 'innovation'
export type RecordStatus = 'draft' | 'submitted'
export type TopicDecision = 'approved' | 'rejected' | 'revision_requested'
export type ComponentSource = 'manual' | 'review'

export interface Profile {
  id: string
  email: string
  full_name: string
  role: AppRole
  student_code: string | null
  phone: string | null
  position: string | null
  created_at: string
  updated_at: string
}

export type ProfileLite = Pick<Profile, 'id' | 'full_name' | 'email' | 'role' | 'student_code' | 'position'>

export interface ThesisProject {
  id: string
  student_id: string
  title: string
  description: string
  problem_statement: string
  objectives: string
  methodology: string
  expected_results: string
  thesis_type: ThesisType
  organization: string
  academic_year: string
  status: TopicStatus
  admin_comment: string | null
  submitted_at: string | null
  decided_at: string | null
  decided_by: string | null
  supervisor_id: string | null
  supervisor_assigned_at: string | null
  created_at: string
  updated_at: string
}

export interface ThesisWithPeople extends ThesisProject {
  student: ProfileLite | null
  supervisor: ProfileLite | null
}

export interface TopicDecisionRow {
  id: string
  project_id: string
  decision: TopicDecision
  comment: string | null
  decided_by: string | null
  created_at: string
}

export interface InspectionCriterion {
  id: string
  inspection_id: string
  name: string
  max_score: number
  sort_order: number
}

export interface Inspection {
  id: string
  name: string
  description: string
  sort_order: number
  start_date: string | null
  due_date: string | null
  is_open: boolean
  inspection_criteria: InspectionCriterion[]
}

export interface EvaluationItem {
  id: string
  evaluation_id: string
  criterion_id: string
  score: number
  comment: string
}

export interface InspectionEvaluation {
  id: string
  project_id: string
  inspection_id: string
  evaluator_id: string | null
  feedback: string
  total_score: number
  status: RecordStatus
  evaluated_at: string | null
  updated_at: string
  inspection_evaluation_items?: EvaluationItem[]
  evaluator?: Pick<Profile, 'id' | 'full_name'> | null
}

export interface ReviewerAssignment {
  id: string
  project_id: string
  reviewer_id: string
  due_date: string | null
  created_at: string
  reviewer?: ProfileLite | null
}

export interface ReviewerReview {
  id: string
  assignment_id: string
  significance: string
  analysis: string
  weaknesses: string
  conclusion: string
  score: number | null
  status: RecordStatus
  submitted_at: string | null
  updated_at: string
}

export interface ScoreComponent {
  id: string
  name: string
  max_score: number
  source: ComponentSource
  sort_order: number
}

export interface ComponentScore {
  id: string
  project_id: string
  component_id: string
  score: number
  comment: string
}

export interface ScoreSummary {
  project_id: string
  student_id: string
  supervisor_id: string | null
  inspection_count: number
  submitted_inspection_count: number
  inspection_score: number
  inspection_max: number
  review_score: number
  component_score: number
  total_max: number
  total_score: number
}

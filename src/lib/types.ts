// Express API (server/) болон db/schema.sql, db/migrations-тэй нийцсэн төрлүүд

export type AppRole = 'student' | 'advisor' | 'head' | 'reviewer' | 'secretary'

export interface User {
  id: number
  email: string
  full_name: string
  role: AppRole
  student_code: string | null
  phone: string | null
  position: string | null
  organization: string | null
  degree?: string | null
  office?: string | null
  has_photo?: boolean
  /** Төгсөлтийн нарийн бичгээр томилогдсон бол 'secretary' */
  acting_role?: AppRole | null
  /** Бүртгэл дээрх жинхэнэ эрх */
  base_role?: AppRole
  /** Оюутан идэвхтэй жилийн өөрийн үнэлгээг хараахан бөглөөгүй бол true */
  needs_self_assessment?: boolean
  is_active: boolean
  created_at: string
  updated_at: string
}

export type TopicStatus = 'proposed' | 'open' | 'taken' | 'closed'
export type ProjectStatus = 'draft' | 'submitted' | 'revision_requested' | 'rejected' | 'approved'
export type MilestoneCode = 'insp1' | 'insp2' | 'insp3' | 'pre_defense' | 'final_defense' | 'review'
export type Verdict = 'met' | 'partial' | 'missing'
export type AiStatus = 'pending' | 'running' | 'done' | 'failed'

export interface ThesisType {
  code: string
  name: string
  min_members: number
  max_members: number
}

export interface Milestone {
  id: number
  code: MilestoneCode
  name: string
  sort_order: number
  max_score: number
  start_date: string | null
  due_date: string | null
  is_open: boolean
  instructions: string
  /** NULL бол анхдагч (эцсийн хамгаалалт 3, шүүмж 1, бусад 2) */
  quorum?: number | null
  effective_quorum?: number
}

export interface LetterStep {
  min: number
  letter: string
}

export interface Meta {
  year: {
    id: number
    name: string
    semester: number
    start_date: string
    end_date: string
    registration_open: boolean
    review_days_before: number
    grades_status: 'open' | 'checked' | 'approved'
    grades_checked_at: string | null
    grades_approved_at: string | null
    grades_checked_by_name: string | null
    grades_approved_by_name: string | null
    secretary_id: number | null
    secretary_name: string | null
    // Дүнгийн тохиргоо (SRS FR-TOH-06)
    admit_threshold: number
    divergence_delta: number
    adjust_max: number
    advisor_load_max: number
    letter_scale: LetterStep[]
    workload_rates: Record<string, number>
  } | null
  thesis_types: ThesisType[]
  advisors: { id: number; full_name: string; position: string | null; role: AppRole }[]
  milestones: Milestone[]
  ai_engine: 'claude' | 'heuristic'
}

export interface MemberRef {
  id: number
  full_name: string
  student_code: string | null
  email?: string
  is_leader?: boolean
}

export interface Topic {
  id: number
  thesis_type: string
  thesis_type_name: string
  title: string
  title_en: string | null
  problem: string
  objective: string
  expected_result: string
  direction: string
  organization: string | null
  status: TopicStatus
  /** Зөвхөн багш, эрхлэгч, нарийн бичигт харагдана (Excel-ээс оруулсан) */
  staff_only: boolean
  /** Excel-д бичигдсэн сонгосон оюутны нэр */
  selected_students: string
  note: string
  /** Байгууллагын холбоосоор ирсэн саналын холбоо барих мэдээлэл (зөвхөн багш нарт) */
  org_contact?: string
  /** Зөвхөн оюутанд: энэ сэдэв минийх эсэх, өөр оюутан сонгосон эсэх */
  is_mine?: boolean
  is_taken?: boolean
  /** Зөвхөн багш нарт: нэр нь төстэй сэдвүүд (давхцал) */
  similar?: { id: number; title: string; score: number }[]
  proposed_by: number
  proposed_by_name: string
  proposed_by_role: AppRole
  published_at: string | null
  created_at: string
  comment_count: number
  project_id: number | null
  project_status: ProjectStatus | null
  members: MemberRef[]
}

export interface TopicComment {
  id: number
  body: string
  created_at: string
  author_id: number
  author_name: string
  author_role: AppRole
  author_position?: string | null
}

export interface Project {
  id: number
  status: ProjectStatus
  decision_comment: string | null
  submitted_at: string | null
  decided_at: string | null
  advisor_id: number | null
  advisor_name: string | null
  topic_id: number
  title: string
  title_en: string | null
  thesis_type: string
  thesis_type_name: string
  problem: string
  objective: string
  expected_result: string
  direction: string
  organization: string | null
  proposed_by: number
  proposed_by_name: string
  proposed_by_role: AppRole
  members: MemberRef[]
  reviewer_id: number | null
  reviewer_name: string | null
  review_status: 'draft' | 'submitted' | null
  review_due: string | null
  review_by_advisor: boolean | null
  pre_defense_result: 'passed' | 'failed' | null
  pre_defense_note: string | null
  pre_defense_decided_at: string | null
  hardcopy_received_at: string | null
  hardcopy_note: string | null
  advisor_reference: string
  advisor_reference_at: string | null
  plan_status: 'draft' | 'submitted' | 'approved' | 'returned' | null
  total_points: number | null
  max_points: number | null
  missing_count: number | null
}

export interface ProjectMilestoneRow {
  milestone_id: number
  code: MilestoneCode
  name: string
  sort_order: number
  max_score: number
  points: number | null
  evaluator_count: number
  due_date: string | null
  is_open: boolean
  submission_count: number
  last_submitted_at: string | null
  ai_percent: number | null
}

export interface StudentAssignment extends Milestone {
  submission_id: number | null
  version: number | null
  file_name: string | null
  submitted_at: string | null
  is_late: boolean | null
  ai_status: AiStatus | null
  ai_percent: number | null
  points: number | null
  evaluator_count: number | null
}

export interface StaffAssignment extends Milestone {
  project_count: number
  submitted_count: number
  graded_by_me: number
  in_committee: boolean
}

export interface AiItem {
  criterion_id: number
  name: string
  max_score: number
  percent: number
  verdict: Verdict
  evidence: string
  suggestion: string
}

export interface AiCheck {
  status: AiStatus
  engine: 'claude' | 'heuristic'
  model: string | null
  overall_percent: number | null
  summary: string
  items: AiItem[]
  error: string | null
  completed_at: string | null
}

export interface Submission {
  id: number
  version: number
  file_name: string
  mime_type: string
  size_bytes: number
  note: string | null
  created_at: string
  is_late: boolean | null
  uploaded_by_name: string
  /** Скриптийн (хурдан) шалгалт — файл бүрт автоматаар */
  ai: AiCheck | null
  /** Claude-ийн гүнзгий шалгалт — хүссэн үед */
  ai_deep: AiCheck | null
}

export interface Criterion {
  id: number
  name: string
  description: string
  max_score: number
  sort_order: number
  thesis_type?: string
}

export interface SubmissionComment {
  id: number
  submission_id: number
  body: string
  page: number | null
  created_at: string
  author_id: number
  author_name: string
  author_role: AppRole
}

export interface Evaluation {
  id: number
  evaluator_id: number
  evaluator_name: string
  evaluator_position: string | null
  status: 'draft' | 'submitted'
  feedback: string
  submitted_at: string | null
  updated_at: string
  scores: { criterion_id: number; score: number; comment: string }[]
  external_evaluator?: string | null
}

export interface WorkPageData {
  project: { id: number; status: ProjectStatus; title: string; thesis_type_name: string; advisor_name: string | null; members: MemberRef[] }
  milestone: Milestone & { thesis_type: string }
  criteria: Criterion[]
  submissions: Submission[]
  comments: SubmissionComment[]
  evaluations: Evaluation[]
  points: { points: number | null; evaluator_count: number } | null
  permissions: { can_submit: boolean; can_evaluate: boolean; can_comment: boolean }
}

export interface BoardRow {
  project_id: number
  title: string
  thesis_type_name: string
  advisor_name: string | null
  is_my_student: boolean | null
  members: string | null
  submission_id: number | null
  version: number | null
  file_name: string | null
  submitted_at: string | null
  is_late: boolean | null
  ai_status: AiStatus | null
  ai_percent: number | null
  my_evaluation_status: 'draft' | 'submitted' | null
  can_evaluate: boolean
  my_total: number | null
  points: number | null
  evaluator_count: number | null
  comment_count: number
}

export interface Registration {
  id: number
  student_id: number
  phone: string
  thesis_type: string | null
  thesis_type_name: string | null
  organization: string
  interests: string
  skills: string
  team_note: string
  preferred_advisor_id: number | null
  preferred_advisor_name: string | null
  status: 'submitted' | 'confirmed' | 'returned'
  staff_note: string | null
  created_at: string
  updated_at: string
  student_name: string
  student_code: string
  student_email: string
}

export interface AppNotification {
  id: number
  kind: string
  title: string
  body: string
  link: string | null
  read_at: string | null
  created_at: string
}

export interface PlanItem {
  title: string
  due?: string | null
  done: boolean
}

export interface ProjectPlan {
  project_id: number
  items: PlanItem[]
  status: 'draft' | 'submitted' | 'approved' | 'returned'
  advisor_comment: string | null
  submitted_at: string | null
  decided_at: string | null
}

/** A-4: урьдчилсан хамгаалалтын системийн санал */
export interface PreDefenseSuggestion {
  u: number
  w: number
  p: number
  threshold: number
  complete: boolean
  suggestion: 'passed' | 'failed'
}

export interface ScheduleRow {
  suggestion?: PreDefenseSuggestion | null
  project_id: number
  title: string
  advisor_name: string | null
  members: string | null
  pre_defense_result: 'passed' | 'failed' | null
  starts_at: string | null
  ends_at: string | null
  room: string | null
}

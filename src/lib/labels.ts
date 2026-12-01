import type { AppRole, RecordStatus, ThesisType, TopicDecision, TopicStatus } from './types'

export const ROLE_LABEL: Record<AppRole, string> = {
  admin: 'Тэнхимийн администратор',
  teacher: 'Багш / удирдагч',
  student: 'Оюутан',
  reviewer: 'Шүүмжлэгч',
}

export const TOPIC_STATUS_LABEL: Record<TopicStatus, string> = {
  draft: 'Ноорог',
  submitted: 'Хянагдаж буй',
  revision_requested: 'Засвар хүссэн',
  rejected: 'Татгалзсан',
  approved: 'Батлагдсан',
}

export const THESIS_TYPE_LABEL: Record<ThesisType, string> = {
  development: 'Системийн хөгжүүлэлт',
  analysis_design: 'Системийн шинжилгээ ба зохиомж',
  research: 'Судалгааны ажил',
  innovation: 'Инновацийн судалгаа',
}

export const RECORD_STATUS_LABEL: Record<RecordStatus, string> = {
  draft: 'Ноорог',
  submitted: 'Илгээсэн',
}

export const DECISION_LABEL: Record<TopicDecision, string> = {
  approved: 'Баталсан',
  rejected: 'Татгалзсан',
  revision_requested: 'Засвар хүссэн',
}

export const THESIS_FIELDS: { key: 'description' | 'problem_statement' | 'objectives' | 'methodology' | 'expected_results'; label: string; hint: string }[] = [
  { key: 'description', label: 'Тайлбар', hint: 'Сэдвийн товч агуулга, юуг хийх гэж буйгаа 2–4 өгүүлбэрээр бичнэ үү.' },
  { key: 'problem_statement', label: 'Асуудлын тодорхойлолт', hint: 'Байгууллагад тулгамдаж буй асуудал, түүний нотолгоо.' },
  { key: 'objectives', label: 'Зорилго', hint: 'Төслийн зорилго ба гол зорилтууд.' },
  { key: 'methodology', label: 'Арга зүй', hint: 'Судалгаа, хөгжүүлэлтийн арга, ашиглах технологи.' },
  { key: 'expected_results', label: 'Хүлээгдэж буй үр дүн', hint: 'Төслийн төгсгөлд гарах бүтээгдэхүүн, баримт бичиг.' },
]

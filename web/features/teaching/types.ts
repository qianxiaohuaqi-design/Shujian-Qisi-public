export interface Question {
  source_url?: string
  source_question?: string
  synthetic?: boolean
  license?: string
  attribution?: string
  id: string
  prompt: string
  kind: 'single' | 'number' | 'text'
  options?: Record<string, string>
  answer?: string | string[]
  points: number
  tolerance?: string
  explanation?: string
  knowledge?: string
  provenance?: string
}
export interface ClassItem {
  id: string
  name: string
  term: string
  course_name?: string
  course_id?: string
  invite?: string
  archived?: boolean
  can_manage?: boolean
  members?: Member[]
  releases?: Release[]
}
export interface Member {
  user_id: string
  name: string
  active: boolean
}
export interface Resource {
  id: string
  title: string
  body?: string
  group?: string
  draft_type?: string
  questions?: Question[]
  mode?: string
  due_at?: number
  duration_minutes?: number
  feedback_policy?: string
  resource_id?: string
  source_courseware_id?: string
  images?: { name: string; src: string }[]
}
export interface Course {
  id: string
  name: string
  stage: string
  subject: string
  grade?: string
  description?: string
  groups: string[]
  classes: ClassItem[]
  resources: Resource[]
  active_class_count?: number
  archived_class_count?: number
}
export interface Home {
  teacher: boolean
  teacher_pending?: boolean
  admin: boolean
  user_id: string
  courses: Course[]
  classes: ClassItem[]
  tasks: {
    id: string
    title: string
    class_id: string
    class_name: string
    created: number
    mode: ActivityMode
    duration_minutes?: number | null
    test_deadline?: number | null
    due_at?: number | null
    submitted: boolean
    has_draft: boolean
    archived: boolean
  }[]
}
export interface Release extends Resource {
  kind: string
  class_id: string
  class_name?: string
  can_manage?: boolean
  has_html?: boolean
  withdrawn?: boolean
  archived?: boolean
  mode?: string
  questions?: Question[]
  feedback_policy?: string
  material_body?: string
  draft?: { revision: number; answers: Record<string, string> }
  attempts?: { id: string; created: number }[]
  test_session?: { started: number; deadline: number; server_now: number } | null
  question_count?: number
  maximum?: number
}

export type ActivityMode = 'assignment' | 'test' | 'practice'
export interface Attempt {
  id: string
  activity_id: string
  title: string
  student_id: string
  created: number
  feedback_visible: boolean
  auto_submitted?: boolean
  feedback_message?: string
  answers: Record<string, string>
  score?: number
  maximum?: number
  questions?: Question[]
  results?: { question_id: string; is_correct: boolean; score_cents: number }[]
}
export interface Report {
  synthetic?: boolean
  activity_id: string
  title: string
  mode: string
  audience: number
  submitted: number
  total_score: number
  average_score: number | null
  completion_rate: number
  students: {
    user_id: string
    name: string
    score: number | null
    maximum: number
    active: boolean
    attempt_id: string | null
    attempt_count: number
    attempts?: { id: string; score: number; created: number }[]
  }[]
  questions: { id: string; prompt: string; knowledge: string; correct_count: number; correct_rate: number | null }[]
  knowledge: { name: string; rate: number | null }[]
}

import { apiFetch } from './api'

export const ASSESSMENT_API = '/api/v1/assessment'
export type AssessmentFilters = Partial<
  Record<
    | 'class_name'
    | 'student_id'
    | 'assessment_id'
    | 'assessment_type'
    | 'date_from'
    | 'date_to'
    | 'question_id'
    | 'subquestion_id'
    | 'question_type'
    | 'knowledge_point'
    | 'error_code',
    string
  >
>

export interface AssessmentRow {
  id?: number
  import_id?: string
  source_row: number
  assessment_id: string
  assessment_name: string
  question_id: string
  question_label: string
  subquestion_id: string
  student_id: string
  class_name: string
  assessment_type: string
  date: string
  knowledge_points: string[]
  question_type: string
  score: number
  max_score: number
  error_code: string
}
export interface ImportBatch {
  id: string
  filename: string
  row_count: number
  created_at: string
}
export interface ImportPreview {
  valid: boolean
  row_count: number
  errors: { row: number; message: string }[]
  warnings: string[]
  fingerprint: string
  rows: AssessmentRow[]
  duplicate_batch_id: string | null
}
export interface Metrics {
  row_count: number
  student_count: number
  attempt_count: number
  score: number
  max_score: number
  lost_score: number
  score_rate: number | null
  incorrect_attempts: number
  incorrect_rate: number | null
}
export type KnowledgeMetric = Metrics & { knowledge_point: string }
export type StudentMetric = Metrics & {
  class_name: string
  student_id: string
  weak_points: KnowledgeMetric[]
}
export interface AssessmentReport {
  filters: AssessmentFilters
  summary: Metrics & {
    assessment_count: number
    question_count: number
    date_from: string | null
    date_to: string | null
    updated_at: string | null
    excluded_rows: number
  }
  knowledge_points: KnowledgeMetric[]
  question_types: (Metrics & { question_type: string })[]
  classes?: (Metrics & { class_name: string })[]
  errors: (Metrics & { error_code: string })[]
  questions: (Metrics & {
    assessment_id: string
    class_name: string
    question_id: string
    question_label: string
  })[]
  students: StudentMetric[]
  common_weaknesses: (KnowledgeMetric & { weak_student_count: number })[]
  rules: Record<string, string>
  advice: { kind: string; text: string; metric: string; evidence_row_ids: number[] }[]
}
export interface AssessmentOptions {
  classes: string[]
  assessments: Pick<
    AssessmentRow,
    'assessment_id' | 'assessment_name' | 'class_name' | 'assessment_type' | 'date'
  >[]
}
export interface EvidencePage {
  total: number
  offset: number
  limit: number
  items: AssessmentRow[]
}

export function assessmentQuery(filters: AssessmentFilters, offset?: number) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') query.set(key, value)
  }
  if (offset !== undefined) {
    query.set('offset', String(offset))
    query.set('limit', '100')
  }
  return query.toString()
}

export async function assessmentRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${ASSESSMENT_API}${path}`, init)
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(
      typeof body.detail === 'string'
        ? body.detail
        : `请求失败（${response.status}），请检查文件或筛选条件后重试。`
    )
  }
  return response.json()
}

export function percent(value: number | null | undefined) {
  return value == null || !Number.isFinite(value) ? '—' : `${value.toFixed(2)}%`
}

export function metricChart<T extends Metrics>(
  rows: T[],
  label: (row: T) => string,
  metric: 'score_rate' | 'lost_score'
) {
  return {
    labels: rows.map(label),
    datasets: [
      {
        label: metric === 'score_rate' ? '得分率（%）' : '失分（分）',
        data: rows.map(row => (Number.isFinite(row[metric]) ? row[metric] : null)),
        backgroundColor: metric === 'score_rate' ? '#5865e8' : '#d67b40',
        borderRadius: 4,
      },
    ],
  }
}

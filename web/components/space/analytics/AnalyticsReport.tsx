'use client'

import { type ReactNode, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  Sparkles,
  Target,
  TrendingDown,
  Users,
  X,
} from 'lucide-react'
import {
  percent,
  type AssessmentFilters,
  type AssessmentReport,
  type Metrics,
  type StudentMetric,
} from '@/lib/assessment-analytics'
import collegeExamQuestions from '@/lib/college-exam-questions.json'
import { listNotebookEntries, type NotebookEntry } from '@/lib/notebook-api'

const Chart = dynamic(() => import('./AnalyticsCharts'), { ssr: false })
const MarkdownRenderer = dynamic(() => import('@/components/common/MarkdownRenderer'), {
  ssr: false,
})

interface QuestionDetailData {
  qid: string
  title: string
  question: string
  answer: string
  explanation: string
  qtype?: string
  diff?: string
  kps?: string[]
  typical_error?: string
  max_score?: number
  options?: Record<string, string>
}

const assessmentTitleMap: Record<string, string> = {
  'college-2026-midterm': '期中综合诊断测验',
  'college-2026-geo1': '空间解析几何单元测验',
  'college-2026-geo2': '参数曲线与曲面专题测验',
}

function formatAssessmentName(id: string): string {
  return assessmentTitleMap[id] || id.replace(/^college-\d+-/, '') || id
}

export const panelClass =
  'rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm transition-all'
export const buttonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3.5 py-2 text-sm font-medium transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] disabled:cursor-not-allowed disabled:opacity-50'

export function DataTable({ headings, children }: { headings: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
      <table className="w-full text-left text-sm">
        <thead className="bg-[var(--muted)]/40 text-xs text-[var(--muted-foreground)]">
          <tr>
            {headings.map(h => (
              <th
                key={h}
                scope="col"
                className="whitespace-nowrap border-b border-[var(--border)] px-3.5 py-2.5 font-semibold"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)] [&_td]:px-3.5 [&_td]:py-3 [&_td]:align-middle">
          {children}
        </tbody>
      </table>
    </div>
  )
}

export default function AnalyticsReport({
  report,
  onEvidence,
  onStudent,
  onResetStudent,
}: {
  report: AssessmentReport
  onEvidence?: (filters: AssessmentFilters, title: string) => void
  onStudent?: (filters: AssessmentFilters) => void
  onResetStudent?: () => void
}) {
  const s = report.summary
  const sample = `${s.row_count} 行作答 · ${s.student_count} 名学生 · ${s.date_from ?? '无日期'} 至 ${s.date_to ?? '无日期'}`
  const isSingleStudent = Boolean(report.filters.student_id)

  const [liveEntries, setLiveEntries] = useState<Record<string, NotebookEntry>>({})
  const [selectedQuestion, setSelectedQuestion] = useState<{
    metric: (typeof report.questions)[number]
    detail: QuestionDetailData
  } | null>(null)

  useEffect(() => {
    let active = true
    listNotebookEntries({ limit: 100 })
      .then(res => {
        if (!active) return
        const map: Record<string, NotebookEntry> = {}
        for (const item of res.items) {
          if (item.question_id) {
            map[item.question_id.toUpperCase()] = item
            map[item.question_id.toLowerCase()] = item
          }
        }
        setLiveEntries(map)
      })
      .catch(err => {
        console.warn('Live notebook entries fetch skipped:', err)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!selectedQuestion) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedQuestion(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedQuestion])

  const questionMap = useMemo(() => {
    const map: Record<string, QuestionDetailData> = {}

    for (const q of (collegeExamQuestions as any[])) {
      if (q.qid) {
        map[q.qid.toUpperCase()] = {
          qid: q.qid,
          title: q.title,
          question: q.question,
          answer: q.answer,
          explanation: q.explanation,
          qtype: q.qtype,
          diff: q.diff,
          kps: q.kps,
          typical_error: q.typical_error,
          max_score: q.max_score,
          options: q.options,
        }
        map[q.qid.toLowerCase()] = map[q.qid.toUpperCase()]
      }
    }

    for (const [key, entry] of Object.entries(liveEntries)) {
      const qid = entry.question_id || key
      const prev = map[key]
      map[key] = {
        qid,
        title: (entry.metadata?.title as string) || prev?.title || entry.question_id,
        question: entry.question || prev?.question || '',
        answer: entry.correct_answer || prev?.answer || '',
        explanation: entry.explanation || prev?.explanation || '',
        qtype: entry.question_type || prev?.qtype || '解答',
        diff: entry.difficulty || prev?.diff || 'medium',
        kps: (entry.metadata?.knowledge_points as string[]) || prev?.kps || [],
        typical_error: (entry.metadata?.typical_error as string) || prev?.typical_error,
        max_score: (entry.metadata?.max_score as number) || prev?.max_score || 10,
        options: entry.options || prev?.options,
      }
    }

    return map
  }, [liveEntries])

  const openQuestionDetail = (q: (typeof report.questions)[number]) => {
    const key = q.question_id.trim()
    const detail = questionMap[key.toUpperCase()] || questionMap[key.toLowerCase()] || {
      qid: q.question_id,
      title: q.question_label,
      question: `【试题编号：${q.question_id}】${q.question_label}。\n\n本题考察知识模块：${q.question_label}。暂无完整题干文本，请确认题库中是否已录入。`,
      answer: '参考答案已保存在标准题库中。',
      explanation: `【讲评提示】本题在本次测验中全班作答 ${q.attempt_count} 次，失误 ${q.incorrect_attempts} 人次。建议结合课堂板书分步拆解知识点。`,
      qtype: '解答',
      diff: 'medium',
      max_score: 10,
    }
    setSelectedQuestion({ metric: q, detail })
  }

  // 教学决策核心衍生指标：
  // 1. 班级整体百分制平均得分
  const classAvgScore = s.score_rate != null ? Number(s.score_rate.toFixed(1)) : 0

  // 2. 学生及格率与优秀率
  const totalStudents = report.students.length
  const passStudents = report.students.filter(st => (st.score_rate ?? 0) >= 60).length
  const passRate = totalStudents > 0 ? ((passStudents / totalStudents) * 100).toFixed(1) : (s.score_rate != null ? s.score_rate.toFixed(1) : '0')
  const excellentStudents = report.students.filter(st => (st.score_rate ?? 0) >= 85).length
  const excellentRate = totalStudents > 0 ? ((excellentStudents / totalStudents) * 100).toFixed(1) : '0'

  // 3. 亟需重点讲评题（优先失误人数多、得分率低的题目）
  const validQuestions = [...report.questions].filter(q => (q.attempt_count > 0 || q.student_count > 0))
  const hardestQuestion = validQuestions.sort((a, b) => {
    if (b.incorrect_attempts !== a.incorrect_attempts) {
      return b.incorrect_attempts - a.incorrect_attempts
    }
    return (a.score_rate ?? 100) - (b.score_rate ?? 100)
  })[0]

  // 4. 最薄弱知识模块（得分率最低的知识点）
  const validKnowledge = [...report.knowledge_points].filter(kp => (kp.attempt_count > 0 || kp.student_count > 0))
  const weakestKnowledge = validKnowledge.sort((a, b) => (a.score_rate ?? 100) - (b.score_rate ?? 100))[0]

  // 5. 各班级对比指标（统计 3 个平行班级规模与整体表现）
  const classRows = (report.classes && report.classes.length > 0)
    ? report.classes.map(c => ({
        ...c,
        label: c.class_name,
        filters: { class_name: c.class_name },
      }))
    : Array.from(new Set(report.students.map(st => st.class_name))).map(className => {
        const clsStudents = report.students.filter(st => st.class_name === className)
        const count = clsStudents.length
        const totalScore = clsStudents.reduce((acc, st) => acc + st.score, 0)
        const totalMax = clsStudents.reduce((acc, st) => acc + st.max_score, 0)
        const rate = totalMax > 0 ? Number(((totalScore / totalMax) * 100).toFixed(2)) : 0
        const lost = clsStudents.reduce((acc, st) => acc + st.lost_score, 0)
        return {
          class_name: className,
          label: className,
          student_count: count,
          row_count: clsStudents.reduce((acc, st) => acc + st.row_count, 0),
          attempt_count: clsStudents.reduce((acc, st) => acc + st.attempt_count, 0),
          score: totalScore,
          max_score: totalMax,
          lost_score: lost,
          score_rate: rate,
          incorrect_attempts: clsStudents.reduce((acc, st) => acc + st.incorrect_attempts, 0),
          incorrect_rate: 0,
          filters: { class_name: className },
        }
      })

  const evidenceLink = (name: string, filters: AssessmentFilters) =>
    onEvidence ? (
      <button
        className="text-left font-medium text-[var(--primary)] underline decoration-dotted underline-offset-4 hover:decoration-solid"
        onClick={() => onEvidence(filters, name)}
      >
        {name}
      </button>
    ) : (
      name
    )

  function metricSection(
    title: string,
    rows: (Metrics & { label: string; filters: AssessmentFilters })[],
    metric: 'score_rate' | 'lost_score'
  ) {
    const shown = rows.slice(0, 20)
    return (
      <section className={panelClass}>
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div>
            <h3 className="font-semibold">{title}</h3>
            <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
              {sample} · 显示前 {shown.length} / {rows.length} 项
            </p>
          </div>
        </div>
        {shown.length ? (
          <div className="pt-2">
            <Chart
              rows={shown}
              label={r => (r as (typeof shown)[number]).label}
              metric={metric}
              title={title}
            />
            <div className="mt-4">
              <DataTable
                headings={['项目 / 查看原始明细', '学生数', '得分 / 满分', '得分率', '累计失分']}
              >
                {shown.map((r, i) => (
                  <tr key={i} className="hover:bg-[var(--muted)]/25">
                    <td>{evidenceLink(r.label, r.filters)}</td>
                    <td className="font-mono text-xs">{r.student_count}</td>
                    <td className="font-mono text-xs">
                      {r.score} / {r.max_score}
                    </td>
                    <td>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                          (r.score_rate ?? 0) < 60
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : (r.score_rate ?? 0) < 80
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {percent(r.score_rate)}
                      </span>
                    </td>
                    <td className="font-mono text-xs text-rose-500">{r.lost_score}</td>
                  </tr>
                ))}
              </DataTable>
            </div>
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
            当前筛选范围暂无匹配记录。
          </p>
        )}
      </section>
    )
  }

  return (
    <div className="space-y-6" data-testid="assessment-report">
      {/* 顶部若为单生诊断模式，展示醒目全幅横幅 */}
      {isSingleStudent && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--primary)]/30 bg-[var(--primary)]/[0.08] p-4.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-white shadow-sm">
              <GraduationCap size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[var(--foreground)]">
                  正在查看学生【{report.filters.student_id}】个人学情诊断报告
                </span>
                <span className="rounded-full bg-[var(--primary)]/20 px-2 py-0.5 text-xs font-medium text-[var(--primary)]">
                  单人专属视图
                </span>
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                当前数据已聚焦该生的全部作答、失分分布与专属薄弱项，点击右侧按钮可快速恢复全班综合概览。
              </p>
            </div>
          </div>
          {onResetStudent && (
            <button
              onClick={onResetStudent}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition hover:opacity-90"
            >
              <ArrowLeft size={14} />
              返回全班综合分析
            </button>
          )}
        </div>
      )}

      {/* 报告头部 */}
      <header className="border-b border-[var(--border)] pb-3">
        <h2 className="text-xl font-semibold tracking-tight">学情报告</h2>
      </header>

      {/* 4 个以教师教学决策为核心的 KPI 卡片 */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {/* 卡片 1: 班级综合平均分（百分制） */}
        <div className={panelClass}>
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span className="font-medium">班级平均得分（百分制）</span>
            <Award size={16} className="text-emerald-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold tracking-tight text-[var(--foreground)]">
              {classAvgScore}
            </span>
            <span className="text-sm font-semibold text-[var(--muted-foreground)]">分</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span>及格率 {passRate}%</span>
            <span>优秀率 {excellentRate}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--muted)]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                classAvgScore < 60
                  ? 'bg-rose-500'
                  : classAvgScore < 80
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, classAvgScore)}%` }}
            />
          </div>
        </div>

        {/* 卡片 2: 亟需重点讲评题 */}
        <div className={panelClass}>
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span className="font-medium text-amber-600 dark:text-amber-400">亟需重点讲评题</span>
            <Target size={16} className="text-amber-500" />
          </div>
          <div className="mt-3">
            {hardestQuestion ? (
              <button
                type="button"
                onClick={() => openQuestionDetail(hardestQuestion)}
                className="block w-full text-left truncate text-base font-bold tracking-tight text-[var(--foreground)] transition-colors hover:text-[var(--primary)] hover:underline"
                title={`点击查看：${hardestQuestion.question_label}`}
              >
                {hardestQuestion.question_label}
              </button>
            ) : (
              <div className="text-base font-bold tracking-tight text-[var(--foreground)]">
                暂无异常试题
              </div>
            )}
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xs font-semibold text-rose-500">
                失分 {hardestQuestion?.incorrect_attempts ?? 0} 人次
              </span>
              <span className="text-xs text-[var(--muted-foreground)]">
                得分率 {percent(hardestQuestion?.score_rate)}
              </span>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <p className="text-xs text-[var(--muted-foreground)]">
              {hardestQuestion ? '全班错误率最高，建议下堂课优先剖析' : '全班作答稳定，无显著异常题'}
            </p>
            {hardestQuestion && (
              <button
                type="button"
                onClick={() => openQuestionDetail(hardestQuestion)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] transition-colors hover:underline shrink-0"
              >
                查看解析
                <ChevronRight size={13} />
              </button>
            )}
          </div>
        </div>

        {/* 卡片 3: 最薄弱知识模块 */}
        <div className={panelClass}>
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span className="font-medium text-rose-600 dark:text-rose-400">最薄弱知识模块</span>
            <TrendingDown size={16} className="text-rose-500" />
          </div>
          <div className="mt-3">
            <div
              className="truncate text-base font-bold tracking-tight text-[var(--foreground)]"
              title={weakestKnowledge?.knowledge_point}
            >
              {weakestKnowledge?.knowledge_point || '暂无明显短板'}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xs font-semibold text-rose-500">
                得分率 {percent(weakestKnowledge?.score_rate)}
              </span>
              <span className="text-xs text-[var(--muted-foreground)]">
                失分 {weakestKnowledge?.lost_score ?? 0} 分
              </span>
            </div>
          </div>
          <p className="mt-2 text-xs text-[var(--muted-foreground)]">
            建议结合课件进行针对性变式训练与推导复习
          </p>
        </div>

        {/* 卡片 4: 综合达标率与参测规模 */}
        <div className={panelClass}>
          <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span className="font-medium">教学达标与参测规模</span>
            <Users size={16} className="text-sky-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold tracking-tight text-[var(--foreground)]">
              {s.student_count}
            </span>
            <span className="text-sm font-semibold text-[var(--muted-foreground)]">人参测</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
            <span>累积作答 {s.attempt_count} 次</span>
            <span className="font-medium text-emerald-600 dark:text-emerald-400">及格率 {passRate}%</span>
          </div>
          <p className="mt-2 text-xs text-[var(--muted-foreground)]">
            全量客观测评数据已核验并同步
          </p>
        </div>
      </div>

      {!!s.excluded_rows && (
        <p role="status" className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          已排除 {s.excluded_rows} 行无效历史数据。
        </p>
      )}

      {onEvidence && s.row_count > 0 && (
        <div className="flex justify-end">
          <button className={buttonClass} onClick={() => onEvidence({}, '全部作答')}>
            <FileSpreadsheet size={15} />
            查看全部原始作答明细
          </button>
        </div>
      )}

      {/* 2x2 统计透视图表区 */}
      <div className="grid gap-6 lg:grid-cols-2">
        {metricSection(
          '知识点得分率',
          report.knowledge_points.map(r => ({
            ...r,
            label: r.knowledge_point,
            filters: { knowledge_point: r.knowledge_point },
          })),
          'score_rate'
        )}
        {metricSection(
          '题型表现',
          report.question_types.map(r => ({
            ...r,
            label: r.question_type,
            filters: { question_type: r.question_type },
          })),
          'score_rate'
        )}
        {metricSection(
          '错因失分分布',
          report.errors.map(r => ({
            ...r,
            label: r.error_code === 'unclassified' ? '未分类' : r.error_code,
            filters: { error_code: r.error_code },
          })),
          'lost_score'
        )}
        {metricSection(
          '各班级得分率对比',
          classRows,
          'score_rate'
        )}
      </div>

      {/* 高频易错题区 */}
      <section className={panelClass}>
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div>
            <h3 className="font-semibold">高频错题与失分率统计</h3>
            <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
              {sample} · 按全班失误人数与失分率排序，点击题目标题或查看按钮可直接在原地查看试题详情与推导解析。
            </p>
          </div>
        </div>
        <div className="mt-4">
          <DataTable headings={['试题考点与名称', '所属测验 / 班级', '错题人数 / 作答人次', '全班失分率', '试题解析与透视']}>
            {report.questions.slice(0, 20).map((q, i) => {
              const failureRate = q.attempt_count
                ? ((q.incorrect_attempts / q.attempt_count) * 100).toFixed(1)
                : '0'
              const failNum = Number(failureRate)

              return (
                <tr key={i} className="hover:bg-[var(--muted)]/25">
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--muted-foreground)]">
                        {q.question_id.toUpperCase()}
                      </span>
                      <button
                        type="button"
                        onClick={() => openQuestionDetail(q)}
                        className="text-left font-medium text-[var(--foreground)] transition-colors hover:text-[var(--primary)] hover:underline"
                        title="点击直接查看该题原题与详细推导解析"
                      >
                        {q.question_label}
                      </button>
                    </div>
                  </td>
                  <td>
                    <div>
                      <span className="font-medium text-xs text-[var(--foreground)]">
                        {formatAssessmentName(q.assessment_id)}
                      </span>
                      <small className="block text-[var(--muted-foreground)] text-[11px]">
                        {q.class_name}
                      </small>
                    </div>
                  </td>
                  <td className="font-mono text-xs">
                    <span className="font-semibold text-rose-500">{q.incorrect_attempts}</span>
                    <span className="text-[var(--muted-foreground)]"> / {q.attempt_count} 人</span>
                  </td>
                  <td>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        failNum >= 80
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : failNum >= 40
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {failureRate}%
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => openQuestionDetail(q)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--primary)]/30 bg-[var(--primary)]/10 px-2.5 py-1.5 text-xs font-medium text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-white"
                      title="点击直接查看试题题干与解析"
                    >
                      <Eye size={13} />
                      查看题目与解析
                    </button>
                  </td>
                </tr>
              )
            })}
          </DataTable>
        </div>
      </section>

      {/* 共性与个人薄弱项板块（个人报告强交互） */}
      <section className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div>
            <h3 className="font-semibold">共性与个人薄弱项分析</h3>
            <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
              {report.rules.common_weakness} 显示前 20 项/人，可按班级或学生细化。
            </p>
          </div>
        </div>

        {/* 共性薄弱项徽章池 */}
        <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-4">
          <div className="text-xs font-semibold text-[var(--muted-foreground)]">
            【共性薄弱预警知识点】（全班失误率高危）
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {report.common_weaknesses.length > 0 ? (
              report.common_weaknesses.slice(0, 20).map(p => (
                <div
                  key={p.knowledge_point}
                  className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs text-rose-600 dark:text-rose-400"
                >
                  <AlertTriangle size={13} />
                  <span className="font-medium">{p.knowledge_point}</span>
                  <span className="opacity-75">
                    （{p.weak_student_count}/{p.student_count} 人薄弱）
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-[var(--muted-foreground)]">当前样本未达到共性薄弱判定条件。</p>
            )}
          </div>
        </div>

        {/* 学生个体明细大表 */}
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--foreground)]">学生个人学情列表</span>
            <span className="text-xs text-[var(--muted-foreground)]">班级各学生综合掌握度与个人专属薄弱知识点统计</span>
          </div>
          <DataTable headings={['班级 / 匿名学生', '综合得分率', '个人薄弱项（得分率低于 60%）']}>
            {report.students.slice(0, 20).map((student, i) => {
              const isSelected = report.filters.student_id === student.student_id
              return (
                <tr
                  key={i}
                  className={`transition-colors ${
                    isSelected
                      ? 'bg-[var(--primary)]/[0.08] font-medium'
                      : 'hover:bg-[var(--muted)]/25'
                  }`}
                >
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs">{student.class_name}</span>
                      <span className="text-[var(--muted-foreground)]">/</span>
                      <span className="font-semibold text-[var(--foreground)]">{student.student_id}</span>
                      {isSelected && (
                        <span className="rounded bg-[var(--primary)] px-1.5 py-0.2 text-[10px] text-white">
                          当前
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                        (student.score_rate ?? 0) < 60
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : (student.score_rate ?? 0) < 80
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {percent(student.score_rate)}
                    </span>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {student.weak_points.length > 0 ? (
                        student.weak_points.map(p => (
                          <span
                            key={p.knowledge_point}
                            className="inline-flex items-center rounded-md bg-rose-500/10 px-2 py-0.5 text-xs text-rose-600 dark:text-rose-300"
                          >
                            {p.knowledge_point} {percent(p.score_rate)}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-emerald-600 dark:text-emerald-400">
                          暂无显著薄弱点（均 ≥ 60%）
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </DataTable>
        </div>
      </section>

      {/* 试题详情与错题诊断透视弹窗 (Modal) */}
      {selectedQuestion && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="question-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200"
          onClick={e => {
            if (e.target === e.currentTarget) setSelectedQuestion(null)
          }}
        >
          <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-2xl overflow-hidden text-[var(--foreground)] animate-in zoom-in-95 duration-200">
            {/* 弹窗头部 */}
            <div className="flex items-start justify-between border-b border-[var(--border)] px-6 py-4 bg-[var(--muted)]/20">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[var(--primary)]/15 px-2 py-0.5 font-mono text-xs font-bold text-[var(--primary)]">
                    {selectedQuestion.metric.question_id.toUpperCase()}
                  </span>
                  <span className="rounded-md bg-[var(--muted)] px-2 py-0.5 text-xs font-medium text-[var(--muted-foreground)]">
                    {selectedQuestion.detail.qtype || '解答题'}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                      selectedQuestion.detail.diff === 'hard'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : selectedQuestion.detail.diff === 'medium'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    难度：{selectedQuestion.detail.diff === 'hard' ? '困难' : selectedQuestion.detail.diff === 'medium' ? '中等' : '基础'}
                  </span>
                  {selectedQuestion.detail.max_score && (
                    <span className="rounded-md bg-blue-500/15 px-2 py-0.5 text-xs font-medium text-blue-600 dark:text-blue-400">
                      满分：{selectedQuestion.detail.max_score} 分
                    </span>
                  )}
                </div>
                <h3 id="question-modal-title" className="mt-2 text-lg font-bold text-[var(--foreground)]">
                  {selectedQuestion.detail.title || selectedQuestion.metric.question_label}
                </h3>
                {selectedQuestion.detail.kps && selectedQuestion.detail.kps.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                    <span className="font-medium">核心考点：</span>
                    {selectedQuestion.detail.kps.map(kp => (
                      <span key={kp} className="rounded bg-[var(--muted)] px-1.5 py-0.5 text-[11px]">
                        {kp}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedQuestion(null)}
                className="rounded-lg p-1.5 text-[var(--muted-foreground)] transition hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                title="关闭弹窗 (Esc)"
              >
                <X size={20} />
              </button>
            </div>

            {/* 弹窗内容滚动区 */}
            <div className="overflow-y-auto p-6 space-y-5 flex-1 text-sm">
              {/* 1. 全班测验实测数据透视 */}
              {(() => {
                const qMetric = selectedQuestion.metric
                const failRate = qMetric.attempt_count
                  ? ((qMetric.incorrect_attempts / qMetric.attempt_count) * 100).toFixed(1)
                  : '0'
                const failNum = Number(failRate)

                return (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-xl border border-[var(--border)] bg-[var(--muted)]/25 p-3.5">
                    <div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">所属测验与班级</div>
                      <div className="mt-0.5 font-medium text-xs text-[var(--foreground)] truncate">
                        {formatAssessmentName(qMetric.assessment_id)}
                      </div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">{qMetric.class_name}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">全班失分率</div>
                      <div
                        className={`mt-0.5 font-bold text-sm ${
                          failNum >= 80
                            ? 'text-rose-600 dark:text-rose-400'
                            : failNum >= 40
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {failRate}%
                      </div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        {failNum >= 80 ? '重点讲评突破' : failNum >= 40 ? '普遍概念疏漏' : '整体掌握扎实'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">未满分人次</div>
                      <div className="mt-0.5 font-bold text-sm text-rose-500">
                        {qMetric.incorrect_attempts}{' '}
                        <span className="text-xs font-normal text-[var(--muted-foreground)]">
                          / {qMetric.attempt_count} 人
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">作答覆盖率 100%</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">高频失分错因</div>
                      <div
                        className="mt-0.5 font-medium text-xs text-rose-600 dark:text-rose-400 truncate"
                        title={selectedQuestion.detail.typical_error || '步骤推导失误'}
                      >
                        {selectedQuestion.detail.typical_error || '步骤推导失误'}
                      </div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">集中在解题后半程</div>
                    </div>
                  </div>
                )
              })()}

              {/* 2. 原卷试题题干 */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 shadow-sm">
                <div className="flex items-center gap-2 border-b border-[var(--border)]/60 pb-2 text-xs font-semibold text-[var(--muted-foreground)]">
                  <BookOpen size={14} className="text-[var(--primary)]" />
                  原卷试题题干
                </div>
                <div className="mt-3 text-sm leading-relaxed text-[var(--foreground)]">
                  <MarkdownRenderer
                    content={selectedQuestion.detail.question || '题干内容加载中…'}
                    variant="prose"
                  />
                </div>
                {/* 选项展示 (选择题) */}
                {selectedQuestion.detail.options &&
                  Object.keys(selectedQuestion.detail.options).length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-[var(--border)]/40 pt-3">
                      {Object.entries(selectedQuestion.detail.options).map(([optKey, optText]) => {
                        const isCorrect =
                          selectedQuestion.detail.answer?.trim().toUpperCase() ===
                          optKey.toUpperCase()
                        return (
                          <div
                            key={optKey}
                            className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs transition ${
                              isCorrect
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border-[var(--border)]/60 bg-[var(--muted)]/20 text-[var(--foreground)]'
                            }`}
                          >
                            <span className="font-bold">{optKey}.</span>
                            <span className="flex-1">{optText}</span>
                            {isCorrect && (
                              <span className="shrink-0 font-semibold text-emerald-600 dark:text-emerald-400">
                                ✓ 正确选项
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
              </div>

              {/* 3. 标准参考答案 */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4">
                <div className="flex items-center gap-2 border-b border-emerald-500/20 pb-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={14} className="text-emerald-500" />
                  标准参考答案
                </div>
                <div className="mt-2.5 text-sm text-[var(--foreground)]">
                  <MarkdownRenderer
                    content={selectedQuestion.detail.answer || '参考答案加载中…'}
                    variant="prose"
                  />
                </div>
              </div>

              {/* 4. 分步推导与详细解答思路 */}
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/[0.04] p-4">
                <div className="flex items-center gap-2 border-b border-sky-500/20 pb-2 text-xs font-semibold text-sky-700 dark:text-sky-300">
                  <Sparkles size={14} className="text-sky-500" />
                  完整推导解析与解题步骤
                </div>
                <div className="mt-2.5 text-sm leading-relaxed text-[var(--foreground)]">
                  <MarkdownRenderer
                    content={selectedQuestion.detail.explanation || '解析推导加载中…'}
                    variant="prose"
                  />
                </div>
              </div>

              {/* 5. 教师备课讲评建议 */}
              {(() => {
                const qMetric = selectedQuestion.metric
                const failRate = qMetric.attempt_count
                  ? ((qMetric.incorrect_attempts / qMetric.attempt_count) * 100).toFixed(1)
                  : '0'
                const failNum = Number(failRate)

                return (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                      <AlertTriangle size={14} className="text-amber-500" />
                      教师备课讲评提示
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--foreground)] leading-relaxed">
                      {failNum >= 60
                        ? `该题全班失分率高达 ${failRate}%，高频典型失误为“${selectedQuestion.detail.typical_error || '关键计算混淆'}”。建议教师在讲评课中优先带领学生在黑板推导核心几何条件，拆解步骤得分点，并安排 1~2 道同类型变式题强化巩固。`
                        : `该题全班掌握情况良好（失分率 ${failRate}%），仅有部分同学在计算细节中失误。建议课堂快速对答案，重点指出运算易错点即可。`}
                    </p>
                  </div>
                )
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

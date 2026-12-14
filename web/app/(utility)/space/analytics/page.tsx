'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { OnlineAnalytics } from '@/features/teaching/online-analytics'
import { PersonalAnalytics } from '@/features/teaching/personal-analytics'
import { useTeachingNavigation } from '@/features/teaching/navigation-context'
import { useTeachingAccess } from '@/features/teaching/use-teaching-access'
import { COMPETITION_MODE } from '@/lib/competition-mode'
import { createPortal } from 'react-dom'
import {
  FileUp,
  Filter,
  Printer,
  RefreshCw,
  UploadCloud,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle,
  Trash2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import AnalyticsReport, {
  buttonClass,
  DataTable,
  panelClass,
} from '@/components/space/analytics/AnalyticsReport'
import {
  ASSESSMENT_API,
  assessmentQuery,
  assessmentRequest,
  type AssessmentFilters,
  type AssessmentOptions,
  type AssessmentReport,
  type AssessmentRow,
  type EvidencePage,
  type ImportBatch,
  type ImportPreview,
} from '@/lib/assessment-analytics'

const inputClass =
  'mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm shadow-sm transition-colors focus:border-[var(--primary)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]'
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : '请求失败，请稍后重试。'

function Rows({ rows }: { rows: AssessmentRow[] }) {
  return (
    <DataTable
      headings={[
        '证据 / 源文件行',
        '测评 / 日期',
        '班级 / 匿名学生',
        '题号 / 小问',
        '得分 / 满分',
        '知识点 / 错因',
      ]}
    >
      {rows.map((row, i) => (
        <tr key={row.id ?? i}>
          <td className="text-xs">
            {row.id ?? '预览'} / 第 {row.source_row} 行
            {row.import_id && <small className="block opacity-60 font-mono">{row.import_id}</small>}
          </td>
          <td>
            <div className="font-medium">{row.assessment_name}</div>
            <small className="block text-[var(--muted-foreground)]">
              {row.assessment_id} / {row.date}
            </small>
          </td>
          <td>
            <span className="font-mono">{row.class_name}</span> / <span className="font-semibold">{row.student_id}</span>
          </td>
          <td>
            <span className="font-medium">{row.question_id}</span> / {row.subquestion_id || '整题'}
            <small className="block text-[var(--muted-foreground)]">{row.question_label}</small>
          </td>
          <td className="font-mono font-medium">
            {row.score} / {row.max_score}
          </td>
          <td>
            <div className="font-medium">{row.knowledge_points.join('、')}</div>
            <small className="block text-[var(--muted-foreground)] font-mono">{row.error_code || '未标注'}</small>
          </td>
        </tr>
      ))}
    </DataTable>
  )
}

function PrintReport({ report, onClose }: { report: AssessmentReport; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      onClose={onClose}
      data-assessment-print
      className="m-auto max-h-[95vh] w-[min(1100px,95vw)] max-w-none overflow-y-auto rounded-2xl bg-[var(--background)] p-6 text-[var(--foreground)] backdrop:bg-black/50"
    >
      <div className="mb-5 flex justify-end gap-2 print:hidden">
        <button autoFocus className={buttonClass} onClick={() => window.print()}>
          <Printer size={15} />
          打印 / 保存为 PDF
        </button>
        <button className={buttonClass} onClick={() => dialog.current?.close()}>
          关闭预览
        </button>
      </div>
      <AnalyticsReport report={report} />
      <style>{`@media print {
      body > :not([data-assessment-print]) { display: none !important; }
      html, body { height: auto !important; overflow: visible !important; }
      [data-assessment-print] { position: static !important; display: block !important; width: 100% !important; max-width: none !important; max-height: none !important; height: auto !important; overflow: visible !important; margin: 0 !important; padding: 0 !important; border: 0 !important; color: #111 !important; background: white !important; --card: white; --foreground: #111; --muted-foreground: #444; --border: #ccc; }
      [data-assessment-print]::backdrop { display: none; }
      [data-assessment-print] .overflow-x-auto { overflow: visible !important; }
      [data-assessment-print] table { table-layout: fixed; overflow-wrap: anywhere; }
      [data-assessment-print] th { white-space: normal; }
      [data-assessment-print] tr { break-inside: avoid; }
      [data-assessment-print] h3 { break-after: avoid; }
    }`}</style>
    </dialog>,
    document.body
  )
}

export default function AssessmentPage() {
  return <Suspense><AssessmentSources /></Suspense>
}

function AssessmentSources() {
  const search = useSearchParams()
  const { teacher: competitionTeacher } = useTeachingNavigation()
  const generalTeacher = useTeachingAccess(!COMPETITION_MODE)
  const teacher = COMPETITION_MODE ? competitionTeacher : generalTeacher
  if (teacher === null) return <p role="status" className="p-6">正在确认学情访问权限…</p>
  if (search.get('source') === 'personal' || (COMPETITION_MODE && !teacher)) {
    return <PersonalAnalytics teacher={teacher} />
  }
  if (search.get('source') === 'online') {
    const course = search.get('course') || ''
    const cls = search.get('class') || ''
    return <OnlineAnalytics key={course + '/' + cls} courseId={course} classId={cls} />
  }
  return <>
    {teacher && <nav className="mb-4 flex items-center gap-2" aria-label="成绩来源">
      <Link className={buttonClass} href="/space/analytics?source=online">在线作答</Link>
      <span className={buttonClass} aria-current="page">外部导入</span>
    </nav>}
    <AssessmentDashboard />
  </>
}

function AssessmentDashboard() {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [batches, setBatches] = useState<ImportBatch[]>([])
  const [options, setOptions] = useState<AssessmentOptions>({ classes: [], assessments: [] })
  const [draft, setDraft] = useState<AssessmentFilters>({})
  const [filters, setFilters] = useState<AssessmentFilters>({})
  const [refresh, setRefresh] = useState(0)
  const [report, setReport] = useState<AssessmentReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [print, setPrint] = useState(false)
  const [showUploadPanel, setShowUploadPanel] = useState(false)
  const [evidenceQuery, setEvidenceQuery] = useState<{
    filters: AssessmentFilters
    title: string
    offset: number
  } | null>(null)
  const [evidence, setEvidence] = useState<EvidencePage | null>(null)
  const [evidenceError, setEvidenceError] = useState('')
  const evidenceRef = useRef<HTMLElement>(null)
  const reportContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setReport(null)
    setEvidenceQuery(null)
    Promise.all([
      assessmentRequest<AssessmentReport>(`/report?${assessmentQuery(filters)}`, {
        signal: controller.signal,
      }),
      assessmentRequest<AssessmentOptions>('/options', { signal: controller.signal }),
      assessmentRequest<{ items: ImportBatch[] }>('/imports', { signal: controller.signal }),
    ])
      .then(([nextReport, nextOptions, nextBatches]) => {
        if (controller.signal.aborted) return
        setReport(nextReport)
        setOptions(nextOptions)
        setBatches(nextBatches.items)
      })
      .catch(e => {
        if (!controller.signal.aborted) setError(errorText(e))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [filters, refresh])

  useEffect(() => {
    setEvidence(null)
    setEvidenceError('')
    if (!evidenceQuery) return
    const controller = new AbortController()
    evidenceRef.current?.focus()
    assessmentRequest<EvidencePage>(
      `/evidence?${assessmentQuery(evidenceQuery.filters, evidenceQuery.offset)}`,
      { signal: controller.signal }
    )
      .then(value => {
        if (!controller.signal.aborted) {
          setEvidence(value)
          setTimeout(() => {
            evidenceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }, 50)
        }
      })
      .catch(e => {
        if (!controller.signal.aborted) setEvidenceError(errorText(e))
      })
    return () => controller.abort()
  }, [evidenceQuery])

  async function upload(commit: boolean) {
    if (!file || (commit && !preview?.valid)) return
    setBusy(true)
    setError('')
    setMessage('')
    const data = new FormData()
    data.append('file', file)
    if (commit && preview) data.append('fingerprint', preview.fingerprint)
    else setPreview(null)
    try {
      if (commit) {
        const result = await assessmentRequest<{ batch: ImportBatch; duplicate: boolean }>(
          '/imports',
          { method: 'POST', body: data }
        )
        setMessage(
          result.duplicate
            ? '该批数据已存在，没有重复导入。'
            : `已导入 ${result.batch.row_count} 行作答。请在下方查看报告。`
        )
        setPreview(null)
        setRefresh(v => v + 1)
      } else
        setPreview(
          await assessmentRequest<ImportPreview>('/preview', { method: 'POST', body: data })
        )
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  async function removeBatch(batch: ImportBatch) {
    if (
      !window.confirm(
        `删除“${batch.filename}”的 ${batch.row_count} 行作答？这会重新计算学情，不影响题库或对话。删除后可重新导入原文件恢复。`
      )
    )
      return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await assessmentRequest(`/imports/${encodeURIComponent(batch.id)}`, { method: 'DELETE' })
      setMessage('已删除该批作答；如需恢复，请重新导入原文件。')
      setPreview(null)
      setRefresh(v => v + 1)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  function apply(next: AssessmentFilters) {
    setError('')
    setFilters({ ...next })
    setDraft({ ...next })
  }

  function handleSelectStudent(extra: AssessmentFilters) {
    apply({ ...report?.filters, ...extra })
    // 平滑滚动至报告区域，给用户清晰的反馈
    setTimeout(() => {
      reportContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }

  function handleResetStudent() {
    const nextFilters = { ...filters }
    delete nextFilters.student_id
    apply(nextFilters)
  }

  return (
    <main className="space-y-6 text-[var(--foreground)]">
      {/* 顶部标题与快捷操作栏 */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">学情分析</h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            空间解析几何教学质量诊断与学生薄弱项分析 · 本地快速统计，不消耗大模型额度。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={buttonClass}
            onClick={() => setShowUploadPanel(v => !v)}
          >
            <UploadCloud size={15} />
            导入作答数据
            {batches.length > 0 && (
              <span className="ml-1 rounded-full bg-[var(--primary)]/15 px-1.5 py-0.2 font-mono text-[11px] text-[var(--primary)]">
                {batches.length}批
              </span>
            )}
            {showUploadPanel ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={!report || loading || busy}
            onClick={() => setPrint(true)}
          >
            <Printer size={15} />
            报告打印预览
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={busy || loading}
            onClick={() => setRefresh(v => v + 1)}
            title="刷新数据"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </header>

      {error && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle size={16} />
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[var(--primary)]/20 bg-[var(--accent)] p-4 text-sm font-medium text-[var(--foreground)]"
        >
          <CheckCircle size={16} className="text-emerald-500" />
          {message}
        </p>
      )}

      {/* 导入作答数据卡片（支持折叠/展开，保持页面整洁） */}
      <section className={`${panelClass} ${showUploadPanel ? 'block' : 'hidden'}`}>
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <FileUp size={18} className="text-[var(--primary)]" />
            <h2 className="font-semibold">导入作答数据</h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--primary)]">
            <a
              href={`${ASSESSMENT_API}/template?format=csv`}
              download
              className="inline-flex items-center gap-1 hover:underline"
            >
              <FileSpreadsheet size={13} />
              空白 CSV 模板
            </a>
            <span className="text-[var(--border)]">|</span>
            <a
              href={`${ASSESSMENT_API}/template?format=xlsx`}
              download
              className="inline-flex items-center gap-1 hover:underline"
            >
              <FileSpreadsheet size={13} />
              空白 XLSX 模板
            </a>
          </div>
        </div>

        <p className="my-3 text-xs text-[var(--muted-foreground)] leading-relaxed">
          请使用匿名学生编号。支持 UTF-8 编码的 CSV 或单工作表 XLSX 格式，文件上限 5 MB、5000 行。
          上传后系统将先进行数据格式与知识点预检，确认无误后写入。
        </p>

        <div className="mt-3 grid gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium">
              选择测评文件
              <input
                type="file"
                accept=".csv,.xlsx"
                disabled={busy}
                className={inputClass}
                onChange={event => {
                  setFile(event.target.files?.[0] ?? null)
                  setPreview(null)
                  setError('')
                  setMessage('')
                }}
              />
            </label>
          </div>
          <div className="flex items-end">
            <button
              className={`${buttonClass} w-full py-2.5 bg-[var(--primary)] text-white hover:opacity-90`}
              disabled={!file || busy}
              onClick={() => upload(false)}
            >
              {busy ? '正在处理…' : '预检文件'}
            </button>
          </div>
        </div>

        {preview && (
          <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 space-y-3" data-testid="import-preview">
            <div className="flex items-center justify-between">
              <p role="status" className="text-sm font-semibold">
                {preview.valid ? (
                  <span className="text-emerald-600 dark:text-emerald-400">✓ 预检通过</span>
                ) : (
                  <span className="text-rose-600">✕ 预检未通过，请修改文件后重新选择</span>
                )}{' '}
                · 已解析 {preview.row_count} 行作答
              </p>
              <button
                className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!preview.valid || busy}
                onClick={() => upload(true)}
              >
                确认导入
              </button>
            </div>

            {preview.duplicate_batch_id && (
              <p className="text-xs text-amber-600">这批数据已存在于数据库中，确认导入不会重复计分。</p>
            )}
            {preview.errors.map((e, i) => (
              <p key={i} className="text-xs text-red-600">
                第 {e.row} 行：{e.message}
              </p>
            ))}
            {preview.warnings.map((w, i) => (
              <p key={i} className="text-xs text-amber-600">
                {w}
              </p>
            ))}
            <div className="pt-2">
              <Rows rows={preview.rows} />
            </div>
          </div>
        )}

        {/* 已导入批次管理 */}
        <details className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--muted)]/15 p-3.5">
          <summary className="cursor-pointer text-xs font-semibold text-[var(--foreground)]">
            已导入批次（{batches.length}）
          </summary>
          <ul className="mt-3 space-y-2">
            {batches.map(batch => (
              <li
                key={batch.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 text-xs"
              >
                <span className="break-all font-mono">
                  {batch.filename} · <span className="font-semibold">{batch.row_count}</span> 行 ·{' '}
                  {new Date(batch.created_at).toLocaleString('zh-CN')}
                </span>
                <button
                  className="inline-flex items-center gap-1 rounded-md border border-rose-300/40 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-500 hover:text-white dark:border-rose-800"
                  disabled={busy || loading}
                  onClick={() => removeBatch(batch)}
                >
                  <Trash2 size={12} />
                  删除批次
                </button>
              </li>
            ))}
          </ul>
        </details>
      </section>

      {/* 报告范围筛选卡片 */}
      <form
        className={panelClass}
        onSubmit={e => {
          e.preventDefault()
          apply(draft)
        }}
      >
        <div className="flex items-center gap-2 border-b border-[var(--border)] pb-3">
          <Filter size={16} className="text-[var(--primary)]" />
          <h2 className="font-semibold">报告范围筛选</h2>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            班级
            <select
              className={inputClass}
              value={draft.class_name ?? ''}
              onChange={e => setDraft({ ...draft, class_name: e.target.value, assessment_id: '' })}
            >
              <option value="">全部班级</option>
              {options.classes.map(c => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            测评
            <select
              className={inputClass}
              value={draft.assessment_id ?? ''}
              onChange={e => setDraft({ ...draft, assessment_id: e.target.value })}
            >
              <option value="">全部测评</option>
              {Array.from(
                new Map(
                  options.assessments
                    .filter(a => !draft.class_name || a.class_name === draft.class_name)
                    .map(a => [a.assessment_id, a])
                ).values()
              ).map(a => (
                <option key={a.assessment_id} value={a.assessment_id}>
                  {a.assessment_name}（{a.assessment_id}）
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            测评类型
            <select
              className={inputClass}
              value={draft.assessment_type ?? ''}
              onChange={e => setDraft({ ...draft, assessment_type: e.target.value })}
            >
              <option value="">全部类型</option>
              {['作业', '周测', '月考', '模拟考'].map(t => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            开始日期
            <input
              type="date"
              className={inputClass}
              value={draft.date_from ?? ''}
              onChange={e => setDraft({ ...draft, date_from: e.target.value })}
            />
          </label>
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            结束日期
            <input
              type="date"
              min={draft.date_from}
              className={inputClass}
              value={draft.date_to ?? ''}
              onChange={e => setDraft({ ...draft, date_to: e.target.value })}
            />
          </label>
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            匿名学生编号
            <input
              className={inputClass}
              placeholder="留空查看全班"
              maxLength={200}
              value={draft.student_id ?? ''}
              onChange={e => setDraft({ ...draft, student_id: e.target.value })}
            />
          </label>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
          <div className="flex flex-wrap gap-2">
            <button className={`${buttonClass} bg-[var(--primary)] text-white hover:opacity-90`} disabled={busy || loading}>
              应用筛选
            </button>
            <button type="button" className={buttonClass} disabled={busy} onClick={() => apply({})}>
              重置筛选 / 刷新
            </button>
          </div>
          <button
            type="button"
            className={buttonClass}
            disabled={!report || loading || busy}
            onClick={() => setPrint(true)}
          >
            <Printer size={14} />
            报告打印预览
          </button>
        </div>
      </form>

      {/* 报告主渲染区 */}
      <div ref={reportContainerRef}>
        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border)] p-12 text-center text-sm text-[var(--muted-foreground)]">
            <RefreshCw size={24} className="animate-spin text-[var(--primary)]" />
            <p className="mt-3 font-medium" role="status">
              正在读取并计算学情数据…
            </p>
          </div>
        ) : (
          report && (
            <AnalyticsReport
              report={report}
              onEvidence={(extra, title) =>
                setEvidenceQuery({ filters: { ...report.filters, ...extra }, title, offset: 0 })
              }
              onStudent={handleSelectStudent}
              onResetStudent={handleResetStudent}
            />
          )
        )}
      </div>

      {/* 原始作答明细查看抽屉/面板 */}
      {evidenceQuery && (
        <section ref={evidenceRef} tabIndex={-1} className={panelClass} aria-label="原始作答明细">
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
            <h2 className="font-semibold">原始作答明细 · {evidenceQuery.title}</h2>
            <button className={buttonClass} onClick={() => setEvidenceQuery(null)}>
              关闭明细
            </button>
          </div>
          <p className="mb-3 text-xs text-[var(--muted-foreground)]">
            这里显示原始行分数；知识点图表采用等分分摊，两者统计口径不同。证据编号与导入批次、源文件行号可对应核查。
          </p>
          {evidenceError ? (
            <p role="alert" className="text-sm text-red-600">
              {evidenceError}
              <button
                className={`${buttonClass} ml-2`}
                onClick={() => setEvidenceQuery({ ...evidenceQuery })}
              >
                重试明细
              </button>
            </p>
          ) : evidence ? (
            <>
              <p className="mb-2 text-xs font-mono text-[var(--muted-foreground)]">
                共 {evidence.total} 行 · 当前 {evidence.offset + (evidence.items.length ? 1 : 0)}–
                {evidence.offset + evidence.items.length}
              </p>
              <Rows rows={evidence.items} />
              <div className="mt-4 flex gap-2">
                <button
                  className={buttonClass}
                  disabled={!evidence.offset}
                  onClick={() =>
                    setEvidenceQuery({
                      ...evidenceQuery,
                      offset: Math.max(0, evidence.offset - 100),
                    })
                  }
                >
                  上一页
                </button>
                <button
                  className={buttonClass}
                  disabled={evidence.offset + evidence.items.length >= evidence.total}
                  onClick={() =>
                    setEvidenceQuery({ ...evidenceQuery, offset: evidence.offset + 100 })
                  }
                >
                  下一页
                </button>
              </div>
            </>
          ) : (
            <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">正在载入明细…</p>
          )}
        </section>
      )}

      {print && report && <PrintReport report={report} onClose={() => setPrint(false)} />}
    </main>
  )
}

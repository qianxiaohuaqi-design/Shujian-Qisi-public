'use client'

import { useRouter } from 'next/navigation'
import { request } from './api'
import { Message, Text, useAction } from './common'
import { publicationPath } from './publications'
import type { Report } from './types'

export function ReviewEvidence({ report }: { report: Report }) {
  const router = useRouter()
  const action = useAction()
  const points = [...report.knowledge].sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101))
  return <div className="teach-panel">
    <h2>知识点得分率</h2>
    <Message error={action.error} />
    {points.map(point => {
      const wrong = report.questions.flatMap((question, index) =>
        question.knowledge === point.name && question.correct_count < report.submitted
          ? [{ question, index }]
          : [],
      )
      if (!wrong.length) return <div className="teach-row" key={point.name}>
        <span>{point.name}</span>
        <strong>{point.rate === null ? '—' : `${point.rate}%`}</strong>
      </div>
      return <details key={point.name} className="teach-review-point">
        <summary>
          <span>{point.name}</span>
          <span className="teach-muted">{wrong.length} 道错题 · <strong>{point.rate}%</strong></span>
        </summary>
        <ol className="student-list">
          {wrong.map(({ question, index }) => <li className="teach-review-question" key={question.id}>
            <h3>第 {index + 1} 题</h3>
            <Text>{question.prompt}</Text>
            <p className="teach-muted">
              答对 {question.correct_count}/{report.submitted} 人 ·
              未答对 {report.submitted - question.correct_count} 人
            </p>
          </li>)}
        </ol>
        <button type="button" className="primary mt-3" disabled={action.busy} onClick={() =>
          void action.run(async () => {
            const draft = await request<{
              id: string
              review_source: { course_id: string; class_id: string }
            }>(`/activities/${report.activity_id}/review-drafts`, 'POST', { knowledge: point.name })
            const query = new URLSearchParams({ course: draft.review_source.course_id, class: draft.review_source.class_id })
            router.push(`${publicationPath}/${draft.id}?${query}`)
          })
        }>用于讲评</button>
      </details>
    })}
    <p className="teach-muted mt-3">按本活动已提交作答计算。展开知识点可查看对应错题。</p>
  </div>
}

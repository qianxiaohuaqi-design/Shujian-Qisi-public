'use client'

import { useState } from 'react'
import Link from 'next/link'
import { activityLabel, Message, Shell, useData } from './common'
import type { ActivityMode } from './types'

interface Knowledge {
  name: string
  correct: number
  total: number
}

interface PersonalAttempt {
  id: string
  activity_id: string
  title: string
  course_id: string
  course_name: string
  class_name: string
  mode: ActivityMode
  created: number
  feedback_visible: boolean
  score?: number
  maximum?: number
  knowledge?: Knowledge[]
}

const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Shanghai' })
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })
const PAGE_SIZE = 8

export function PersonalAnalytics({ teacher }: { teacher: boolean }) {
  const { data, error, refresh } = useData<{ attempts: PersonalAttempt[] }>('/personal-analytics')
  const [course, setCourse] = useState('')
  const [mode, setMode] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const all = data?.attempts || []
  const courses = new Map(all.map(attempt => [attempt.course_id, attempt.course_name]))
  const attempts = all.filter(attempt => (!course || attempt.course_id === course)
    && (!mode || (mode === 'test' ? attempt.mode !== 'assignment' : attempt.mode === mode)))
  const latest = new Map<string, PersonalAttempt>()
  for (const attempt of attempts) {
    if (!latest.has(attempt.activity_id)) latest.set(attempt.activity_id, attempt)
  }
  const visible = Array.from(latest.values()).filter(attempt => attempt.feedback_visible)
  const scoreRates = visible.flatMap(attempt =>
    attempt.score !== undefined && attempt.maximum ? [attempt.score / attempt.maximum] : [])
  const knowledge = new Map<string, Knowledge>()
  for (const attempt of visible) {
    for (const result of attempt.knowledge || []) {
      const previous = knowledge.get(result.name)
      knowledge.set(result.name, {
        name: result.name,
        correct: (previous?.correct || 0) + result.correct,
        total: (previous?.total || 0) + result.total,
      })
    }
  }
  const review = Array.from(knowledge.values()).filter(item => item.correct < item.total)
    .sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total)
  const average = scoreRates.length
    ? percent.format(scoreRates.reduce((sum, rate) => sum + rate, 0) / scoreRates.length)
    : '—'

  return <Shell title="个人学情分析"
    back={teacher ? '/teaching/learning' : '/teaching'} backLabel="在读课程"
    actions={teacher && <Link className="teach-button" href="/space/analytics?source=online">返回教师学情</Link>}>
    <Message error={error} />
    {error && <button type="button" onClick={() => void refresh()}>重新读取</button>}
    {!error && !data && <p role="status" className="teach-muted">正在读取你的提交记录…</p>}
    {data && !all.length && <section className="teach-panel">
      <h2>还没有提交记录</h2>
      <p className="teach-muted">完成测试或作业后，你可以在这里查看回执。成绩会在反馈公布后显示。</p>
    </section>}
    {!!all.length && <>
      <div className="student-analysis-filters">
        <label>课程
          <select aria-label="课程" value={course} onChange={event => { setCourse(event.target.value); setLimit(PAGE_SIZE) }}>
            <option value="">全部课程</option>
            {Array.from(courses, ([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>活动类型
          <select aria-label="活动类型" value={mode} onChange={event => { setMode(event.target.value); setLimit(PAGE_SIZE) }}>
            <option value="">测试和作业</option>
            <option value="test">测试</option>
            <option value="assignment">作业</option>
          </select>
        </label>
      </div>
      <dl className="student-metrics">
        <div><dt>已提交活动</dt><dd>{latest.size}</dd></div>
        <div><dt>等待反馈</dt><dd>{latest.size - visible.length}</dd></div>
        <div><dt>平均得分率</dt><dd>{average}</dd></div>
      </dl>
      <p className="teach-muted">得分率和知识点按每项活动最近一次已公布成绩计算。</p>
      <div className="student-columns student-analysis">
        <section className="teach-panel">
          <h2>作答记录</h2>
          {!attempts.length && <p className="teach-muted">当前筛选条件下没有提交记录。</p>}
          <ul className="student-list">
            {attempts.slice(0, limit).map(attempt => <li className="teach-row" key={attempt.id}>
              <div className="student-row-content">
                <Link className="font-semibold hover:underline" href={`/teaching/attempts/${attempt.id}`}>{attempt.title}</Link>
                <p className="teach-muted">{attempt.class_name} · {activityLabel(attempt.mode)} · {date.format(attempt.created * 1000)}</p>
              </div>
              <span className="teach-tag">
                {attempt.feedback_visible ? `${attempt.score} / ${attempt.maximum} 分` : '等待反馈'}
              </span>
            </li>)}
          </ul>
          {attempts.length > limit && <button type="button" onClick={() => setLimit(limit + PAGE_SIZE)}>查看更多</button>}
        </section>
        <section className="teach-panel">
          <h2>待复习知识点</h2>
          {!review.length && <p className="teach-muted">
            {knowledge.size ? '已公布的最近作答中，标有知识点的题目均答对。' : '收到带知识点的作答反馈后，这里会显示待复习内容。'}
          </p>}
          <ul className="student-list">
            {review.map(item => <li className="teach-row" key={item.name}>
              <span className="student-row-content font-semibold">{item.name}</span>
              <span className="teach-muted">答对 {item.correct}/{item.total} 题</span>
            </li>)}
          </ul>
        </section>
      </div>
    </>}
  </Shell>
}

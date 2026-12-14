'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Message, Shell, useData } from './common'
import type { Course, Home, Report } from './types'

export function OnlineAnalytics({ courseId, classId }: { courseId: string; classId: string }) {
  const home = useData<Home>('/me')
  const [course, setCourse] = useState(courseId)
  const [cls, setClass] = useState(classId)
  const authorized = home.data?.teacher && home.data.courses.some(c => c.id === course)
  const detail = useData<Course>(authorized ? `/courses/${course}` : null)
  const validClass = detail.data?.classes.some(c => c.id === cls)
  const reports = useData<{ assignments: Report[]; practice: Report[]; tests: Report[] }>(validClass ? `/classes/${cls}/analytics` : null)
  return <Shell title="学情分析" subtitle="按班级查看测试与作业成绩。">
    <nav className="teach-tabs" aria-label="成绩来源">
      <span className="teach-button" aria-current="page">在线作答</span>
      <Link className="teach-button" href="/space/analytics">外部导入</Link>
    </nav>
    <Message error={home.error || detail.error || reports.error || (home.data && !home.data.teacher ? '请联系管理员开通教师功能' : '')} />
    {home.data?.teacher && <section className="teach-panel">
      <div className="teach-actions">
        <label>课程<select value={authorized ? course : ''} onChange={e => { setCourse(e.target.value); setClass('') }}>
          <option value="">请选择课程</option>{home.data.courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        <label>教学班<select value={validClass ? cls : ''} disabled={!detail.data} onChange={e => setClass(e.target.value)}>
          <option value="">请选择教学班</option>{detail.data?.classes.map(c => <option key={c.id} value={c.id}>{c.name}{c.archived ? '（已归档）' : ''}</option>)}
        </select></label>
      </div>
      {reports.data ? <>
        <ReportRows title="测试" reports={reports.data.tests || []} />
        <ReportRows title="作业" reports={reports.data.assignments} />
        {!!reports.data.practice.length && <ReportRows title="历史测试" reports={reports.data.practice} />}
      </> : <p className="teach-muted mt-4">选择教学班后查看提交统计。</p>}
    </section>}
  </Shell>
}

function ReportRows({ title, reports }: { title: string; reports: Report[] }) {
  return <section>
    <h2>{title}</h2>
    {reports.map(report => <div className="teach-row" key={report.activity_id}>
      <Link href={`/teaching/activities/${report.activity_id}`}>{report.title}</Link>
      <span>{report.mode === 'practice' ? `${report.submitted} 人参与` :
        `${report.submitted}/${report.audience} 已提交 · 均分 ${report.average_score ?? '—'}`}</span>
    </div>)}
    {!reports.length && <p className="teach-muted">暂无记录。</p>}
  </section>
}

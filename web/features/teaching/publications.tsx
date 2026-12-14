'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { activityLabel, Message, Shell, useData } from './common'

export const publicationPath = '/teaching/publications'

export interface PublicationWorkspace {
  drafts: { id: string; title: string; updated: number }[]
  course_drafts: { id: string; title: string; course_id: string; course_name: string }[]
  releases: {
    id: string; kind: string; mode?: string; title: string; created: number; withdrawn: boolean;
    class_id: string; class_name: string; course_id: string; course_name: string;
  }[]
}

export function PublicationsScreen() {
  const search = useSearchParams()
  const { data, error } = useData<PublicationWorkspace>('/publications')
  const history = search.get('view') === 'history'
  return <Shell title="发布与记录" subtitle="整理学习任务、测试和作业，按班级查看已发布版本。"
    actions={data && <Link className="teach-button primary" href={`${publicationPath}/new`}>新建发布</Link>}>
    <Message error={error} />
    {data && <>
      <nav className="teach-tabs" aria-label="发布管理">
        <Link className="teach-button" href={publicationPath} aria-current={!history ? 'page' : undefined}>草稿 {data.drafts.length + data.course_drafts.length}</Link>
        <Link className="teach-button" href={`${publicationPath}?view=history`} aria-current={history ? 'page' : undefined}>发布记录 {data.releases.length}</Link>
      </nav>
      {history ? <History key={search.get('course') || ''} initialCourse={search.get('course') || ''} records={data.releases} /> : (
        <section className="teach-panel" aria-label="发布草稿">
          {data.drafts.map((draft, index) => <div className="teach-row" key={draft.id}>
            <div><strong>{draft.title}</strong><p className="teach-muted">{index === 0 && '最近保存 · '}仅教师可见</p></div>
            <Link className="teach-button" href={`${publicationPath}/${draft.id}`}>继续编辑</Link>
          </div>)}
          {data.course_drafts.map(draft => <div className="teach-row" key={draft.id}>
            <div><strong>{draft.title}</strong><p className="teach-muted">{draft.course_name} · 课程草稿</p></div>
            <Link className="teach-button" href={`/teaching/courses/${draft.course_id}/compose?draft=${draft.id}`}>继续编辑</Link>
          </div>)}
          {!data.drafts.length && !data.course_drafts.length && <p className="teach-muted">暂无发布草稿。点击「新建发布」开始。</p>}
        </section>
      )}
    </>}
  </Shell>
}

function History({ initialCourse, records }: { initialCourse: string; records: PublicationWorkspace['releases'] }) {
  const [course, selectCourse] = useState(initialCourse)
  const [cls, selectClass] = useState('')
  const courses = Array.from(new Map(records.map(record => [record.course_id, record.course_name])))
  const byCourse = records.filter(record => !course || record.course_id === course)
  const classes = Array.from(new Map(byCourse.map(record => [record.class_id, record.class_name])))
  const visible = byCourse.filter(record => !cls || record.class_id === cls)
  return <>
    <div className="teach-actions">
      <label>按课程筛选
        <select value={course} onChange={event => { selectCourse(event.target.value); selectClass('') }}>
          <option value="">全部授课课程</option>
          {!courses.some(([id]) => id === course) && course && <option value={course}>本课程</option>}
          {courses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {course && <label>按教学班筛选
        <select value={cls} onChange={event => selectClass(event.target.value)}>
          <option value="">全部教学班</option>
          {classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
    </div>
    <section className="teach-panel" aria-label="发布记录">
      {visible.map(record => <div className="teach-row" key={record.id}>
        <div><strong>{record.title}</strong><p className="teach-muted">
          {record.course_name} · {record.class_name} · {record.kind === 'material' ? '学习任务' : activityLabel(record.mode)}
          {record.withdrawn && ' · 已撤回'} · {new Date(record.created * 1000).toLocaleString('zh-CN')}
        </p></div>
        <Link className="teach-button" href={`/teaching/${record.kind === 'activity' ? 'activities' : 'releases'}/${record.id}`}>查看发布版本</Link>
      </div>)}
      {!visible.length && <p className="teach-muted">当前范围暂无发布记录。</p>}
    </section>
  </>
}

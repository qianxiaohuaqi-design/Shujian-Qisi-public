'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, ChartNoAxesCombined, Plus } from 'lucide-react'
import { request } from './api'
import { activityLabel, Message, Shell, useAction, useNow, When } from './common'
import type { ClassItem, Home } from './types'

const PAGE_SIZE = 5

export function StudentCenter({ data, error }: { data: Home; error: string }) {
  const [joining, setJoining] = useState(data.classes.length === 0)
  const [invite, setInvite] = useState('')
  const [classId, setClassId] = useState('')
  const [history, setHistory] = useState(false)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const now = useNow()
  const action = useAction()
  const tasks = data.tasks.filter(task => !classId || task.class_id === classId)
  const closed = (task: Home['tasks'][number]) =>
    task.archived || task.mode === 'practice' || (task.due_at != null && task.due_at * 1000 <= now && !task.test_deadline)
  const pending = (task: Home['tasks'][number]) => !task.submitted && !closed(task)
  const taskList = tasks.filter(task => history ? !pending(task) : pending(task))
  taskList.sort((left, right) => history
    ? right.created - left.created
    : Number(!!right.test_deadline || right.has_draft) - Number(!!left.test_deadline || left.has_draft)
      || (left.due_at ?? Infinity) - (right.due_at ?? Infinity)
      || right.created - left.created)

  return <Shell title="在读课程" back={null} actions={
    <button type="button" onClick={() => setJoining(!joining)} aria-expanded={joining} aria-controls="join-class">
      <Plus size={16} aria-hidden /> 加入教学班
    </button>
  }>
    <Message error={error} />
    <div id="join-class" hidden={!joining}>
      <form className="teach-panel student-join" onSubmit={event => {
        event.preventDefault()
        void action.run(async () => {
          const cls = await request<ClassItem>('/join', 'POST', { invite: invite.trim() })
          window.location.assign(`/teaching/classes/${cls.id}`)
        })
      }}>
        <label>老师提供的邀请码
          <input value={invite} onChange={event => setInvite(event.target.value)} required maxLength={100} />
        </label>
        <Message error={action.error} />
        <button type="submit" className="primary" disabled={action.busy || !invite.trim()}>加入班级</button>
      </form>
    </div>
    <div className="student-columns">
      <section className="teach-panel student-activities">
        <h2>学习任务</h2>
        <div className="teach-actions justify-between">
          <div className="teach-tabs" aria-label="任务状态">
            <button type="button" aria-pressed={!history} onClick={() => { setHistory(false); setLimit(PAGE_SIZE) }}>待完成 {tasks.filter(pending).length}</button>
            <button type="button" aria-pressed={history} onClick={() => { setHistory(true); setLimit(PAGE_SIZE) }}>历史活动</button>
          </div>
          {data.classes.length > 1 && <label className="student-filter">
            <span className="sr-only">按课程和班级筛选</span>
            <select value={classId} onChange={event => { setClassId(event.target.value); setLimit(PAGE_SIZE) }}>
              <option value="">全部课程</option>
              {data.classes.map(cls => <option key={cls.id} value={cls.id}>{cls.course_name} · {cls.name}</option>)}
            </select>
          </label>}
        </div>
        {!taskList.length && <p className="teach-muted student-empty">
          {history ? '这里还没有历史活动。' : data.classes.length ? '当前没有待完成的任务。' : '加入教学班后，这里会显示老师发布的测试和作业。'}
        </p>}
        <ul className="student-list">
          {taskList.slice(0, limit).map(task => {
            const href = `/teaching/activities/${task.id}`
            const inProgress = !history && (task.mode === 'test' ? !!task.test_deadline : task.has_draft)
            const status = task.submitted
              ? task.mode === 'test' ? '已交卷' : '已提交'
              : task.archived ? '已归档' : task.mode === 'practice' ? '已结束' : '已截止'
            return <li className="teach-row" key={task.id}>
              <div className="student-row-content">
                <Link href={href} className="font-semibold hover:underline">{task.title}</Link>
                <p className="teach-muted">
                  {task.class_name} · {activityLabel(task.mode)} · {task.mode === 'test' ? `限时 ${task.duration_minutes} 分钟` : <When value={task.due_at ?? undefined} />}
                </p>
              </div>
              {history ? <span className="teach-tag">{status}</span> :
                <Link className={`teach-button${inProgress ? ' primary' : ''}`} href={inProgress ? href + '/attempt' : href}>
                  {inProgress ? task.mode === 'test' ? '返回测试' : '继续草稿' : '查看任务'}
                </Link>}
            </li>
          })}
        </ul>
        {taskList.length > limit && <button type="button" onClick={() => setLimit(limit + PAGE_SIZE)}>查看更多</button>}
      </section>
      <section className="teach-panel">
        <h2>我的课程</h2>
        {!data.classes.length && <p className="teach-muted">还没有加入课程。</p>}
        <ul className="student-list">
          {data.classes.map(cls => <li key={cls.id}>
            <Link href={`/teaching/classes/${cls.id}`} className="student-course">
              <div className="student-row-content">
                <strong>{cls.course_name}</strong>
                <p className="teach-muted">{cls.name}{cls.archived ? '（已归档）' : ''}</p>
              </div>
              <ArrowUpRight size={16} aria-hidden />
            </Link>
          </li>)}
        </ul>
        <Link href="/space/analytics?source=personal" className="student-report-link">
          <ChartNoAxesCombined size={16} aria-hidden /> 个人学情分析
        </Link>
      </section>
    </div>
  </Shell>
}

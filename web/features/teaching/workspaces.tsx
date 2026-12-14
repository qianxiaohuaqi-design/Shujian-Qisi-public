'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { request } from './api'
import { Shell, Message, useAction, useData, When } from './common'
import { StudentCenter } from './student-center'
import type { Home, Course, ClassItem } from './types'
import { apiFetch } from '@/lib/api'

export function HomeScreen({ initialView }: { initialView?: 'learn' | 'teach' }) {
  const { t } = useTranslation()
  const { data, error, refresh } = useData<Home>('/me')
  const action = useAction()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState(''),
    [stage, setStage] = useState('大学'),
    [subject, setSubject] = useState('数学')
  if (!data)
    return (
      <Shell title="课程与班级">
        <Message error={error} />
        <p>正在读取课程…</p>
      </Shell>
    )
  if (data.teacher_pending) {
    return (
      <Shell title={t('Teacher application')} back={null}>
        <section className="teach-panel">
          <h2>{t('Awaiting administrator approval')}</h2>
          <p>{t('Your teacher application has been submitted. You can open the teacher workspace once an administrator grants access.')}</p>
          <div className="teach-actions">
            <button onClick={() => window.location.reload()}>{t('Refresh application status')}</button>
          </div>
        </section>
      </Shell>
    )
  }
  if (!data.teacher || initialView === 'learn') return <StudentCenter data={data} error={error} />
  return (
    <Shell
      title="课程与班级"
      subtitle="选择一门授课课程，查看或管理教学班。"
      actions={<>
        {data.admin && <Link className="teach-button" href="/teaching/admin">教师功能管理</Link>}
        <button className="primary" onClick={() => setCreating(!creating)}>新建课程</button>
      </>}
    >
      <Message error={error || action.error} />
      {creating && (
        <form
          className="teach-panel"
          onSubmit={e => {
            e.preventDefault()
            void action.run(async () => {
              const c = await request<Course>('/courses', 'POST', { name, stage, subject })
              window.location.assign(`/teaching/courses/${c.id}`)
            })
          }}
        >
          <label>
            课程名称
            <input
              required
              value={name}
              onChange={e => setName(e.target.value)}
              maxLength={200}
            />
          </label>
          <div className="teach-grid">
            <label>
              学段
              <select value={stage} onChange={e => setStage(e.target.value)}>
                {['小学', '初中', '高中', '大学', '其他'].map(v => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              学科
              <input
                required
                value={subject}
                onChange={e => setSubject(e.target.value)}
                maxLength={100}
              />
            </label>
          </div>
          <button className="primary" disabled={action.busy}>
            保存课程
          </button>
        </form>
      )}
      <section className="teach-grid">
        {data.courses.map(c => (
          <Link key={c.id} href={`/teaching/courses/${c.id}`} className="teach-panel">
            <span className="teach-tag">
              {c.stage} · {c.subject}
            </span>
            <h2 className="mt-4">{c.name}</h2>
            <p className="teach-muted">{c.active_class_count ?? 0} 个在授教学班 · {c.archived_class_count ?? 0} 个已归档</p>
          </Link>
        ))}
      </section>
      {!data.courses.length && (
        <p className="teach-panel">还没有课程。先创建一门课程，即可开班和准备第一份材料。</p>
      )}
      <TeacherGuide key={data.user_id} userId={data.user_id} />
      <button onClick={() => void refresh()}>刷新课程</button>
    </Shell>
  )
}

function TeacherGuide({ userId }: { userId: string }) {
  const key = `shujian.teaching-tour.${userId}`
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(key) !== 'seen' } catch { return true }
  })
  function close() {
    setOpen(false)
    try { localStorage.setItem(key, 'seen') } catch { /* storage may be disabled */ }
  }
  return open ? <section className="teach-panel">
    <div className="teach-actions justify-between"><h2>教师使用教程</h2><button onClick={close}>关闭教程</button></div>
    <ol className="list-decimal pl-5">
      <li>从课程与班级新建课程并开设教学班。</li>
      <li>在备课与资料准备课件、教案或题目。</li>
      <li>在发布与记录新建草稿，选班并预览学生所见。</li>
    </ol>
  </section> : <button onClick={() => setOpen(true)}>使用教程</button>
}

export function CourseScreen({ id }: { id: string }) {
  const { data, error, refresh } = useData<Course>(`/courses/${id}`)
  const action = useAction()
  const [name, setName] = useState(''),
    [term, setTerm] = useState(''),
    [newClass, setNewClass] = useState(false),
    [groups, setGroups] = useState<string | null>(null)
  if (!data)
    return (
      <Shell title="课程">
        <Message error={error} />
      </Shell>
    )
  const move = (index: number) => {
    if (index < 1) return
    const ids = data.resources.map(r => r.id)
    ;[ids[index - 1], ids[index]] = [ids[index], ids[index - 1]]
    void action.run(async () => {
      await request(`/courses/${id}/resources/order`, 'PATCH', { ids })
      await refresh()
    })
  }
  return (
    <Shell title={data.name} subtitle={`${data.stage} · ${data.subject}`}
      actions={<Link className="teach-button" href={`/teaching/publications?view=history&course=${id}`}>查看课程发布记录</Link>}>
      <Message error={error || action.error} />
      <section className="teach-panel">
        <div className="teach-actions">
          <h2>教学班</h2>
          <button onClick={() => setNewClass(!newClass)}>开设教学班</button>
        </div>
        {data.classes.map(c => (
          <div className="teach-row" key={c.id}>
            <Link href={`/teaching/classes/${c.id}`}>
              <strong>{c.name}</strong>　{c.term}
            </Link>
            <span>{c.archived ? '已归档' : '教学中'}</span>
          </div>
        ))}
        {!data.classes.length && <p>先开设一个教学班，再邀请学生加入。</p>}
        {newClass && (
          <form
            onSubmit={e => {
              e.preventDefault()
              void action.run(async () => {
                await request(`/courses/${id}/classes`, 'POST', { name, term })
                setName('')
                setNewClass(false)
                await refresh()
              })
            }}
          >
            <label>
              班级名称
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                required
                maxLength={200}
              />
            </label>
            <label>
              学期
              <input
                value={term}
                onChange={e => setTerm(e.target.value)}
                maxLength={100}
                placeholder="例如：2027 春季"
              />
            </label>
            <button className="primary" disabled={action.busy}>
              保存教学班
            </button>
          </form>
        )}
      </section>
      <details className="teach-panel">
        <summary>课程内容分组与顺序</summary>
        <label>
          内容分组（每行一组，按填写顺序排列）
          <textarea
            value={groups ?? data.groups.join('\n')}
            onChange={e => setGroups(e.target.value)}
          />
        </label>
        <button
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              await request(`/courses/${id}/groups`, 'PATCH', {
                groups: (groups ?? data.groups.join('\n'))
                  .split('\n')
                  .map(v => v.trim())
                  .filter(Boolean),
              })
              await refresh()
            })
          }
        >
          保存分组
        </button>
        {data.resources.map((r, i) => (
          <div className="teach-row" key={r.id}>
            <div>
              <strong>{r.title}</strong>
              <p className="teach-muted">
                {r.draft_type === 'activity' ? '活动草稿' : '学习材料'} · {r.group || '未分组'}
              </p>
            </div>
            <div className="teach-actions">
              {i > 0 && (
                <button
                  onClick={() => move(i)}
                  disabled={action.busy}
                  aria-label={`上移${r.title}`}
                >
                  上移
                </button>
              )}
              <Link className="teach-button" href={`/teaching/courses/${id}/compose?draft=${r.id}`}>
                {r.draft_type === 'activity' ? '继续编辑' : '预览并发布'}
              </Link>
            </div>
          </div>
        ))}
      </details>
    </Shell>
  )
}

export function ClassScreen({ id }: { id: string }) {
  const { data, error, refresh } = useData<ClassItem>(`/classes/${id}`)
  const action = useAction()
  const [rename, setRename] = useState<string | null>(null)
  const [tab, setTab] = useState('内容')
  if (!data)
    return (
      <Shell title="教学班">
        <Message error={error} />
      </Shell>
    )
  const operate = (path: string, method = 'POST') =>
    void action.run(async () => {
      await request(`/classes/${id}/${path}`, method, {})
      await refresh()
    })
  const releases = data.releases?.filter(release => {
    if (tab === '内容') return release.kind !== 'activity'
    if (release.kind !== 'activity') return false
    const isTest = release.mode === 'test' || release.mode === 'practice'
    return tab === '测试' ? isTest : !isTest
  }) || []
  return (
    <Shell
      title={data.name}
      subtitle={`${data.course_name} · ${data.term}${data.archived ? ' · 已归档' : ''}`}
      back={data.can_manage ? `/teaching/courses/${data.course_id}` : '/teaching/learning'}
      backLabel={data.can_manage ? "返回课程" : "在读课程"}
      actions={data.can_manage && <Link className="teach-button" href={`/space/analytics?source=online&course=${data.course_id}&class=${id}`}>查看班级学情</Link>}
    >
      <Message error={error || action.error} />
      <nav className="teach-tabs">
        {(data.can_manage ? ['内容', '测试', '作业', '成员', '设置'] : ['内容', '测试', '作业']).map(t => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {(tab === '内容' || tab === '测试' || tab === '作业') && (
        <section className="teach-panel">
          {data.can_manage && !data.archived && (
            <Link
              className="teach-button primary"
              href={`/teaching/publications/new?course=${data.course_id}&class=${id}`}
            >
              发布内容与活动
            </Link>
          )}
          {releases.map(r => (
              <div className="teach-row" key={r.id}>
                <div>
                  <Link
                    href={`/teaching/${r.kind === 'activity' ? 'activities' : 'releases'}/${r.id}`}
                  >
                    <strong>{r.title}</strong>
                  </Link>
                  <p className="teach-muted">
                    {r.group || '未分组'} {r.withdrawn ? ' · 已撤回' : ''}
                  </p>
                </div>
                {r.kind === 'activity' && (
                  <span className="teach-muted">
                    {r.mode === 'test' ? `限时 ${r.duration_minutes} 分钟`
                      : r.mode === 'practice' ? '历史测试' : <When value={r.due_at} />}
                  </span>
                )}
              </div>
            ))}
          {!releases.length && <p className="mt-4 teach-muted">这里还没有发布内容。</p>}
        </section>
      )}
      {tab === '成员' && (
        <section className="teach-panel">
          <h2>班级成员</h2>
          {data.members?.map(m => (
            <div className="teach-row" key={m.user_id}>
              <span>
                {m.name} {!m.active && '（已移出）'}
              </span>
              {m.active && (
                <button
                  disabled={action.busy}
                  onClick={() => {
                    if (confirm('移出后该成员无法通过邀请码重新加入，历史成绩仍会保留。确认移出？'))
                      operate(`members/${m.user_id}`, 'DELETE')
                  }}
                >
                  移除
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      {tab === '设置' && (
        <section className="teach-panel">
          <h2>班级信息</h2>
          <label>
            班级名称
            <input
              value={rename ?? data.name}
              onChange={e => setRename(e.target.value)}
              maxLength={200}
            />
          </label>
          <button
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                await request(`/classes/${id}`, 'PATCH', { name: rename ?? data.name })
                await refresh()
              })
            }
          >
            保存班名
          </button>
          <h2 className="mt-6">邀请与归档</h2>
          <p>
            邀请码：<strong data-testid="invite-code">{data.invite || '已关闭'}</strong>
          </p>
          <div className="teach-actions mt-4">
            <button
              disabled={action.busy || data.archived}
              onClick={() => operate('invite/rotate')}
            >
              更换邀请码
            </button>
            <button
              disabled={action.busy || data.archived}
              onClick={() => operate('invite', 'DELETE')}
            >
              关闭邀请码
            </button>
            <button
              disabled={action.busy || data.archived}
              onClick={() => {
                if (confirm('归档后停止入班和提交，未到时的测试不会自动交卷。已有成绩保留。确认归档？')) operate('archive')
              }}
            >
              归档教学班
            </button>
          </div>
        </section>
      )}
    </Shell>
  )
}

export function AdminScreen() {
  const { t } = useTranslation()
  const { data, error, refresh } =
    useData<{ user_id: string; enabled: number }[]>('/admin/teachers')
  const action = useAction()
  const [users, setUsers] = useState<{
    id: string
    username: string
    registration_intent?: 'student' | 'teacher' | null
  }[] | null>(null)
  const load = () =>
    void action.run(async () => {
      const response = await apiFetch('/api/v1/auth/users')
      if (!response.ok) throw new Error('无法读取用户')
      setUsers(await response.json())
    })
  const teacherAccounts = data && users?.map(user => {
    const enabled = !!data.find(row => row.user_id === user.id)?.enabled
    return { ...user, enabled, pending: !enabled && user.registration_intent === 'teacher' }
  }).sort((a, b) => Number(b.pending) - Number(a.pending))
  return (
    <Shell title="教师功能管理" subtitle="授予创建课程的资格，不改变用户的平台角色。">
      <Message error={error || action.error} />
      {data && (
        <button onClick={load} disabled={action.busy}>
          加载用户列表
        </button>
      )}
      <section className="teach-panel">
        {teacherAccounts?.map(u => {
          return (
            <div className="teach-row" key={u.id}>
              <div>
                <strong>{u.username}</strong>
                {u.pending && <p className="teach-muted">{t('Pending teacher application')}</p>}
              </div>
              <button
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    await request(`/admin/users/${u.id}/teacher`, 'PUT', { enabled: !u.enabled })
                    await refresh()
                  })
                }
              >
                {u.enabled ? '撤销教师功能' : '开通教师功能'}
              </button>
            </div>
          )
        })}
        {!users && <p>加载后可为现有账号开通或撤销教师功能。</p>}
      </section>
    </Shell>
  )
}

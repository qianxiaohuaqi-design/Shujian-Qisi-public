/* eslint-disable @next/next/no-img-element -- Embedded, size-limited teacher images must stay inside the authorized snapshot. */
'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { request, teachingBase } from './api'
import { activityLabel, Shell, Message, Text, Source, useNow, When, useAction, useData } from './common'
import type { Release, Attempt, Report, ClassItem } from './types'
import { ReviewEvidence } from './review-evidence'

function Material({ data }: { data: Release }) {
  return (
    <>
      <Text>{data.body || ''}</Text>
      {data.material_body && <Text>{data.material_body}</Text>}
      {data.images?.map((img, i) => (
        <img className="teach-image" key={i} src={img.src} alt={img.name} />
      ))}
      {data.has_html && (
        <>
          <p className="teach-muted">
            可在课件内拖动、旋转或缩放。若课件加载失败，请联系老师检查发布的资源。
          </p>
          <iframe
            title="交互课件"
            sandbox="allow-scripts"
            src={`${teachingBase}/releases/${data.id}/html`}
            referrerPolicy="no-referrer"
          />
        </>
      )}
    </>
  )
}

export function ReleaseScreen({ id }: { id: string }) {
  const { data, error, refresh } = useData<Release>(`/releases/${id}`)
  const action = useAction()
  if (!data)
    return (
      <Shell title="学习内容">
        <Message error={error} />
      </Shell>
    )
  return (
    <Shell
      title={data.title}
      subtitle={`${data.class_name} · ${data.group || '学习内容'}`}
      back={`/teaching/classes/${data.class_id}`}
    >
      <Message error={error || action.error} />
      <section className="teach-panel">
        <Material data={data} />
      </section>
      {data.can_manage && !data.withdrawn && (
        <button
          disabled={action.busy}
          onClick={() => {
            if (confirm('撤回后学生将无法继续查看，历史记录保留。'))
              void action.run(async () => {
                await request(`/releases/${id}/withdraw`, 'POST', {})
                await refresh()
              })
          }}
        >
          撤回发布
        </button>
      )}
      {data.withdrawn && <p>已撤回</p>}
    </Shell>
  )
}

export function ActivityScreen({ id }: { id: string }) {
  const now = useNow()
  const { data, error, refresh } = useData<Release>(`/releases/${id}`)
  if (!data)
    return (
      <Shell title="学习活动">
        <Message error={error} />
      </Shell>
    )
  return (
    <Shell
      title={data.title}
      back={`/teaching/classes/${data.class_id}`}
      subtitle={`${activityLabel(data.mode)} · ${data.class_name}`}
    >
      <Message error={error} />
      <section className="teach-panel">
        <p>
          {data.mode === 'test' ? '统一结束时间：' : '截止时间：'}
          <When value={data.due_at} />
        </p>
        {data.mode === 'test' && <p>测试时长 {data.duration_minutes} 分钟</p>}
        <p>
          反馈：
          {data.feedback_policy === 'immediate'
            ? '提交后公布'
            : data.feedback_policy === 'after_due'
              ? '截止后公布'
              : '教师手动公布'}
        </p>
        <Material data={data} />
      </section>
      {data.can_manage ? (
        <TeacherResults id={id} classId={data.class_id} onChange={refresh} />
      ) : (
        <>
          <section className="teach-panel">
            <h2>{data.mode === 'test' ? '限时测试' : '开始作答'}</h2>
            <p>
              {data.question_count ?? data.questions?.length} 道题 · 满分{' '}
              {data.maximum ?? data.questions?.reduce((n, q) => n + q.points, 0)} 分
            </p>
            {!data.archived &&
            !data.withdrawn &&
            (!data.due_at || data.due_at * 1000 > now || data.test_session) &&
            data.mode !== 'practice' && !data.attempts?.length ? (
              <Link
                className="teach-button primary mt-4"
                href={`/teaching/activities/${id}/attempt`}
              >
                {data.mode === 'test' ? data.test_session ? '返回测试' : '查看测试说明'
                  : Object.keys(data.draft?.answers || {}).length ? '继续草稿' : '进入作答'}
              </Link>
            ) : (
              <p className="teach-muted">{data.archived
                ? '教学班已归档，可查看历史提交。'
                : '活动已结束或已完成正式提交，可查看历史记录。'}</p>
            )}
          </section>
          <section className="teach-panel">
            <h2>我的提交记录</h2>
            {data.attempts?.map(a => (
              <div className="teach-row" key={a.id}>
                <When value={a.created} />
                <Link className="teach-button" href={`/teaching/attempts/${a.id}`}>
                  查看回执与反馈
                </Link>
              </div>
            ))}
            {!data.attempts?.length && (
              <p className="teach-muted">尚无正式提交。草稿不会计入成绩。</p>
            )}
          </section>
        </>
      )}
    </Shell>
  )
}

function TeacherResults({
  id,
  classId,
  onChange,
}: {
  id: string
  classId: string
  onChange: () => Promise<void>
}) {
  const { data, error, refresh } = useData<Report>(`/activities/${id}/results`)
  const { data: cls } = useData<ClassItem>(`/classes/${classId}`)
  const action = useAction()
  const [selected, setSelected] = useState<string[]>([])
  if (!data) return <Message error={error} />
  return (
    <>
      <Message error={error || action.error} />
      <section className="teach-panel">
        <h2>提交与反馈</h2>
        {data.synthetic && <p className="teach-tag">合成测试数据 · 不代表真实教学效果</p>}
        <div className="teach-grid">
          <p>
            <strong className="teach-stat">
              {data.submitted} / {data.audience}
            </strong>
            <br />
            已提交 / 发布对象
          </p>
          <p>
            <strong className="teach-stat">{data.average_score ?? '—'}</strong>
            <br />
            {data.mode === 'practice' ? '每人最近一次历史测试均分' : `已提交${activityLabel(data.mode)}平均分`}
          </p>
        </div>
        <p>完成率 {data.completion_rate}% · 未提交不按零分统计</p>
        <div className="teach-actions mt-4">
          <button
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                await request(`/activities/${id}/feedback/release`, 'POST', {})
                await onChange()
              })
            }
          >
            公布反馈
          </button>
          <a className="teach-button" href={`${teachingBase}/activities/${id}/export`}>
            导出成绩 CSV
          </a>
          <button onClick={() => void refresh()}>刷新结果</button>
          <button
            disabled={action.busy}
            onClick={() => {
              if (confirm('撤回后学生不能继续访问或提交，保留已交成绩。'))
                void action.run(async () => {
                  await request(`/releases/${id}/withdraw`, 'POST', {})
                  await onChange()
                })
            }}
          >
            撤回活动
          </button>
        </div>
      </section>
      <section className="teach-panel teach-table">
        <h2>学生记录</h2>
        <table>
          <thead>
            <tr>
              <th>学生</th>
              <th>状态</th>
              <th>成绩</th>
              <th>提交次数</th>
              <th>作答</th>
            </tr>
          </thead>
          <tbody>
            {data.students.map(s => (
              <tr key={s.user_id}>
                <td>
                  {s.name}
                  {!s.active && '（已退出）'}
                </td>
                <td>{s.score === null ? '未提交' : '已提交'}</td>
                <td>{s.score === null ? '—' : `${s.score} / ${s.maximum}`}</td>
                <td>{s.attempt_count}</td>
                <td>
                  {s.attempts?.map((a, i) => (
                    <div key={a.id}>
                      <Link href={`/teaching/attempts/${a.id}`}>
                        第 {i + 1} 次作答 · {a.score} 分
                      </Link>
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="teach-grid">
        <div className="teach-panel">
          <h2>逐题正确率</h2>
          {data.questions.map((q, i) => (
            <div key={q.id} className="mb-4">
              <p>
                第 {i + 1} 题 · {q.correct_rate === null ? '暂无提交' : `${q.correct_rate}%`}
              </p>
              <div className="teach-progress">
                <span style={{ width: `${q.correct_rate || 0}%` }} />
              </div>
            </div>
          ))}
        </div>
        <ReviewEvidence report={data} />
      </section>
      <section className="teach-panel">
        <h2>补发给新成员</h2>
        <p className="teach-muted">仅限仍开放的活动；补发会更新发布对象和完成率分母。</p>
        {cls?.members
          ?.filter(m => m.active && !data.students.some(s => s.user_id === m.user_id))
          .map(m => (
            <label key={m.user_id}>
              <input
                type="checkbox"
                checked={selected.includes(m.user_id)}
                onChange={e =>
                  setSelected(v =>
                    e.target.checked ? [...v, m.user_id] : v.filter(x => x !== m.user_id)
                  )
                }
              />
              {m.name}
            </label>
          ))}
        <button
          disabled={action.busy || !selected.length}
          onClick={() =>
            void action.run(async () => {
              await request(`/activities/${id}/audience`, 'POST', { students: selected })
              setSelected([])
              await refresh()
            })
          }
        >
          补发所选成员
        </button>
      </section>
    </>
  )
}

export function AttemptScreen({ id }: { id: string }) {
  const { data, error, refresh } = useData<Release>(`/releases/${id}`)
  const action = useAction()
  const now = useNow()
  const closed = data?.archived || (data?.due_at && data.due_at * 1000 <= now)
  if (!data)
    return (
      <Shell title="作答">
        <Message error={error} />
      </Shell>
    )
  if (data.mode === 'test' && !data.can_manage) {
    const receipt = data.attempts?.[0]
    if (receipt) return <Shell title={data.title} back={`/teaching/activities/${id}`} backLabel="测试详情">
      <p className="teach-panel">测试已交卷。<Link className="teach-button" href={`/teaching/attempts/${receipt.id}`}>查看交卷回执</Link></p>
    </Shell>
    if (data.archived) return <Shell title={data.title} back={`/teaching/activities/${id}`} backLabel="测试详情">
      <p className="teach-panel">教学班已归档，本次测试已关闭。</p>
    </Shell>
    if (!data.test_session) return <Shell title={data.title} back={`/teaching/activities/${id}`} backLabel="测试详情">
      <section className="teach-panel">
        <h2>开始前请确认</h2>
        <p>{data.question_count} 道题 · 满分 {data.maximum} 分 · 限时 {data.duration_minutes} 分钟</p>
        <p className="teach-muted">点击开始后立即计时，刷新或关闭浏览器不会暂停。到时按已保存答案交卷。</p>
        {!!data.due_at && <p className="teach-muted">统一结束时间：<When value={data.due_at} />。剩余时间不足时，以统一结束时间为准。</p>}
        <Message error={action.error || error} />
        <button type="button" className="primary" disabled={action.busy || !!closed}
          onClick={() => void action.run(async () => {
            await request(`/activities/${id}/start`, 'POST', {})
            await refresh()
          })}>开始测试</button>
        {closed && <p className="teach-muted">测试已结束。</p>}
      </section>
    </Shell>
  }
  if (data.mode === 'practice' || data.can_manage || (data.mode === 'assignment' && (closed || data.attempts?.length))) return <Shell title={data.title} back={`/teaching/activities/${id}`} backLabel="活动详情">
    <p className="teach-panel">请在活动详情查看已提交记录。</p>
  </Shell>
  return <AnswerForm key={id} data={data} />
}

function AnswerForm({ data }: { data: Release }) {
  const [answers, setAnswers] = useState<Record<string, string>>(data.draft?.answers || {}),
    [dirty, setDirty] = useState(false),
    [message, setMessage] = useState('')
  const action = useAction()
  const requestKey = useRef<string>('')
  const submittedAnswers = useRef<Record<string, string> | null>(null)
  const [pending, setPending] = useState(false)
  const dirtyRef = useRef(false)
  const [receiptUnavailable, setReceiptUnavailable] = useState(false)
  const [archived, setArchived] = useState(false)
  const answersRef = useRef(answers)
  const revision = useRef(data.draft?.revision || 0)
  const saving = useRef(false)
  const leaving = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const timed = data.mode === 'test'
  const [endsAt] = useState(() => data.test_session
    ? performance.now() + (data.test_session.deadline - data.test_session.server_now) * 1000 : 0)
  const [seconds, setSeconds] = useState(() => data.test_session
    ? Math.max(0, Math.ceil((data.test_session.deadline - data.test_session.server_now))) : 0)
  const expired = timed && seconds === 0
  const id = data.id

  const openReceipt = useCallback((attemptId: string) => {
    leaving.current = true
    dirtyRef.current = false
    window.location.replace(`/teaching/attempts/${attemptId}`)
  }, [])

  useEffect(() => {
    if (archived) return
    const warn = (e: BeforeUnloadEvent) => {
      if (!leaving.current && (timed || dirtyRef.current)) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    const stay = (event: PopStateEvent) => {
      if (!timed || leaving.current) return
      event.stopImmediatePropagation()
      window.history.pushState(null, '', `/teaching/activities/${id}/attempt`)
    }
    window.addEventListener('beforeunload', warn)
    window.addEventListener('popstate', stay, true)
    return () => {
      window.removeEventListener('beforeunload', warn)
      window.removeEventListener('popstate', stay, true)
    }
  }, [archived, id, timed])
  useEffect(() => {
    const modal = dialog.current
    if (!timed || !modal) return
    modal.showModal()
    return () => modal.close()
  }, [archived, timed])
  useEffect(() => {
    if (!timed || archived) return
    const tick = () => setSeconds(Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)))
    const timer = window.setInterval(tick, 250)
    tick()
    return () => window.clearInterval(timer)
  }, [archived, endsAt, timed])

  const saveAnswers = useCallback(async () => {
    if (saving.current || leaving.current || requestKey.current || (timed && performance.now() >= endsAt)) return
    saving.current = true
    const snapshot = answersRef.current
    try {
      const result = await request<{ revision: number }>(`/activities/${id}/draft`, 'PUT', {
        answers: snapshot, revision: revision.current,
      })
      revision.current = result.revision
      if (answersRef.current === snapshot) {
        dirtyRef.current = false
        setDirty(false)
        setMessage(timed ? '答案已保存' : '草稿已保存，可以稍后继续。')
      }
    } finally {
      saving.current = false
    }
  }, [endsAt, id, timed])
  useEffect(() => {
    if (!timed || archived || expired || pending || !dirty) return
    const autosave = () => {
      if (!dirtyRef.current) return
      void saveAnswers().catch(() => setMessage('保存未确认，正在重试'))
    }
    const timer = window.setInterval(autosave, 600)
    return () => window.clearInterval(timer)
  }, [archived, dirty, expired, pending, saveAnswers, timed])
  useEffect(() => {
    if (!timed || archived) return
    let active = true
    let checking = false
    const checkReceipt = async () => {
      if (checking) return
      checking = true
      try {
        const current = await request<{ archived: boolean; attempt_id: string | null }>(
          `/activities/${id}/test-status`,
        )
        if (!active) return
        if (current.attempt_id) openReceipt(current.attempt_id)
        else if (current.archived) setArchived(true)
        else setReceiptUnavailable(false)
      } catch {
        if (active && expired) setReceiptUnavailable(true)
      } finally {
        checking = false
      }
    }
    if (expired) void checkReceipt()
    const timer = window.setInterval(() => void checkReceipt(), expired ? 1500 : 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [archived, expired, id, openReceipt, timed])

  function updateAnswer(questionId: string, value: string) {
    answersRef.current = { ...answersRef.current, [questionId]: value }
    setAnswers(answersRef.current)
    dirtyRef.current = true
    setDirty(true)
    if (timed) setMessage('正在保存答案…')
  }
  const save = (exit = false) => void action.run(async () => {
    await saveAnswers()
    if (exit && !dirtyRef.current) {
      leaving.current = true
      window.location.assign(`/teaching/activities/${id}`)
    }
  })
  const submit = () =>
    void action.run(async () => {
      if (!requestKey.current) {
        const empty = (data.questions || []).filter(q => !answersRef.current[q.id]?.trim()).length
        const verb = timed ? '交卷' : '提交'
        if (!confirm(empty ? `有 ${empty} 题未填写，将按0分计。确认${verb}？` : `确认${verb}本次作答？`)) return
        requestKey.current = crypto.randomUUID()
        submittedAnswers.current = { ...answersRef.current }
        setPending(true)
      }
      const a = await request<Attempt>(`/activities/${data.id}/submissions`, 'POST', {
        answers: submittedAnswers.current,
        request_key: requestKey.current,
      })
      openReceipt(a.id)
    })
  const content = <>
      <Message error={action.error} />
      {pending && !timed && (
        <p role="status">
          正在确认提交结果。若网络失败，请重试原作答，或返回活动查看回执；本次答案已锁定。
        </p>
      )}
      {!timed && <div className="teach-actions">
        <span role="status">{dirty ? '有未保存的答案' : message || '已载入保存的草稿'}</span>
        <button disabled={action.busy || pending} onClick={() => save()}>
          保存草稿
        </button>
      </div>}
      {!timed && <p className="teach-muted">
        截止：
        <When value={data.due_at} />
      </p>}
      <section className="teach-panel">
        {data.questions?.map((q, i) => (
          <fieldset disabled={action.busy || pending || expired} key={q.id} className="teach-question">
            <legend>
              第 {i + 1} 题 · {q.points} 分
            </legend>
            <Text links={!timed}>{q.prompt}</Text>
            {!timed && <Source question={q} />}
            {q.kind === 'single' ? (
              Object.entries(q.options || {}).map(([key, value]) => (
                <label key={key}>
                  <input
                    type="radio"
                    name={q.id}
                    value={key}
                    checked={answers[q.id] === key}
                    onChange={() => updateAnswer(q.id, key)}
                  />
                  {key}. {value}
                </label>
              ))
            ) : (
              <label>
                第 {i + 1} 题答案
                <input
                  maxLength={1000}
                  value={answers[q.id] || ''}
                  onChange={e => updateAnswer(q.id, e.target.value)}
                />
                {q.kind === 'number' && <small>请填写数值，单位与精度以题目要求为准。</small>}
              </label>
            )}
          </fieldset>
        ))}
      </section>
      <div className="teach-actions">
        {!timed && <button disabled={action.busy || pending} onClick={() => save(true)}>保存草稿并退出</button>}
        <button className="primary" disabled={action.busy || expired} onClick={submit}>
          {timed ? pending ? '重试交卷' : '交卷' : '提交作答'}
        </button>
      </div>
  </>
  if (!timed) return <Shell title={data.title} back={`/teaching/activities/${id}`} backLabel="作业详情"
    subtitle="截止前可以保存草稿并退出，完成后提交作答。">{content}</Shell>
  if (archived) return <Shell title={data.title} back={`/teaching/activities/${id}`} backLabel="测试详情">
    <p className="teach-panel" role="status">教学班已归档，本次测试已关闭。</p>
  </Shell>
  const countdown = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
  return <dialog ref={dialog} className="timed-test" aria-labelledby="timed-test-title" onCancel={event => event.preventDefault()}>
    <main className="teaching timed-test-paper">
      <header className="timed-test-header">
        <div><p>限时测试</p><h1 id="timed-test-title">{data.title}</h1></div>
        <div className="timed-test-clock" data-urgent={seconds <= 60}>
          <span>剩余时间</span><strong role="timer">{countdown}</strong>
        </div>
        <p role="status">{expired ? receiptUnavailable ? '暂时无法确认交卷结果，正在重试。' : '时间到，正在确认交卷…'
          : pending ? '正在确认交卷，答案已锁定。' : message || '答题期间自动保存'}</p>
        {expired && receiptUnavailable && <button type="button" onClick={() => {
          leaving.current = true
          window.location.assign('/teaching')
        }}>返回在读课程</button>}
      </header>
      {content}
    </main>
  </dialog>
}

export function FeedbackScreen({ id }: { id: string }) {
  const { data, error } = useData<Attempt>(`/attempts/${id}`)
  if (!data)
    return (
      <Shell title="提交反馈">
        <Message error={error} />
      </Shell>
    )
  return (
    <Shell
      title={data.title}
      back={`/teaching/activities/${data.activity_id}`}
      subtitle="作答记录与反馈"
    >
      <section className="teach-panel">
        <h2>{data.auto_submitted ? '已到时自动交卷' : '已收到提交'}</h2>
        <p>
          提交时间：
          <When value={data.created} />
        </p>
        <p className="teach-muted">回执编号：{data.id}</p>
        {data.feedback_visible ? (
          <p className="teach-stat">
            {data.score} / {data.maximum} 分
          </p>
        ) : (
          <p>{data.feedback_message}。你的答案已经保存。</p>
        )}
      </section>
      <section className="teach-panel">
        <h2>我的作答</h2>
        {data.questions
          ? data.questions.map((q, i) => (
              <div className="teach-question" key={q.id}>
                <h3>
                  第 {i + 1} 题 ·{' '}
                  {data.results?.find(r => r.question_id === q.id)?.is_correct ? '正确' : '未得分'}
                </h3>
                <Text>{q.prompt}</Text>
                <Source question={q} />
                <p>提交答案：{data.answers[q.id] || '未填写'}</p>
                <p>参考答案：{Array.isArray(q.answer) ? q.answer.join(' / ') : q.answer}</p>
                <Text>{q.explanation || ''}</Text>
              </div>
            ))
          : Object.entries(data.answers).map(([q, a], i) => (
              <p key={q}>
                答案 {i + 1}：{a || '未填写'}
              </p>
            ))}
      </section>
    </Shell>
  )
}

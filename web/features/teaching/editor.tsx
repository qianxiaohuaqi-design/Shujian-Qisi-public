/* eslint-disable @next/next/no-img-element -- Embedded, size-limited teacher images must stay inside the authorized snapshot. */
'use client'
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { apiFetch } from '@/lib/api'
import { request, teachingBase } from './api'
import { Shell, Message, Text, Source, useAction, useData } from './common'
import type { Course, Question, Resource } from './types'

export function ComposeScreen({ id }: { id: string }) {
  const { data, error } = useData<Course>(`/courses/${id}`)
  const search = useSearchParams()
  if (!data)
    return (
      <Shell title="准备教学内容">
        <Message error={error} />
      </Shell>
    )
  return <Editor course={data} initial={data.resources.find(r => r.id === search.get('draft'))} />
}

function Editor({ course, initial }: { course: Course; initial?: Resource }) {
  const action = useAction()
  const [kind, setKind] = useState(initial?.draft_type || 'material'),
    [title, setTitle] = useState(initial?.title || ''),
    [body, setBody] = useState(initial?.body || ''),
    [group, setGroup] = useState(initial?.group || '')
  const [mode, setMode] = useState(initial?.mode === 'practice' ? 'test' : initial?.mode || 'assignment'),
    [policy, setPolicy] = useState(initial?.feedback_policy || 'auto'),
    [due, setDue] = useState(
      initial?.due_at
        ? new Date(initial.due_at * 1000 - new Date().getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
        : ''
    )
  const [duration, setDuration] = useState(String(initial?.duration_minutes ?? 30))
  const [questions, setQuestions] = useState<Question[]>(initial?.questions || []),
    [classes, setClasses] = useState<string[]>([]),
    [draftId, setDraftId] = useState(initial?.draft_type === 'activity' ? initial.id : ''),
    [preview, setPreview] = useState(false),
    [saved, setSaved] = useState('')
  const [courseware, setCourseware] = useState(initial?.source_courseware_id || ''),
    [resource, setResource] = useState(initial?.resource_id || ''),
    [images, setImages] = useState<{ name: string; src: string }[]>(initial?.images || []),
    [wareList, setWareList] = useState<{ id: string; title: string }[]>([])
  const [bank, setBank] = useState<
    {
      id: number
      question: string
      correct_answer: string
      explanation: string
      options: Record<string, string>
      question_type: string
      metadata?: Partial<Question> & { auto_grade?: boolean }
    }[]
  >([])
  const [materialId, setMaterialId] = useState(
      initial?.draft_type === 'material' ? initial.id : ''
    ),
    [previewHtml, setPreviewHtml] = useState(false)
  const saveMaterial = async () => {
    const r = await request<Resource & { html?: string }>(
      `/courses/${course.id}/resources`,
      'POST',
      {
        ...(materialId ? { id: materialId } : {}),
        title,
        body,
        group,
        images,
        ...(courseware ? { courseware_id: courseware } : {}),
      }
    )
    setMaterialId(r.id)
    setPreviewHtml(!!r.html)
    return r
  }
  const addQuestion = () =>
    setQuestions(q => [
      ...q,
      {
        id: crypto.randomUUID(),
        prompt: '',
        kind: 'single',
        options: { A: '', B: '' },
        answer: 'A',
        points: 5,
        knowledge: '',
        explanation: '',
        tolerance: '0',
        provenance: 'teacher_authored',
      },
    ])
  const update = (index: number, patch: Partial<Question>) =>
    setQuestions(q => q.map((v, i) => (i === index ? { ...v, ...patch } : v)))
  const activity = () => ({
    ...(draftId ? { id: draftId } : {}),
    title,
    body,
    group,
    questions,
    mode,
    due_at: due ? new Date(due).getTime() / 1000 : null,
    ...(mode === 'test' ? { duration_minutes: Number(duration) } : {}),
    ...(policy === 'auto' ? {} : { feedback_policy: policy }),
    ...(resource ? { resource_id: resource } : {}),
    class_ids: classes,
  })
  const save = async () => {
    if (kind === 'activity') {
      const result = await request<Resource>(`/courses/${course.id}/activities`, 'POST', activity())
      setDraftId(result.id)
    } else {
      await saveMaterial()
    }
    setSaved('已保存到课程备课区，学生尚不可见。')
  }
  const publish = () =>
    void action.run(async () => {
      if (!classes.length) throw new Error('请至少选择一个教学班')
      if (kind === 'activity' && mode === 'assignment' && !due) throw new Error('请设置作业截止时间')
      if (!confirm('确认将预览内容发布给所选班级？已发布题目不会随草稿修改。')) return
      if (kind === 'activity')
        await request(`/courses/${course.id}/activities/publish`, 'POST', activity())
      else {
        const r = await saveMaterial()
        await request(`/courses/${course.id}/releases`, 'POST', {
          resource_id: r.id,
          class_ids: classes,
        })
      }
      window.location.assign(`/teaching/classes/${classes[0]}`)
    })
  return (
    <Shell
      title="准备教学内容"
      back={`/teaching/courses/${course.id}`}
      subtitle={`${course.name} · 保存草稿后仍然只有你能看到`}
    >
      <Message error={action.error} />
      {saved && (
        <p role="status" className="teach-success">
          {saved}
        </p>
      )}
      <nav className="teach-tabs">
        <button
          aria-pressed={kind === 'material'}
          onClick={() => {
            setKind('material')
            setPreview(false)
          }}
        >
          学习材料
        </button>
        <button
          aria-pressed={kind === 'activity'}
          onClick={() => {
            setKind('activity')
            setPreview(false)
          }}
        >
          测试 / 作业
        </button>
      </nav>
      {!preview ? (
        <>
          <section className="teach-panel">
            <label>
              标题
              <input
                required
                maxLength={200}
                value={title}
                onChange={e => setTitle(e.target.value)}
              />
            </label>
            <label>
              内容分组
              <select value={group} onChange={e => setGroup(e.target.value)}>
                <option value="">未分组</option>
                {course.groups.map(g => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
            <label>
              学习说明（支持 Markdown 与数学公式）
              <textarea value={body} onChange={e => setBody(e.target.value)} rows={5} />
            </label>
            {kind === 'material' ? (
              <>
                <button
                  onClick={() =>
                    void action.run(async () => {
                      const res = await apiFetch('/api/v1/courseware/list')
                      if (!res.ok) throw new Error('无法读取个人课件')
                      const result = await res.json()
                      setWareList(result.items)
                    })
                  }
                >
                  从我的课件库选择
                </button>
                <label>
                  附带交互课件
                  <select value={courseware} onChange={e => setCourseware(e.target.value)}>
                    <option value="">不附带课件</option>
                    {courseware && !wareList.some(w => w.id === courseware) && (
                      <option value={courseware}>已选原课件</option>
                    )}
                    {wareList.map(w => (
                      <option key={w.id} value={w.id}>
                        {w.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  添加配图（PNG/JPEG/WebP，单张不超过500KB）
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={e => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      void action.run(async () => {
                        if (f.size > 500000 || images.length >= 8)
                          throw new Error('最多8张图，单张不超过500KB')
                        const src = await new Promise<string>((resolve, reject) => {
                          const reader = new FileReader()
                          reader.onload = () => resolve(String(reader.result))
                          reader.onerror = reject
                          reader.readAsDataURL(f)
                        })
                        setImages(v => [...v, { name: f.name, src }])
                      })
                    }}
                  />
                </label>
                {images.map((img, i) => (
                  <div className="teach-row" key={i}>
                    <span>{img.name}</span>
                    <button onClick={() => setImages(v => v.filter((_, n) => n !== i))}>
                      移除图片
                    </button>
                  </div>
                ))}
              </>
            ) : (
              <>
                <div className="teach-grid">
                  <label>
                    用途
                    <select value={mode} onChange={e => setMode(e.target.value)}>
                      <option value="assignment">作业 · 一次正式提交</option>
                      <option value="test">测试 · 开始后计时</option>
                    </select>
                  </label>
                  <label>
                    {mode === 'test' ? '统一结束时间（可不填）' : '作业截止时间'}
                    <input
                      type="datetime-local"
                      value={due}
                      onChange={e => setDue(e.target.value)}
                    />
                  </label>
                </div>
                {mode === 'test' && <label>测试时长（分钟）
                  <input type="number" min={1} max={180} step={1} value={duration} onChange={e => setDuration(e.target.value)} />
                </label>}
                <label>
                  反馈公布
                  <select
                    value={policy}
                    onChange={e => setPolicy(e.target.value)}
                  >
                    <option value="auto">默认：作业截止后公布，无截止时教师公布</option>
                    <option value="immediate">提交后立即公布</option>
                    <option value="manual">教师手动公布</option>
                  </select>
                </label>
                <label>
                  关联学习材料
                  <select value={resource} onChange={e => setResource(e.target.value)}>
                    <option value="">不附带材料</option>
                    {course.resources
                      .filter(r => r.draft_type !== 'activity')
                      .map(r => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                  </select>
                </label>
              </>
            )}
          </section>
          {kind === 'activity' && (
            <section className="teach-panel">
              <h2>题目与评分规则</h2>
              <p className="teach-muted">
                发布前请核对题意和答案。数值填空不自动计算分数或根式表达式，请明确精度和单位。
              </p>
              <div className="teach-actions">
                <button onClick={addQuestion}>添加题目</button>
                <button
                  onClick={() =>
                    void action.run(async () => {
                      const res = await apiFetch('/api/v1/question-notebook/entries?limit=100')
                      if (!res.ok) throw new Error('无法读取个人题库')
                      setBank((await res.json()).items)
                    })
                  }
                >
                  从个人题库选题
                </button>
              </div>
              {bank.length > 0 && (
                <details open className="mt-4">
                  <summary>可选题目（加入后核对题型与答案）</summary>
                  {bank.map(q => (
                    <div key={q.id} className="teach-row">
                      <span>{q.question.slice(0, 90)}</span>
                      <button
                        disabled={
                          q.metadata?.auto_grade === false ||
                          ![
                            'single',
                            'single_choice',
                            'choice',
                            'number',
                            'text',
                            'fill_in_blank',
                          ].includes(q.question_type)
                        }
                        onClick={() => {
                          setQuestions(v => [
                            ...v,
                            {
                              ...q.metadata,
                              id: crypto.randomUUID(),
                              prompt: q.question,
                              kind: Object.keys(q.options || {}).length
                                ? 'single'
                                : q.question_type === 'number'
                                  ? 'number'
                                  : 'text',
                              options: q.options,
                              answer: q.correct_answer,
                              explanation: q.explanation,
                              points: 5,
                              provenance: q.metadata?.provenance || `personal_notebook:${q.id}`,
                            },
                          ])
                          setBank(v => v.filter(x => x.id !== q.id))
                        }}
                      >
                        {q.metadata?.auto_grade === false ? '仅供备课' : '加入'}
                      </button>
                    </div>
                  ))}
                </details>
              )}
              {questions.map((q, i) => (
                <div className="teach-question" key={q.id}>
                  <div className="teach-actions">
                    <h3>第 {i + 1} 题</h3>
                    <button onClick={() => setQuestions(v => v.filter((_, n) => n !== i))}>
                      删除题目
                    </button>
                  </div>
                  <label>
                    题干
                    <textarea
                      value={q.prompt}
                      onChange={e => update(i, { prompt: e.target.value })}
                    />
                  </label>
                  <div className="teach-grid">
                    <label>
                      题型
                      <select
                        value={q.kind}
                        onChange={e =>
                          update(i, {
                            kind: e.target.value as Question['kind'],
                            answer: e.target.value === 'single' ? 'A' : '',
                            options: e.target.value === 'single' ? { A: '', B: '' } : undefined,
                          })
                        }
                      >
                        <option value="single">单选</option>
                        <option value="number">数值填空</option>
                        <option value="text">文本填空</option>
                      </select>
                    </label>
                    <label>
                      分值
                      <input
                        type="number"
                        min="0.01"
                        max="1000"
                        step="0.01"
                        value={q.points}
                        onChange={e => update(i, { points: Number(e.target.value) })}
                      />
                    </label>
                  </div>
                  {q.kind === 'single' && (
                    <label>
                      选项（每行“编号:内容”）
                      <textarea
                        value={Object.entries(q.options || {})
                          .map(([k, v]) => `${k}:${v}`)
                          .join('\n')}
                        onChange={e =>
                          update(i, {
                            options: Object.fromEntries(
                              e.target.value.split('\n').map(line => {
                                const n = line.indexOf(':')
                                return n < 0 ? [line, ''] : [line.slice(0, n), line.slice(n + 1)]
                              })
                            ),
                          })
                        }
                      />
                    </label>
                  )}
                  <label>
                    {q.kind === 'text' ? '可接受答案（用 | 分隔）' : '标准答案'}
                    <input
                      value={Array.isArray(q.answer) ? q.answer.join('|') : q.answer || ''}
                      onChange={e =>
                        update(i, {
                          answer: q.kind === 'text' ? e.target.value.split('|') : e.target.value,
                        })
                      }
                    />
                    {q.kind === 'text' && <small>多个可接受答案使用 | 分隔。</small>}
                  </label>
                  {q.kind === 'number' && (
                    <label>
                      绝对误差
                      <input
                        value={q.tolerance || '0'}
                        onChange={e => update(i, { tolerance: e.target.value })}
                      />
                    </label>
                  )}
                  <label>
                    知识点
                    <input
                      value={q.knowledge || ''}
                      onChange={e => update(i, { knowledge: e.target.value })}
                    />
                  </label>
                  <label>
                    解析
                    <textarea
                      value={q.explanation || ''}
                      onChange={e => update(i, { explanation: e.target.value })}
                    />
                  </label>
                </div>
              ))}
            </section>
          )}
        </>
      ) : (
        <section className="teach-panel">
          <h2>学生视角预览：{title || '未命名'}</h2>
          <Text>{body}</Text>
          {images.map((img, i) => (
            <img key={i} className="teach-image" src={img.src} alt={img.name} />
          ))}
          {kind === 'material' && previewHtml && (
            <>
              <p className="teach-muted">
                以下是学生能看到的完整课件，包括课件内自带的讲解和解答。请核对后再发布。
              </p>
              <iframe
                title="发布课件预览"
                sandbox="allow-scripts"
                src={`${teachingBase}/resources/${materialId}/html`}
              />
            </>
          )}
          {kind === 'activity' &&
            resource &&
            (() => {
              const attached = course.resources.find(r => r.id === resource)
              return attached ? (
                <div>
                  <h3>附带学习材料：{attached.title}</h3>
                  <Text>{attached.body || ''}</Text>
                  {attached.images?.map((img, i) => (
                    <img key={i} src={img.src} alt={img.name} className="teach-image" />
                  ))}
                  {attached.source_courseware_id && (
                    <>
                      <p>学生能够查看下方完整课件，包括课件中已有的解答。</p>
                      <iframe
                        title="附带课件预览"
                        sandbox="allow-scripts"
                        src={`${teachingBase}/resources/${resource}/html`}
                      />
                    </>
                  )}
                </div>
              ) : null
            })()}
          {kind === 'activity' &&
            questions.map((q, i) => (
              <div className="teach-question" key={q.id}>
                <h3>
                  第 {i + 1} 题 · {q.points} 分
                </h3>
                <Text>{q.prompt}</Text>
                <Source question={q} />
                {Object.entries(q.options || {}).map(([k, v]) => (
                  <p key={k}>
                    {k}. {v}
                  </p>
                ))}
              </div>
            ))}
        </section>
      )}
      <section className="teach-panel">
        <h2>发布到教学班</h2>
        {course.classes
          .filter(c => !c.archived)
          .map(c => (
            <label key={c.id}>
              <input
                type="checkbox"
                checked={classes.includes(c.id)}
                onChange={e =>
                  setClasses(v => (e.target.checked ? [...v, c.id] : v.filter(x => x !== c.id)))
                }
              />
              {c.name} · {c.term}
            </label>
          ))}
        {!course.classes.some(c => !c.archived) && <p>请先在课程中开设教学班。</p>}
        <div className="teach-actions">
          <button disabled={action.busy} onClick={() => void action.run(save)}>
            保存草稿
          </button>
          <button
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                if (!preview && kind === 'material') await saveMaterial()
                setPreview(!preview)
              })
            }
          >
            {preview ? '返回编辑' : '学生视角预览'}
          </button>
          <button className="primary" disabled={action.busy || !preview} onClick={publish}>
            确认发布
          </button>
        </div>
        <p className="teach-muted mt-3">先预览再发布。发布后独立保存内容版本，各班成绩分别记录。</p>
      </section>
    </Shell>
  )
}

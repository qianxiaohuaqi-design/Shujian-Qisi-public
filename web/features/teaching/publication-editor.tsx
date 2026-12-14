/* eslint-disable @next/next/no-img-element -- Snapshot images are validated embedded bytes. */
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { getNotebookEntry } from '@/lib/notebook-api'
import { request, teachingBase } from './api'
import { Message, Shell, Text, useAction, useData } from './common'
import { publicationPath } from './publications'
import { MaterialPicker, listCourseware, notebookQuestion, paperQuestions, type CoursewareItem } from './publication-resources'
import type { Course, Home, Question, Resource } from './types'

type Prepared = { title: string; body: string; notes: string; courseware_id: string; paper_title: string; questions: Question[]; images: NonNullable<Resource['images']> }
type Draft = Omit<Prepared, 'courseware_id'> & {
  id: string; revision: number; source_courseware_id?: string;
  review_source?: { activity_id: string; course_id: string; class_id: string; knowledge: string }
}
type PublishType = 'material' | 'test' | 'assignment'
type Target = { course_id: string; class_ids: string[]; type: PublishType; group: string; due_at?: number; duration_minutes?: number; feedback_policy?: string; revision: number }
type Preview = Pick<Prepared, 'title' | 'body' | 'images'> & {
  has_html: boolean; questions: Pick<Question, 'id' | 'prompt' | 'points' | 'options'>[];
  feedback_policy?: string; due_at?: number; duration_minutes?: number; targets: { id: string; name: string }[]
}
type Receipt = { id: string; class_id: string; kind: 'material' | 'activity' }
const kinds = { material: '学习任务', test: '测试', assignment: '作业' } as const
const feedback = { immediate: '提交后立即公布', after_due: '截止后公布', manual: '教师手动公布' } as Record<string, string>
const dateLabel = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short',
})

export function PublicationEditorScreen({ id }: { id: string }) {
  const search = useSearchParams()
  const { data: home, error: homeError } = useData<Home>('/me')
  const { data: draft, error: draftError } = useData<Draft>(id !== 'new' && home?.teacher ? `/publication-drafts/${id}` : null)
  if (!home?.teacher || (id !== 'new' && !draft))
    return <Shell title="发布草稿" back={publicationPath} backLabel="发布与记录">
      <Message error={homeError || draftError || (home && !home.teacher ? '请联系管理员开通教师功能' : '')} />
    </Shell>
  return <PublicationEditor key={id} home={home} initial={draft} initialWare={search.get('ware') || ''}
    initialPaper={search.get('paper') || ''} initialQuestion={search.get('question') || ''}
    initialCourse={search.get('course') || draft?.review_source?.course_id || ''}
    initialClass={search.get('class') || draft?.review_source?.class_id || ''}
    startAtSettings={search.get('step') === 'settings'} />
}

function PublicationEditor({ home, initial, initialWare, initialPaper, initialQuestion, initialCourse, initialClass, startAtSettings }: {
  home: Home; initial: Draft | null; initialWare: string; initialPaper: string; initialQuestion: string;
  initialCourse: string; initialClass: string; startAtSettings: boolean
}) {
  const router = useRouter()
  const action = useAction()
  const [draft, setDraft] = useState(initial)
  const [form, setForm] = useState<Prepared>({
    title: initial?.title || '', body: initial?.body || '', notes: initial?.notes || '',
    courseware_id: initial?.source_courseware_id || (!initial ? initialWare : ''),
    paper_title: initial?.paper_title || '', questions: initial?.questions || [], images: initial?.images || [],
  })
  const update = <K extends keyof Prepared>(key: K, value: Prepared[K]) => setForm(current => ({ ...current, [key]: value }))
  const [ware, setWare] = useState<CoursewareItem | null>(null)
  const [picker, pick] = useState<'ware' | 'paper' | 'question' | null>(null)
  const [pending, setPending] = useState(!!(initialPaper || initialQuestion || (initial && initialWare)))
  const [opening, setOpening] = useState(false)
  const [phase, setPhase] = useState<'edit' | 'settings' | 'preview' | 'done'>(initial && startAtSettings ? 'settings' : 'edit')
  const [saved, setSaved] = useState(!!initial)
  const [courseID, setCourse] = useState(home.courses.some(c => c.id === initialCourse) ? initialCourse : '')
  const { data: course, error: courseError } = useData<Course>(courseID ? `/courses/${courseID}` : null)
  const [selected, setSelected] = useState<string[]>(initialClass ? [initialClass] : [])
  const [kind, setKind] = useState<PublishType>('material')
  const [group, setGroup] = useState('')
  const [due, setDue] = useState('')
  const [duration, setDuration] = useState('30')
  const [policy, setPolicy] = useState('')
  const [preview, setPreview] = useState<{ content: Preview; target: Target; requestKey: string } | null>(null)
  const [receipt, setReceipt] = useState<Receipt[]>([])
  const available = course?.classes.filter(c => !c.archived) || []
  const validClasses = available.filter(c => selected.includes(c.id)).map(c => c.id)
  const save = (next: 'edit' | 'settings') => void action.run(async () => {
    const entry = await request<Draft>(draft ? `/publication-drafts/${draft.id}` : '/publication-drafts',
      draft ? 'PUT' : 'POST', { ...form, revision: draft?.revision })
    setDraft(entry)
    setSaved(true)
    if (!draft) {
      setOpening(true)
      const query = new URLSearchParams()
      if (next === 'settings') query.set('step', 'settings')
      if (courseID) query.set('course', courseID)
      if (initialClass) query.set('class', initialClass)
      router.replace(`${publicationPath}/${entry.id}?${query}`)
    } else setPhase(next)
  })
  const previewRelease = () => void action.run(async () => {
    if (!draft || !courseID || !validClasses.length) throw new Error('请选择课程和至少一个可发布班级')
    const target: Target = {
      course_id: courseID, class_ids: validClasses, type: kind, group, revision: draft.revision,
      ...(kind !== 'material' && due ? { due_at: Date.parse(`${due}:00+08:00`) / 1000 } : {}),
      ...(kind === 'test' ? { duration_minutes: Number(duration) } : {}),
      ...(kind !== 'material' && policy && (policy !== 'after_due' || due) ? { feedback_policy: policy } : {}),
    }
    const content = await request<Preview>(`/publication-drafts/${draft.id}/preview`, 'POST', target)
    setPreview({ content, target, requestKey: crypto.randomUUID() })
    setPhase('preview')
  })
  const publish = () => void action.run(async () => {
    if (!draft || !preview) return
    const result = await request<Receipt[]>(`/publication-drafts/${draft.id}/publish`, 'POST', {
      ...preview.target, request_key: preview.requestKey,
    })
    setReceipt(result)
    setPhase('done')
  })
  const addPaper = async (paperId: string) => {
    if (form.questions.length && !window.confirm('选用整卷会替换草稿中已选的题目。确认替换？')) return
    const paper = await paperQuestions(paperId)
    setForm(curr => ({ ...curr, title: curr.title || paper.title, paper_title: paper.title, questions: paper.questions }))
    setSaved(false)
    pick(null)
  }
  const addQuestion = (question: Question) => {
    if (form.paper_title && !window.confirm('选用单题会替换草稿中的整份试卷。确认替换？')) return
    setForm(curr => curr.paper_title ? { ...curr, paper_title: '', questions: [question] } :
      curr.questions.some(item => item.id === question.id) ? curr :
        { ...curr, questions: [...curr.questions, question] })
    setSaved(false)
  }
  const addImage = (file: File) => void action.run(async () => {
    if (file.size > 500000 || form.images.length >= 8) throw new Error('最多添加8张图，单张不超过500KB')
    const src = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('无法读取配图'))
      reader.readAsDataURL(file)
    })
    update('images', [...form.images, { name: file.name, src }])
    setSaved(false)
  })

  if (opening) return <Shell title="发布草稿" back={publicationPath} backLabel="发布与记录">
    <p role="status">正在打开已保存的草稿…</p>
  </Shell>
  const title = phase === 'edit' ? '编辑发布草稿' : phase === 'settings' ? '发布设置' : phase === 'preview' ? '学生视角预览' : '已发布'
  return <Shell title={title} subtitle={phase !== 'edit' ? draft?.title : undefined}
    back={publicationPath} backLabel="发布与记录">
    <Message error={action.error || courseError} />
    {phase === 'edit' && <>
      {draft?.review_source && <p className="teach-muted mb-4">
        来自 <Link className="underline" href={`/teaching/activities/${draft.review_source.activity_id}`}>原活动的学情报告</Link>
      </p>}
      {pending && <div className="teach-panel teach-actions">
        <button type="button" disabled={action.busy} onClick={() => void action.run(async () => {
          if (initialPaper) await addPaper(initialPaper)
          else if (initialQuestion) {
            const question = notebookQuestion(await getNotebookEntry(Number(initialQuestion)))
            if (!question) throw new Error('这道题需要人工评阅，当前在线发布仅支持可自动评分的题目')
            addQuestion(question)
          } else {
            const item = (await listCourseware()).find(item => item.id === initialWare)
            if (!item) throw new Error('个人课件不存在，请重新选择')
            if (form.courseware_id && form.courseware_id !== item.id &&
              !window.confirm('此课件会替换草稿中的课件。确认替换？')) return
            update('courseware_id', item.id)
            setWare(item)
            setSaved(false)
          }
          setPending(false)
        })}>加入所选{initialPaper ? '试卷' : initialQuestion ? '题目' : '课件'}</button>
        <button type="button" onClick={() => setPending(false)}>取消加入</button>
      </div>}
      <form onChange={() => setSaved(false)} onSubmit={event => { event.preventDefault(); save('settings') }}>
        <fieldset className="teach-editor-grid" disabled={action.busy}>
          <section className="teach-panel">
            <h2>发布内容</h2>
            <label>标题<input value={form.title} required maxLength={200} onChange={e => update('title', e.target.value)} /></label>
            <label>学生学习说明（支持 Markdown 与数学公式）
              <textarea value={form.body} rows={6} maxLength={100000} onChange={e => update('body', e.target.value)} />
            </label>
            <label>教师备注 <small className="teach-muted">仅教师可见</small>
              <textarea value={form.notes} rows={3} maxLength={20000} onChange={e => update('notes', e.target.value)} />
            </label>
            <label>添加配图（PNG/JPEG/WebP）<input type="file" accept="image/png,image/jpeg,image/webp"
              onChange={e => { const file = e.target.files?.[0]; if (file) addImage(file); e.target.value = '' }} /></label>
            {form.images.map((img, index) => <div className="teach-row" key={index}>
              <span>{img.name}</span><button type="button" onClick={() => update('images', form.images.filter((_, n) => n !== index))}>移除图片</button>
            </div>)}
          </section>
          <section className="teach-panel">
            <h2>学生材料</h2>
            <div className="teach-row">
              <strong>交互课件</strong><button type="button" onClick={() => pick('ware')}>{form.courseware_id ? '更换交互课件' : '选择交互课件'}</button>
            </div>
            {form.courseware_id && <div className="teach-row">
              <span>{ware?.title || '已选课件'}</span>
              <button type="button" onClick={() => { update('courseware_id', ''); setWare(null); setSaved(false) }}>移除课件</button>
            </div>}
            <div className="teach-row">
              <strong>试卷与题目</strong><div className="teach-actions">
                <button type="button" onClick={() => pick('paper')}>选择试卷</button>
                <button type="button" onClick={() => pick('question')}>选择单题</button>
              </div>
            </div>
            {form.paper_title && <p className="teach-muted">{form.paper_title} · 整卷</p>}
            {form.questions.map(question => <div className="teach-row" key={question.id}>
              <Text>{question.prompt}</Text>
              {!form.paper_title && <button type="button" onClick={() => { update('questions', form.questions.filter(q => q.id !== question.id)); setSaved(false) }}>移除此题</button>}
            </div>)}
            {form.paper_title && <button type="button" onClick={() => {
              setForm(curr => ({ ...curr, paper_title: '', questions: [] }))
              setSaved(false)
            }}>移除试卷</button>}
          </section>
        </fieldset>
        <div className="teach-actions justify-end">
          {saved && <p role="status" className="teach-muted">草稿已保存 · 仅教师可见</p>}
          <button type="button" disabled={action.busy} onClick={() => save('edit')}>保存草稿</button>
          <button className="primary" disabled={action.busy}>设置发布对象</button>
        </div>
      </form>
      {picker && <MaterialPicker key={picker} kind={picker} close={() => pick(null)}
        selectedQuestions={form.paper_title ? [] : form.questions.map(question => question.id)}
        selectWare={item => { update('courseware_id', item.id); setWare(item); setSaved(false); pick(null) }}
        selectQuestion={addQuestion} selectPaper={addPaper} />}
    </>}
    {phase === 'settings' && <form className="teach-panel" onSubmit={e => { e.preventDefault(); previewRelease() }}>
      <fieldset disabled={action.busy}>
        <legend className="font-semibold">发布类型</legend>
        <div className="teach-tabs">{Object.entries(kinds).map(([type, label]) => <label key={type} className="teach-check">
          <input type="radio" name="publication-type" checked={kind === type} onChange={() => setKind(type as PublishType)} />{label}
        </label>)}</div>
        <p className="teach-muted">{kind === 'material' ? '学生阅读说明、配图和课件。' : kind === 'test' ? '学生开始后计时，到时按已保存答案交卷。' : '学生可在截止前保存草稿、退出并继续。'}</p>
        {kind === 'material' && !!draft?.questions.length && <p className="teach-muted">
          草稿中的 {draft.questions.length} 道题继续保留在草稿里。选择测试或作业可把题目一并发布。
        </p>}
        <label>目标课程<select value={courseID} onChange={e => { setCourse(e.target.value); setSelected([]); setGroup('') }} required>
          <option value="">请选择课程</option>
          {home.courses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <fieldset className="mt-4">
          <legend className="font-semibold">目标教学班</legend>
          {courseID && !course && !courseError && <p role="status" className="teach-muted">正在读取可发布班级…</p>}
          {available.length > 0 && <label className="teach-check">
            <input type="checkbox" checked={validClasses.length === available.length}
              ref={node => { if (node) node.indeterminate = validClasses.length > 0 && validClasses.length < available.length }}
              onChange={e => setSelected(e.target.checked ? available.map(cls => cls.id) : [])} />全选 {available.length} 个可发布班级
          </label>}
          {course?.classes.map(cls => <label key={cls.id} className="teach-check">
            <input type="checkbox" checked={validClasses.includes(cls.id)} disabled={cls.archived}
              onChange={e => setSelected(e.target.checked ? [...validClasses, cls.id] : validClasses.filter(key => key !== cls.id))} />
            {cls.name}{cls.archived ? '（已归档）' : ` · ${cls.term || '未设学期'}`}
          </label>)}
          {course && !available.length && <Link href={`/teaching/courses/${course.id}`}>当前没有可发布班级，前往开班</Link>}
        </fieldset>
        {!!course?.groups.length && <label>内容分组<select value={group} onChange={e => setGroup(e.target.value)}>
          <option value="">未分组</option>{course.groups.map(name => <option key={name}>{name}</option>)}
        </select></label>}
        {kind === 'test' && <label>测试时长（分钟）<input type="number" value={duration} min={1} max={180} step={1} required onChange={e => setDuration(e.target.value)} /></label>}
        {kind !== 'material' && <label>{kind === 'test' ? '统一结束时间（选填，北京时间）' : '作业截止时间（北京时间）'}<input type="datetime-local" required={kind === 'assignment'} value={due} onChange={e => setDue(e.target.value)} /></label>}
        {kind !== 'material' && <label>解答反馈时机<select value={policy} onChange={e => setPolicy(e.target.value)}>
          <option value="">默认（有截止时间时截止后公布，否则教师公布）</option>
          {Object.entries(feedback).filter(([value]) => value !== 'after_due' || due).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
        <div className="teach-actions mt-4">
          <button type="button" onClick={() => setPhase('edit')}>返回草稿</button>
          <button className="primary" disabled={!course || !validClasses.length}>学生视角预览</button>
        </div>
      </fieldset>
    </form>}
    {phase === 'preview' && preview && draft && <div className="teach-editor-grid">
      <section className="teach-panel">
        <h2>{preview.content.title}</h2>
        <Text>{preview.content.body}</Text>
        {preview.content.images.map((img, index) => <img className="teach-image" src={img.src} key={index} alt={img.name} />)}
        {preview.content.has_html && <iframe title="交互课件" sandbox="allow-scripts" referrerPolicy="no-referrer"
          src={`${teachingBase}/publication-drafts/${draft.id}/html?revision=${draft.revision}`} />}
        {preview.content.questions.map((question, index) => <div key={question.id} className="teach-question">
          <h3>第 {index + 1} 题 · {question.points} 分</h3><Text>{question.prompt}</Text>
          {Object.entries(question.options || {}).map(([key, option]) => <p key={key}>{key}. {option}</p>)}
        </div>)}
      </section>
      <section className="teach-panel">
        <h2>确认发布</h2>
        <p>{kinds[preview.target.type]} · {course?.name}</p>
        <p>{preview.content.targets.map(t => t.name).join('、')}</p>
        {preview.content.duration_minutes && <p>测试时长 {preview.content.duration_minutes} 分钟</p>}
        {preview.target.type !== 'material' && <p>
          {preview.content.due_at ? `${dateLabel.format(preview.content.due_at * 1000)}（北京时间）` : '无截止时间'}
          {' · '}{feedback[preview.content.feedback_policy || '']}
        </p>}
        <p className="teach-muted">各班单独保存这次发布版本和作答记录。</p>
        <div className="teach-actions mt-4">
          <button type="button" disabled={action.busy} onClick={() => setPhase('settings')}>返回发布设置</button>
          <button type="button" className="primary" disabled={action.busy} onClick={publish}>确认发布到 {preview.content.targets.length} 个班级</button>
        </div>
      </section>
    </div>}
    {phase === 'done' && <section className="teach-panel">
      {receipt.map(row => <div className="teach-row" key={row.id}>
        <strong>{preview?.content.targets.find(t => t.id === row.class_id)?.name}</strong>
        <Link className="teach-button" href={`/teaching/${row.kind === 'activity' ? 'activities' : 'releases'}/${row.id}`}>查看发布版本</Link>
      </div>)}
      <Link className="teach-button primary" href={`${publicationPath}?view=history&course=${courseID}`}>查看课程发布记录</Link>
    </section>}
  </Shell>
}

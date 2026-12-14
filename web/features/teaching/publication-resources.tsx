'use client'

import { useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api'
import { listNotebookEntries, type NotebookEntry, type NotebookEntryListResponse, type QuestionPaperPreview } from '@/lib/notebook-api'
import { Message, Text, useAction } from './common'
import { request } from './api'
import type { Question } from './types'

export interface CoursewareItem { id: string; title: string; html_filename: string }
export interface SavedPaper { id: string; title: string }
const pageSize = 30

export function useNotebookSearch(query: string, enabled: boolean) {
  const search = query.trim()
  const [page, setPage] = useState({ search: '', offset: 0 })
  const [requestNumber, setRequestNumber] = useState(0)
  const offset = page.search === search ? page.offset : 0
  const key = JSON.stringify([search, offset, requestNumber])
  const [result, setResult] = useState<{ key: string; data?: NotebookEntryListResponse; error?: string }>()
  useEffect(() => {
    if (!enabled) return
    let active = true
    const timer = window.setTimeout(() => {
      listNotebookEntries({ search, limit: pageSize, offset }).then(
        data => { if (active) setResult({ key, data }) },
        error => { if (active) setResult({ key, error: error.message }) },
      )
    }, search ? 200 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [enabled, search, offset, key])
  const current = result?.key === key ? result : null
  return {
    items: current?.data?.items || [],
    loading: enabled && !current,
    error: current?.error || '',
    retry: () => setRequestNumber(n => n + 1),
    pagination: current?.data && current.data.total > pageSize && <div className="teach-actions mt-4">
      <button type="button" disabled={offset === 0} onClick={() => setPage({ search, offset: offset - pageSize })}>上一页</button>
      <span className="teach-muted">共 {current.data.total} 题</span>
      <button type="button" disabled={offset + pageSize >= current.data.total} onClick={() => setPage({ search, offset: offset + pageSize })}>下一页</button>
    </div>,
  }
}

export async function listCourseware() {
  const res = await apiFetch('/api/v1/courseware/list')
  if (!res.ok) throw new Error('无法读取个人课件')
  return (await res.json() as { items: CoursewareItem[] }).items
}

export function notebookQuestion(entry: NotebookEntry): Question | null {
  const { question_type: type, options, metadata } = entry
  if (metadata?.auto_grade === false || !['single', 'single_choice', 'choice', 'number', 'text', 'fill_in_blank'].includes(type))
    return null
  const kind = Object.keys(options || {}).length ? 'single' : type === 'number' ? 'number' : 'text'
  const points = Number(metadata?.score)
  const provenance = typeof metadata?.provenance === 'string' ? metadata.provenance : `personal_notebook:${entry.id}`
  return {
    id: `notebook-${entry.id}`, kind, prompt: entry.question,
    ...(kind === 'single' ? { options } : {}),
    answer: entry.correct_answer, explanation: entry.explanation || '',
    points: points > 0 && points <= 1000 ? points : 5,
    knowledge: typeof metadata?.knowledge_point === 'string' ? metadata.knowledge_point : '',
    provenance,
    ...(typeof metadata?.source_url === 'string' ? { source_url: metadata.source_url } : {}),
    ...(typeof metadata?.source_question === 'string' ? { source_question: metadata.source_question } : {}),
    ...(typeof metadata?.attribution === 'string' ? { attribution: metadata.attribution } : {}),
    ...(typeof metadata?.license === 'string' ? { license: metadata.license } : {}),
    ...(typeof metadata?.synthetic === 'boolean' ? { synthetic: metadata.synthetic } : {}),
    ...(typeof metadata?.tolerance === 'string' ? { tolerance: metadata.tolerance } : {}),
  }
}

export async function paperQuestions(id: string) {
  const paper = await request<QuestionPaperPreview>(`/papers/${encodeURIComponent(id)}`)
  return { title: paper.title, questions: paper.items.map(entry => {
    const q = notebookQuestion(entry)
    if (!q) throw new Error('此试卷包含需要教师评阅的题目，当前在线发布仅支持可自动评分的题目。')
    return q
  }) }
}

export function CoursewareFrame({ filename, title }: { filename: string; title: string }) {
  return <iframe title={title} sandbox="allow-scripts" referrerPolicy="no-referrer"
    src={`/api/v1/courseware/files/${encodeURIComponent(filename)}`} />
}

export function MaterialPicker({
  kind, selectedQuestions, selectWare, selectQuestion, selectPaper, close,
}: {
  kind: 'ware' | 'question' | 'paper'
  selectedQuestions: string[]
  selectWare: (item: CoursewareItem) => void
  selectQuestion: (question: Question) => void
  selectPaper: (id: string) => Promise<void>
  close: () => void
}) {
  const [query, setQuery] = useState('')
  const [ware, setWare] = useState<CoursewareItem[]>([])
  const bank = useNotebookSearch(query, kind === 'question')
  const [papers, setPapers] = useState<SavedPaper[]>([])
  const [preview, setPreview] = useState<CoursewareItem | null>(null)
  const [reload, setReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const action = useAction()
  useEffect(() => {
    if (kind === 'question') return
    let active = true
    const load = async () => {
      try {
        if (kind === 'ware') {
          const items = await listCourseware()
          if (active) setWare(items)
        } else {
          const items = await request<SavedPaper[]>('/papers')
          if (active) setPapers(items)
        }
      } catch (e) {
        if (active) setLoadError((e as Error).message)
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [kind, reload])
  const matches = (title: string) => title.toLowerCase().includes(query.trim().toLowerCase())
  const results = kind === 'ware' ? ware.filter(item => matches(item.title))
    : kind === 'paper' ? papers.filter(item => matches(item.title))
      : bank.items
  const fetching = kind === 'question' ? bank.loading : loading
  return <section className="teach-panel" aria-label="选用学生材料">
    <div className="teach-actions justify-between">
      <h2>{kind === 'ware' ? '选择交互课件' : kind === 'paper' ? '选择保存的试卷' : '从个人题库选题'}</h2>
      <button type="button" onClick={close}>关闭选择器</button>
    </div>
    <label>搜索资源<input type="search" maxLength={200} value={query} onChange={event => setQuery(event.target.value)} /></label>
    <Message error={loadError || bank.error || action.error} />
    {loadError && <button type="button" onClick={() => { setLoading(true); setLoadError(''); setReload(n => n + 1) }}>重新读取</button>}
    {bank.error && <button type="button" onClick={bank.retry}>重新读取题库</button>}
    {fetching && <p role="status">正在读取资源…</p>}
    {!fetching && !loadError && !bank.error && !results.length && <p className="teach-muted">{query ? '没有匹配的资源。' : '当前资料库为空。'}</p>}
    {kind === 'ware' && ware.filter(item => matches(item.title)).map(item => <div className="teach-row" key={item.id}>
      <span>{item.title}</span>
      <div className="teach-actions">
        <button type="button" onClick={() => setPreview(item)}>预览</button>
        <button type="button" onClick={() => selectWare(item)}>选用课件</button>
      </div>
    </div>)}
    {kind === 'paper' && papers.filter(item => matches(item.title)).map(item => <div className="teach-row" key={item.id}>
      <span>{item.title}</span>
      <button type="button" disabled={action.busy} onClick={() => void action.run(() => selectPaper(item.id))}>选用试卷</button>
    </div>)}
    {kind === 'question' && bank.items.map(item => {
      const supported = item.metadata?.auto_grade !== false && ['single', 'single_choice', 'choice', 'number', 'text', 'fill_in_blank'].includes(item.question_type)
      const selected = selectedQuestions.includes(`notebook-${item.id}`)
      return <div className="teach-row" key={item.id}>
        <Text>{item.question}</Text>
        <button type="button" disabled={!supported || selected} onClick={() => {
          const question = notebookQuestion(item)
          if (question) selectQuestion(question)
        }}>{selected ? '已添加' : supported ? '添加此题' : '仅供备课参考'}</button>
      </div>
    })}
    {kind === 'question' && bank.pagination}
    {preview && <CoursewareFrame filename={preview.html_filename} title={preview.title} />}
  </section>
}

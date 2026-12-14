'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { bookApi } from '@/lib/book-api'
import { type NotebookEntry, type QuestionPaperPreview } from '@/lib/notebook-api'
import type { Book } from '@/lib/book-types'
import { useCapabilityAccess } from '@/components/access/CapabilityAccessContext'
import PaperBuilder from '@/components/space/question-bank/PaperBuilder'
import { Message, Shell, Text, useData } from './common'
import { publicationPath, type PublicationWorkspace } from './publications'
import { CoursewareFrame, listCourseware, useNotebookSearch, type CoursewareItem, type SavedPaper } from './publication-resources'

const labels = { ware: '课件', plan: '教案', question: '题库', paper: '试卷' }
type Kind = keyof typeof labels
const path = '/teaching/resources'

export function ResourceLibrary() {
  const search = useSearchParams()
  const requested = search.get('type') || 'ware'
  const kind = Object.hasOwn(labels, requested) ? requested as Kind : 'ware'
  const { data, error } = useData<{ teacher: boolean }>('/access')
  const { has } = useCapabilityAccess()
  return <Shell title="资源库" back={path} backLabel="备课与资料">
    <Message error={error || (data && !data.teacher ? '请联系管理员开通教师功能' : '')} />
    {data?.teacher && <>
      <nav className="teach-tabs" aria-label="资源类型">
        {Object.entries(labels).map(([key, label]) => (
          <Link className="teach-button" aria-current={kind === key ? 'page' : undefined} key={key} href={`${path}?type=${key}`}>{label}</Link>
        ))}
      </nav>
      <LibraryPanel key={kind} kind={kind} item={search.get('item') || ''} canEdit={has('llm')} />
    </>}
  </Shell>
}

function LibraryPanel({ kind, item, canEdit }: { kind: Kind; item: string; canEdit: boolean }) {
  const [ware, setWare] = useState<CoursewareItem[]>([])
  const [books, setBooks] = useState<Book[]>([])
  const [query, setQuery] = useState('')
  const bank = useNotebookSearch(query, kind === 'question')
  const [activeWare, setActiveWare] = useState<CoursewareItem | null>(null)
  const [activePaper, setActivePaper] = useState(item)
  const [selection, setSelection] = useState<{ type: 'ware' | 'question' | 'paper'; id: string; title: string } | null>(null)
  const [building, setBuilding] = useState(false)
  const [picked, setPicked] = useState<number[]>([])
  const [loading, setLoading] = useState(kind === 'ware' || kind === 'plan')
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  const papers = useData<SavedPaper[]>(kind === 'paper' ? '/papers' : null)
  const detail = useData<QuestionPaperPreview>(activePaper ? `/papers/${encodeURIComponent(activePaper)}` : null)
  useEffect(() => {
    let alive = true
    async function load() {
      try {
        if (kind === 'ware') {
          const data = await listCourseware()
          if (alive) setWare(data)
        } else if (kind === 'plan' && canEdit) {
          const { books } = await bookApi.list()
          if (alive) setBooks(books)
        }
      } catch (reason) {
        if (alive) setLoadError((reason as Error).message)
      } finally {
        if (alive) setLoading(false)
      }
    }
    void load()
    return () => { alive = false }
  }, [kind, canEdit, retry])
  const match = (title: string) => title.toLowerCase().includes(query.trim().toLowerCase())
  const selectedWare = ware.filter(card => match(card.title))
  const selectedBooks = books.filter(card => match(card.title))
  const selectedQuestions = bank.items
  const selectedPapers = (papers.data || []).filter(card => match(card.title))
  const cards = ({ ware: selectedWare, plan: selectedBooks, question: selectedQuestions, paper: selectedPapers })[kind]
  const error = loadError || bank.error || papers.error || detail.error
  const fetching = loading || bank.loading || (kind === 'paper' && !papers.data && !papers.error)
  return <>
    <div className="teach-actions justify-between">
      <label>搜索资源<input type="search" maxLength={200} value={query} onChange={e => setQuery(e.target.value)} /></label>
      {canEdit && kind === 'ware' && <Link className="teach-button" href="/courseware">打开可视化课件</Link>}
      {canEdit && kind === 'plan' && <Link className="teach-button" href="/book">打开教案设计</Link>}
      {canEdit && kind === 'question' && <div className="teach-actions">
        <Link className="teach-button" href="/space/questions">打开题库组卷</Link>
        <button disabled={!picked.length} onClick={() => setBuilding(true)}>用所选题目组卷（{picked.length}）</button>
      </div>}
      {canEdit && kind === 'paper' && <Link className="teach-button" href={`${path}?type=question`}>从题库选题组卷</Link>}
    </div>
    <Message error={error} />
    {loadError && <button onClick={() => { setLoading(true); setLoadError(''); setRetry(n => n + 1) }}>重新读取</button>}
    {bank.error && <button onClick={bank.retry}>重新读取题库</button>}
    {papers.error && <button onClick={() => void papers.refresh()}>重新读取试卷</button>}
    {fetching && <p role="status">正在读取资源…</p>}
    {kind === 'plan' && !canEdit ? <p className="teach-muted">请联系管理员开通教案设计所需的模型权限。</p> :
      !fetching && !error && !cards.length &&
      <p className="teach-muted">{query ? '没有匹配的资源。' : '当前资源库为空。'}</p>}
    <section className="teach-panel" aria-label={labels[kind]}>
      {kind === 'ware' && selectedWare.map(card => <div className="teach-row" key={card.id}>
        <strong>{card.title}</strong><div className="teach-actions">
          <button onClick={() => setActiveWare(card)}>预览课件</button>
          <button onClick={() => setSelection({ type: 'ware', id: card.id, title: card.title })}>用于发布</button>
        </div>
      </div>)}
      {kind === 'plan' && canEdit && selectedBooks.map(card => <div className="teach-row" key={card.id}>
        <div><strong>{card.title}</strong><p className="teach-muted">{card.description}</p></div>
        <Link className="teach-button" href={`/book?book=${encodeURIComponent(card.id)}`}>打开教案</Link>
      </div>)}
      {kind === 'question' && selectedQuestions.map(card => <div className="teach-row" key={card.id}>
        {canEdit && <input type="checkbox" aria-label={`选入试卷 ${card.question.slice(0, 80)}`}
          disabled={!picked.includes(card.id) && picked.length >= 100} checked={picked.includes(card.id)}
          onChange={event => setPicked(previous => event.target.checked ? [...previous, card.id] : previous.filter(id => id !== card.id))} />}
        <details><summary>{card.question.slice(0, 100)}</summary><QuestionText entry={card} /></details>
        <button onClick={() => setSelection({ type: 'question', id: String(card.id), title: card.question })}>用于发布</button>
      </div>)}
      {kind === 'paper' && selectedPapers.map(card => <div className="teach-row" key={card.id}>
        <strong>{card.title}</strong><div className="teach-actions">
          <button onClick={() => setActivePaper(card.id)}>预览试卷</button>
          <button onClick={() => setSelection({ type: 'paper', id: card.id, title: card.title })}>用于发布</button>
        </div>
      </div>)}
    </section>
    {kind === 'question' && bank.pagination}
    {selection && <PublicationDestination selection={selection} onClose={() => setSelection(null)} />}
    {activeWare && <section className="teach-panel">
      <div className="teach-actions justify-between"><h2>{activeWare.title}</h2><button onClick={() => setActiveWare(null)}>关闭预览</button></div>
      <CoursewareFrame filename={activeWare.html_filename} title={activeWare.title} />
    </section>}
    {detail.data && <section className="teach-panel">
      <div className="teach-actions justify-between"><h2>{detail.data.title}</h2><button onClick={() => setActivePaper('')}>关闭预览</button></div>
      <p className="teach-muted">{detail.data.summary.question_count} 题 · {detail.data.summary.total_score} 分</p>
      {detail.data.items.map((entry, index) => <div className="teach-question" key={entry.id}><h3>第 {index + 1} 题</h3><QuestionText entry={entry} /></div>)}
    </section>}
    {building && <PaperBuilder entryIds={picked} onClose={() => setBuilding(false)} />}
  </>
}

function PublicationDestination({ selection, onClose }: {
  selection: { type: string; id: string; title: string }; onClose: () => void
}) {
  const { data, error } = useData<PublicationWorkspace>('/publications')
  const [draft, setDraft] = useState('new')
  return <section className="teach-panel" aria-label="加入发布草稿">
    <h2>加入发布草稿</h2>
    <p className="teach-muted">{selection.title}</p>
    <Message error={error} />
    <label>发布草稿<select value={draft} onChange={event => setDraft(event.target.value)}>
      <option value="new">新建发布</option>
      {data?.drafts.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}
    </select></label>
    <div className="teach-actions">
      <button onClick={onClose}>取消</button>
      <Link className="teach-button primary" href={`${publicationPath}/${draft}?${selection.type}=${encodeURIComponent(selection.id)}`}>
        在草稿中选用
      </Link>
    </div>
  </section>
}

function QuestionText({ entry }: { entry: NotebookEntry }) {
  return <>
    <Text>{entry.question}</Text>
    {Object.entries(entry.options || {}).map(([key, value]) => <p key={key}>{key}. {value}</p>)}
    <p className="teach-muted">教师可见答案</p><Text>{entry.correct_answer || ''}</Text>
  </>
}

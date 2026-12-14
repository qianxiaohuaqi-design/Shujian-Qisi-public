'use client'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import { request } from './api'
import './teaching.css'

export function useData<T>(path: string | null) {
  const [loadedPath, setLoadedPath] = useState('')
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState('')
  const refresh = useCallback(async () => {
    if (!path) return
    try {
      const next = await request<T>(path)
      setData(next)
      setLoadedPath(path)
      setError('')
    } catch (e) {
      setError(String((e as Error).message))
    }
  }, [path])
  useEffect(() => {
    if (!path) return
    let active = true
    request<T>(path)
      .then(d => {
        if (active) {
          setData(d)
          setLoadedPath(path)
          setError('')
        }
      })
      .catch(e => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [path])
  return { data: loadedPath === path ? data : null, error, refresh }
}
export function Shell({
  title,
  children,
  back = '/teaching',
  backLabel = '课程与班级',
  actions,
  subtitle,
}: {
  title: string
  children: ReactNode
  back?: string | null
  backLabel?: string
  actions?: ReactNode
  subtitle?: string
}) {
  return (
    <div className="h-full overflow-y-auto">
      <main className="teaching">
        <header>
          {back && <Link href={back}>← {backLabel}</Link>}
          <div className="teach-heading">
            <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
            {actions && <div className="teach-actions">{actions}</div>}
          </div>
        </header>
        {children}
      </main>
    </div>
  )
}
export function Message({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="teach-error">
      {error}
    </p>
  ) : null
}
export function Text({ children, links = true }: { children: string; links?: boolean }) {
  return (
    <div className="teach-prose">
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
        skipHtml
        components={{
          img: () => null,
          a: ({ children, href }) => links
            ? <a href={href} target="_blank" rel="noreferrer">{children}</a>
            : <span>{children}</span>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
export function When({ value }: { value?: number }) {
  return <>{value ? new Date(value * 1000).toLocaleString('zh-CN') : '无截止时间'}</>
}
export function activityLabel(mode?: string) {
  if (mode === 'test') return '测试'
  return mode === 'practice' ? '历史测试' : '作业'
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  return {
    busy,
    error,
    setError,
    run: async (fn: () => Promise<void>) => {
      setBusy(true)
      setError('')
      try {
        await fn()
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setBusy(false)
      }
    },
  }
}

export function Source({ question: q }: { question: import('./types').Question }) {
  return q.source_url && /^https?:\/\//.test(q.source_url) ? (
    <p className="teach-muted">
      {q.provenance === 'adapted_from_exam' ? '考试改编题' : '题源'} ·{' '}
      <a href={q.source_url} target="_blank" rel="noreferrer">
        原题 {q.source_question}
      </a>{' '}
      · {q.attribution} {q.license}
    </p>
  ) : null
}

export function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

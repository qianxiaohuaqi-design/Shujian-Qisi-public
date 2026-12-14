'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { apiFetch, apiUrl } from '@/lib/api'
import { bookApi } from '@/lib/book-api'
import MarkdownRenderer from '@/components/common/MarkdownRenderer'

export function LessonPrint({ bookId }: { bookId: string }) {
  const [text, setText] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <>
      <button
        type="button"
        disabled={busy}
        className="rounded-lg border border-[var(--border)] px-3 py-1 text-xs"
        onClick={async () => {
          setBusy(true)
          setError('')
          try {
            const res = await apiFetch(bookApi.exportUrl(bookId))
            if (!res.ok) throw new Error('读取教案失败，请重试')
            setText(await res.text())
          } catch (err) {
            setError(err instanceof Error ? err.message : '读取失败')
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? '加载中…' : '打印教案'}
      </button>
      {error && <span role="alert">{error}</span>}
      {text !== null &&
        createPortal(
          <div
            data-lesson-print
            role="dialog"
            aria-modal="true"
            aria-label="教案打印预览"
            className="fixed inset-0 z-[100] overflow-y-auto bg-white p-8 text-black"
          >
            <div className="mx-auto max-w-4xl">
              <div data-print-controls className="mb-6 flex flex-wrap items-center gap-4">
                <button type="button" onClick={() => window.print()}>
                  打印 / 保存 PDF
                </button>
                <button type="button" onClick={() => setText(null)}>
                  关闭预览
                </button>
                <p className="text-sm">
                  仅包含已生成内容；互动课件以文字引用保留。请确认公式加载完毕后打印。
                </p>
              </div>
              <MarkdownRenderer content={text} variant="default" />
            </div>
            <style>{`@media print { body > :not([data-lesson-print]) { display: none !important; } [data-lesson-print] { position: static !important; overflow: visible !important; padding: 0 !important; } [data-print-controls] { display: none !important; } body, html { height: auto !important; overflow: visible !important; } }`}</style>
          </div>,
          document.body
        )}
    </>
  )
}

interface CoursewareSummary {
  id: string
  title: string
  html_filename: string
}

export function CoursewareReference({ id }: { id: string }) {
  const [item, setItem] = useState<CoursewareSummary | null>(null)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    apiFetch(apiUrl(`/api/v1/courseware/${encodeURIComponent(id)}`), { signal: controller.signal })
      .then(async res => {
        if (!res.ok) throw new Error('关联课件已删除或暂时不可用')
        const data = await res.json()
        if (!data.html_content) throw new Error('关联课件的 HTML 文件不可用')
        setItem(data)
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.message)
      })
    return () => controller.abort()
  }, [id])
  if (!item) return <p role="status">{error || '正在加载关联课件…'}</p>
  const url = apiUrl(`/api/v1/courseware/files/${encodeURIComponent(item.html_filename)}`)
  return (
    <div className="space-y-3 rounded-xl border border-[var(--border)] p-4">
      <div className="flex flex-wrap items-center gap-3">
        <strong className="flex-1">{item.title}</strong>
        <button
          type="button"
          onClick={() => setPreview(!preview)}
          className="text-sm text-[var(--primary)]"
        >
          {preview ? '收起预览' : '预览课件'}
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-[var(--primary)]"
        >
          新窗口打开
        </a>
      </div>
      {preview && (
        <iframe
          title={item.title}
          src={url}
          sandbox="allow-scripts"
          className="h-[520px] w-full rounded-lg border border-[var(--border)]"
        />
      )}
    </div>
  )
}

export default function LessonCourseware({
  bookId,
  pageId,
  onLink,
}: {
  bookId: string
  pageId: string
  onLink: (id: string) => Promise<void>
}) {
  const [items, setItems] = useState<CoursewareSummary[]>([])
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const refresh = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await apiFetch(apiUrl('/api/v1/courseware/list'))
      if (!res.ok) throw new Error('课件库加载失败，请重试')
      const data = await res.json()
      setItems(data.items || [])
      setSelected('')
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setBusy(false)
    }
  }
  return (
    <details
      className="border-b border-[var(--border)] px-8 py-3 text-sm"
      onToggle={event => {
        if (event.currentTarget.open) void refresh()
      }}
    >
      <summary className="cursor-pointer font-medium">关联教学课件</summary>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <select
          aria-label="选择课件"
          value={selected}
          onChange={e => setSelected(e.target.value)}
          disabled={busy}
          className="max-w-full rounded-lg border border-[var(--border)] bg-[var(--background)] p-2"
        >
          <option value="">{items.length ? '请选择已有课件' : '课件库暂无课件'}</option>
          {items.map(item => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy || !selected}
          onClick={async () => {
            setBusy(true)
            setError('')
            try {
              await onLink(selected)
              setSelected('')
            } catch (err) {
              setError(err instanceof Error ? err.message : '关联失败')
            } finally {
              setBusy(false)
            }
          }}
          className="text-[var(--primary)] disabled:opacity-40"
        >
          {busy ? '处理中…' : '添加到本节'}
        </button>
        <button type="button" disabled={busy} onClick={() => void refresh()}>
          刷新列表
        </button>
        <a
          href={`/courseware?book=${encodeURIComponent(bookId)}&page=${encodeURIComponent(pageId)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--primary)]"
        >
          生成新课件并关联
        </a>
      </div>
      <p className="mt-2 text-xs text-[var(--muted-foreground)]">
        复用课件库中的生成或导入课件；移除本节引用不会删除原课件。
      </p>
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}
    </details>
  )
}

'use client'
import { Suspense } from 'react'
import { useParams } from 'next/navigation'
import { ComposeScreen } from '@/features/teaching/editor'
function Content() {
  const params = useParams()
  return <ComposeScreen id={String(params.courseId)} />
}
export default function Page() {
  return (
    <Suspense fallback={<p className="p-6">正在读取…</p>}>
      <Content />
    </Suspense>
  )
}

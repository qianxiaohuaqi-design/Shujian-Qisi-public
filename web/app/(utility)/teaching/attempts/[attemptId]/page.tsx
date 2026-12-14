'use client'
import { Suspense } from 'react'
import { useParams } from 'next/navigation'
import { FeedbackScreen } from '@/features/teaching/learning'
function Content() {
  const params = useParams()
  return <FeedbackScreen id={String(params.attemptId)} />
}
export default function Page() {
  return (
    <Suspense fallback={<p className="p-6">正在读取…</p>}>
      <Content />
    </Suspense>
  )
}

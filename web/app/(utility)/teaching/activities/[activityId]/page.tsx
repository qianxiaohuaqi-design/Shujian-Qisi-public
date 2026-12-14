'use client'
import { Suspense } from 'react'
import { useParams } from 'next/navigation'
import { ActivityScreen } from '@/features/teaching/learning'
function Content() {
  const params = useParams()
  return <ActivityScreen id={String(params.activityId)} />
}
export default function Page() {
  return (
    <Suspense fallback={<p className="p-6">正在读取…</p>}>
      <Content />
    </Suspense>
  )
}

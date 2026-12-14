'use client'
import { Suspense } from 'react'
import { useParams } from 'next/navigation'
import { CourseScreen } from '@/features/teaching/workspaces'
function Content() {
  const params = useParams()
  return <CourseScreen id={String(params.courseId)} />
}
export default function Page() {
  return (
    <Suspense fallback={<p className="p-6">正在读取…</p>}>
      <Content />
    </Suspense>
  )
}

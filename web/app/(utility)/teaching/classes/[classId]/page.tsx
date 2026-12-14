'use client'
import { Suspense } from 'react'
import { useParams } from 'next/navigation'
import { ClassScreen } from '@/features/teaching/workspaces'
function Content() {
  const params = useParams()
  return <ClassScreen id={String(params.classId)} />
}
export default function Page() {
  return (
    <Suspense fallback={<p className="p-6">正在读取…</p>}>
      <Content />
    </Suspense>
  )
}

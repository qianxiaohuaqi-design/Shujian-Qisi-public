'use client'
import { Suspense } from 'react'
import { AdminScreen } from '@/features/teaching/workspaces'
function Content() {
  return <AdminScreen />
}
export default function Page() {
  return (
    <Suspense fallback={<p className="p-6">正在读取…</p>}>
      <Content />
    </Suspense>
  )
}

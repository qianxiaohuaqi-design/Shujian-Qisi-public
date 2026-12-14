'use client'
import { Suspense } from 'react'
import { HomeScreen } from '@/features/teaching/workspaces'
function Content() {
  return <HomeScreen initialView="teach" />
}
export default function Page() {
  return (
    <Suspense fallback={<p className="p-6">正在读取…</p>}>
      <Content />
    </Suspense>
  )
}

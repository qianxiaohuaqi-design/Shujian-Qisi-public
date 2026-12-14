'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { COMPETITION_MODE } from '@/lib/competition-mode'
import { useTeachingNavigation } from './navigation-context'

export function TeacherWorkspace({ children }: { children: ReactNode }) {
  const { teacher } = useTeachingNavigation()
  if (!COMPETITION_MODE || teacher === true) return children
  if (teacher === null) return <p className="p-6" role="status">正在确认教师权限…</p>
  return <div className="p-6">
    <h1 className="text-xl font-semibold">此页面供教师使用</h1>
    <Link href="/teaching" className="mt-3 inline-block text-[var(--primary)] underline">返回教学中心</Link>
  </div>
}

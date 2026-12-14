'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { COMPETITION_MODE, COMPETITION_TEACHER_GROUPS } from '@/lib/competition-mode'
import { apiFetch } from '@/lib/api'

type Group = typeof COMPETITION_TEACHER_GROUPS[number]['id']
type Groups = Partial<Record<Group, boolean>>
const NavigationContext = createContext<{
  teacher: boolean | null
  groups: Groups
  setExpanded: (group: Group, expanded: boolean) => void
} | null>(null)

export function TeachingNavigationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const signingIn = pathname === '/login' || pathname === '/register'
  return (
    <NavigationState key={signingIn ? 'auth' : 'app'} pathname={pathname} enabled={COMPETITION_MODE && !signingIn}>
      {children}
    </NavigationState>
  )
}

function NavigationState({ children, pathname, enabled }: {
  children: ReactNode; pathname: string; enabled: boolean
}) {
  const [teacher, setTeacher] = useState<boolean | null>(null)
  const [groups, setGroups] = useState<Groups>({})

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await apiFetch('/api/v1/teaching/access', {
          signal: controller.signal,
          skipAuthRedirect: true,
        })
        if (response.ok) {
          const access = await response.json() as { teacher: boolean }
          if (!controller.signal.aborted) setTeacher(access.teacher)
        }
      } catch {
        // Retain the last resolved menu during navigation or transient failures.
      }
    })()
    return () => controller.abort()
  }, [enabled, pathname])

  return (
    <NavigationContext.Provider value={{
      teacher,
      groups,
      setExpanded: (group, expanded) => setGroups(previous => ({ ...previous, [group]: expanded })),
    }}>
      {children}
    </NavigationContext.Provider>
  )
}

export function useTeachingNavigation() {
  const state = useContext(NavigationContext)
  if (!state) throw new Error('TeachingNavigationProvider is missing')
  return state
}

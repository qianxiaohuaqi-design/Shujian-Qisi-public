'use client'

import { useEffect, useState } from 'react'
import { request } from './api'

export function useTeachingAccess(enabled = true) {
  const [teacher, setTeacher] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let active = true
    request<{ teacher: boolean }>('/access').then(
      data => { if (active) setTeacher(data.teacher) },
      () => { if (active) setTeacher(false) }
    )
    return () => { active = false }
  }, [enabled])
  return enabled && teacher
}

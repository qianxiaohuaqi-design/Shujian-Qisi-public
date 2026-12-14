import type { MasteryEvent } from '@/lib/learning-api'

export interface MasteryLearningProfile {
  missedAttempts: number
  successfulRetries: number
  activeWeaknesses: string[]
  activeErrorCodes: string[]
}

/** Reduce the existing Mastery event stream into the small learner profile the dashboard needs. */
export function summarizeMasteryLearningProfile(
  events: MasteryEvent[],
  objectiveNames: Record<string, string>
): MasteryLearningProfile {
  const missed = new Set<string>()
  const active = new Map<string, boolean>()
  const errorCodes = new Map<string, string>()
  let missedAttempts = 0
  let successfulRetries = 0

  for (const event of [...events].sort((a, b) => a.revision - b.revision)) {
    if (event.event_type !== 'attempt.recorded') continue
    const id = String(event.payload?.knowledge_point_id ?? '').trim()
    if (!id) continue
    const correct = event.payload?.is_correct === true
    if (!correct) {
      missedAttempts += 1
      missed.add(id)
      active.set(id, true)
      const code = String(event.payload?.error_code ?? '').trim()
      if (code) errorCodes.set(id, code)
    } else {
      if (active.get(id) === true) successfulRetries += 1
      active.set(id, false)
      errorCodes.delete(id)
    }
  }

  return {
    missedAttempts,
    successfulRetries,
    activeWeaknesses: [...active.entries()]
      .filter(([, isActive]) => isActive)
      .map(([id]) => objectiveNames[id] || id)
      .slice(0, 4),
    activeErrorCodes: [...errorCodes.values()].slice(0, 4),
  }
}

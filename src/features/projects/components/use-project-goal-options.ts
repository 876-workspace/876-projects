'use client'

import { useEffect, useState } from 'react'
import { goalsClient } from '@/lib/client'

type Choice = { id: string; name: string }
type Options = {
  projectId: string
  goals: Choice[]
  error: string | null
}

export function useProjectGoalOptions(projectId: string | null) {
  const [resolved, setResolved] = useState<Options | null>(null)
  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()
    void goalsClient
      .listOpenForProject(projectId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setResolved(
          result.error
            ? { projectId, goals: [], error: result.error.message }
            : { projectId, goals: result.data, error: null }
        )
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResolved({
            projectId,
            goals: [],
            error: 'Goal options could not be loaded.',
          })
      })
    return () => controller.abort()
  }, [projectId])

  if (!projectId) return { goals: [], error: null, loading: false }
  if (resolved?.projectId !== projectId)
    return { goals: [], error: null, loading: true }
  return { goals: resolved.goals, error: resolved.error, loading: false }
}

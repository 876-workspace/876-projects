import { useEffect, useState } from 'react'

import { timeClient } from '@/lib/client/time'

export type TimerProject = { id: string; name: string }

export type TimerView = {
  startedAt: number
  contextLabel: string | null
} | null

/**
 * Shared timer state: the host component owns only layout; all timer
 * reads and mutations live here so the sidebar and page-header
 * controls can never drift apart.
 */
export function useTimerState(projects: readonly TimerProject[] = []) {
  const [timer, setTimer] = useState<TimerView>(null)
  const [loaded, setLoaded] = useState(false)
  const [projectId, setProjectId] = useState('')
  const effectiveProjectId = projectId || projects[0]?.id || ''

  useEffect(() => {
    let cancelled = false
    timeClient
      .currentTimer()
      .then((result) => {
        if (cancelled) return
        setLoaded(true)
        if (result.error || !result.data) {
          setTimer(null)
          return
        }
        const entry = result.data
        if (!entry || entry.startedAt === null) setTimer(null)
        else
          setTimer({
            startedAt: entry.startedAt,
            contextLabel: entry.contextId ?? entry.parentContextId ?? null,
          })
      })
      .catch(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function start() {
    if (!effectiveProjectId) return
    const result = await timeClient.startTimer({
      projectId: effectiveProjectId,
    })
    if (!result.error && result.data) {
      setTimer({
        startedAt: result.data.started.startedAt ?? Date.now() / 1000,
        contextLabel: result.data.started.contextId ?? effectiveProjectId,
      })
    }
  }

  async function stop() {
    const result = await timeClient.stopTimer()
    if (!result.error) setTimer(null)
  }

  async function discard() {
    const result = await timeClient.discardTimer()
    if (!result.error) setTimer(null)
  }

  return {
    loaded,
    timer,
    projectId: effectiveProjectId,
    setProjectId,
    start,
    stop,
    discard,
  }
}

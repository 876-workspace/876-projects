'use client'

import { TimerControl } from '@876/time-ui/timer-control'
import { useEffect, useState } from 'react'

import { timeClient } from '@/lib/client/time'

export type SidebarTimerProject = { id: string; name: string }

type TimerView = { startedAt: number; contextLabel: string | null } | null

export function SidebarTimer({
  projects = [],
}: {
  projects?: readonly SidebarTimerProject[]
}) {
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

  if (!loaded) return null

  return (
    <div data-sidebar-timer className="space-y-2">
      {timer === null && projects.length > 1 ? (
        <label className="flex items-center gap-2 px-3 text-xs">
          <span className="text-fg-muted">Project</span>
          <select
            aria-label="Timer project"
            value={effectiveProjectId}
            onChange={(event) => setProjectId(event.target.value)}
            className="min-w-0 flex-1 rounded border bg-transparent px-1 py-1"
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <TimerControl
        variant="sidebar"
        timer={
          timer
            ? { startedAt: timer.startedAt, contextLabel: timer.contextLabel }
            : null
        }
        onStart={start}
        onStop={stop}
        onDiscard={discard}
      />
    </div>
  )
}

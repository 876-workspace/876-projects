'use client'

import { TimerControl } from '@/features/time/ui/timer-control'

import { useTimerState, type TimerProject } from './use-timer-state.js'

/**
 * Page-header timer control: a compact start/stop surface for the Time
 * page header. Renders nothing until the current timer state resolves.
 */
export function HeaderTimer({
  projects = [],
}: {
  projects?: readonly TimerProject[]
}) {
  const { loaded, timer, projectId, setProjectId, start, stop, discard } =
    useTimerState(projects)

  if (!loaded) return null

  return (
    <div className="flex min-w-0 items-center gap-2">
      {timer === null && projects.length > 1 ? (
        <label className="text-fg-muted flex min-w-0 items-center gap-2 text-xs">
          Project
          <select
            aria-label="Timer project"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            className="border-line bg-surface text-fg rounded-control h-8 max-w-40 min-w-0 cursor-pointer border px-1.5 text-xs font-medium"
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
        variant="bar"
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

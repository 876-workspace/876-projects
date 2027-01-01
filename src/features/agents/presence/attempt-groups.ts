import { isUntitledName } from './row-status'
import type { PresenceExecution } from './types'

/**
 * What says two workers serve the same task: the same Brief, else the same
 * Run task, else the same descriptive name under the same parent. A relaunch
 * by an orchestrator or `eight76 delegate` keeps one of these even when it is
 * not recorded as a Run attempt. Unnamed workers never group.
 */
export function taskKey(execution: PresenceExecution): string | null {
  const brief = execution.assignment?.brief?.id
  if (brief) return `brief:${brief}`
  const task = execution.assignment?.task?.id
  if (task) return `task:${task}`
  const name = (execution.stableTitle ?? execution.title).trim().toLowerCase()
  if (isUntitledName(name)) return null
  return `name:${execution.parentId ?? ''}:${name}`
}

const byStart = (a: PresenceExecution, b: PresenceExecution) =>
  a.startedAt - b.startedAt || a.id.localeCompare(b.id)

/**
 * One card per task. Within a group of workers serving the same task, an
 * attempt that ended without completing points through `supersededBy` at the
 * next attempt in the same role that started after it ended, and the newest
 * of such a chain carries the earlier ones, oldest first, in
 * `earlierAttempts`. A finished attempt and an
 * attempt still running alongside a newer one keep their own card. The Run
 * counts every later worker on an Issue as an attempt, so a link it recorded is
 * kept only between two agents in the same role with the same work.
 */
export function linkRelaunches(
  executions: PresenceExecution[]
): PresenceExecution[] {
  const groups = new Map<string, PresenceExecution[]>()
  for (const execution of executions) {
    if (execution.parentId === null) continue
    const key = taskKey(execution)
    if (!key) continue
    groups.set(key, [...(groups.get(key) ?? []), execution])
  }
  const supersededBy = new Map<string, string>()
  const byId = new Map(executions.map((execution) => [execution.id, execution]))
  for (const execution of executions) {
    if (!execution.supersededBy) continue
    const next = byId.get(execution.supersededBy)
    const work = taskKey(execution)
    if (next && next.role !== execution.role) continue
    if (next && work && taskKey(next) && taskKey(next) !== work) continue
    supersededBy.set(execution.id, execution.supersededBy)
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const ordered = [...group].sort(byStart)
    ordered.forEach((earlier, index) => {
      if (supersededBy.has(earlier.id)) return
      if (earlier.state !== 'ended' || earlier.outcome === 'completed') return
      if (earlier.finishedAt == null) return
      // A relaunch does the same job and starts once the attempt has ended;
      // a different role on the same task is its own work.
      const next = ordered
        .slice(index + 1)
        .find(
          (later) =>
            later.role === earlier.role &&
            later.startedAt >= earlier.finishedAt!
        )
      if (next) supersededBy.set(earlier.id, next.id)
    })
  }
  if (!supersededBy.size && !executions.some((entry) => entry.supersededBy))
    return executions

  // Follow each chain to the attempt that is still the card.
  const ids = new Set(executions.map((execution) => execution.id))
  const head = (id: string) => {
    const seen = new Set<string>()
    let current = id
    while (supersededBy.has(current) && !seen.has(current)) {
      seen.add(current)
      const next = supersededBy.get(current)!
      if (!ids.has(next)) break
      current = next
    }
    return current
  }
  const earlier = new Map<string, PresenceExecution[]>()
  for (const execution of executions) {
    if (!supersededBy.has(execution.id)) continue
    const owner = head(execution.id)
    if (owner === execution.id) continue
    earlier.set(owner, [...(earlier.get(owner) ?? []), execution])
  }
  const linked = (execution: PresenceExecution): PresenceExecution => ({
    ...execution,
    supersededBy: supersededBy.get(execution.id) ?? null,
  })
  return executions.map((execution) => {
    const next = supersededBy.get(execution.id) ?? null
    const previous = earlier.get(execution.id)
    if (next === (execution.supersededBy ?? null) && !previous) return execution
    return {
      ...linked(execution),
      ...(previous
        ? { earlierAttempts: [...previous].sort(byStart).map(linked) }
        : {}),
    }
  })
}

import type { SessionState } from '@876/projects/agent-session-state'

export const TODO_REMINDER_MS = 15 * 60_000

function currentTitle(
  list: readonly { title: string; status: string }[] | null | undefined
): string | undefined {
  return (
    list?.find((item) => item.status === 'in_progress') ??
    list?.find((item) => item.status === 'pending')
  )?.title
}

/** What one tool use does to the clock, and the reminder it earns, if any. */
export function todoReminder(
  previous: SessionState['todoList'],
  use: { list: { title: string; status: string }[] | null; native?: boolean },
  now: number,
  tasks?: SessionState['tasks']
): { next: NonNullable<SessionState['todoList']>; text: string | null } {
  const uses = Math.min(10, (previous?.uses ?? 0) + 1)
  const native = use.native || previous?.native
  const clock = { uses, ...(native ? { native: true } : {}) }
  if (use.list) {
    if (!use.list.length)
      return { next: { ...clock, at: now, sent: false }, text: null }
    const current = currentTitle(use.list)
    return {
      next: { ...clock, at: now, sent: true, ...(current ? { current } : {}) },
      text: null,
    }
  }
  if (!previous) return { next: { ...clock, at: now, sent: false }, text: null }
  const next =
    previous.uses === uses && previous.native === native
      ? previous
      : { ...previous, ...clock }
  if (
    uses < 10 ||
    now - previous.at < TODO_REMINDER_MS ||
    (previous.remindedAt !== undefined &&
      now - previous.remindedAt < TODO_REMINDER_MS)
  )
    return { next, text: null }
  const minutes = Math.floor((now - previous.at) / 60_000)
  const current = tasks?.length ? currentTitle(tasks) : previous.current
  if (tasks?.length && !current) return { next, text: null }
  const listed = previous.sent || Boolean(tasks?.length)
  return {
    next: { ...next, remindedAt: now },
    text: native
      ? `876: ${current ? `Your list still shows "${current}" after ${minutes} minutes.` : 'Keep a current todo list.'} Use TaskCreate and TaskUpdate (load them if needed), or TodoWrite. Hooks sync the list automatically.`
      : listed && current
        ? `876: your todo list was last updated ${minutes} minutes ago and shows "${current}" as current. If you have moved on, call projects_session with action update and the whole tasks list.`
        : '876: this session has no todo list yet. Call projects_session with action update and tasks, one item per step, with one in_progress.',
  }
}

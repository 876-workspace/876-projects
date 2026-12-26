import type { SessionState } from '@876/projects/agent-session-state'

export const TODO_REMINDER_MS = 15 * 60_000

/** What one tool use does to the clock, and the reminder it earns, if any. */
export function todoReminder(
  previous: SessionState['todoList'],
  use: { list: { title: string; status: string }[] | null; native?: boolean },
  now: number
): { next: NonNullable<SessionState['todoList']>; text: string | null } {
  const uses = Math.min(10, (previous?.uses ?? 0) + 1)
  const native = use.native || previous?.native
  const clock = { uses, ...(native ? { native: true } : {}) }
  if (use.list) {
    if (!use.list.length)
      return { next: { ...clock, at: now, sent: false }, text: null }
    // The first item in progress, else the first pending one, is what to name.
    const current = (
      use.list.find((item) => item.status === 'in_progress') ??
      use.list.find((item) => item.status === 'pending')
    )?.title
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
  return {
    next: { ...next, remindedAt: now },
    text: native
      ? `876: ${previous.current ? `Your list still shows "${previous.current}" after ${minutes} minutes.` : 'Keep a current todo list.'} Use TaskCreate and TaskUpdate (load them if needed), or TodoWrite. Hooks sync the list automatically.`
      : previous.sent && previous.current
        ? `876: your todo list was last updated ${minutes} minutes ago and shows "${previous.current}" as current. If you have moved on, call projects_session with action update and the whole tasks list.`
        : '876: this session has no todo list yet. Call projects_session with action update and tasks, one item per step, with one in_progress.',
  }
}

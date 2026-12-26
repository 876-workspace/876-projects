import type { SessionState } from '@876/projects/agent-session-state'

export const TODO_REMINDER_MS = 15 * 60_000

/** What one tool use does to the clock, and the reminder it earns, if any. */
export function todoReminder(
  previous: SessionState['todoList'],
  use: { list: { title: string; status: string }[] | null },
  now: number
): { next: NonNullable<SessionState['todoList']>; text: string | null } {
  if (use.list) {
    if (!use.list.length) return { next: { at: now, sent: false }, text: null }
    // The first item in progress, else the first pending one, is what to name.
    const current = (
      use.list.find((item) => item.status === 'in_progress') ??
      use.list.find((item) => item.status === 'pending')
    )?.title
    return {
      next: { at: now, sent: true, ...(current ? { current } : {}) },
      text: null,
    }
  }
  if (!previous) return { next: { at: now, sent: false }, text: null }
  if (
    now - previous.at < TODO_REMINDER_MS ||
    (previous.remindedAt !== undefined &&
      now - previous.remindedAt < TODO_REMINDER_MS)
  )
    return { next: previous, text: null }
  const minutes = Math.floor((now - previous.at) / 60_000)
  return {
    next: { ...previous, remindedAt: now },
    text:
      previous.sent && previous.current
        ? `876: your todo list was last updated ${minutes} minutes ago and shows "${previous.current}" as current. If you have moved on, call projects_session with action update and the whole tasks list.`
        : '876: this session has no todo list yet. Call projects_session with action update and tasks, one item per step, with one in_progress.',
  }
}

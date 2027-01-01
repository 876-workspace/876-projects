import type { SessionState } from '@876/projects/agent-session-state'

export const TODO_REMINDER_MS = 15 * 60_000
/** Pause between reminders for a session that has no step to name. */
const NO_LIST_REMINDER_MS = 60 * 60_000

/** The list comes from a tool call or a file, so an entry can be anything. */
function currentTitle(
  list: readonly { title: string; status: string }[] | null | undefined
): string | undefined {
  const items = list?.filter((item) => typeof item?.title === 'string')
  return (
    items?.find((item) => item.status === 'in_progress') ??
    items?.find((item) => item.status === 'pending')
  )?.title
}

/**
 * What one tool use does to the clock, and the reminder it earns, if any. A
 * step in progress earns one reminder; a list with another step starts anew.
 */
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
      return {
        next: {
          ...clock,
          at: now,
          sent: false,
          ...(previous?.remindedAt !== undefined
            ? { remindedAt: previous.remindedAt }
            : {}),
        },
        text: null,
      }
    const current = currentTitle(use.list)
    return {
      next: {
        ...clock,
        at: now,
        sent: true,
        ...(current ? { current } : {}),
        ...(current && current === previous?.remindedFor
          ? { remindedFor: current }
          : {}),
      },
      text: null,
    }
  }
  if (!previous) return { next: { ...clock, at: now, sent: false }, text: null }
  const next =
    previous.uses === uses && previous.native === native
      ? previous
      : { ...previous, ...clock }
  const current = tasks?.length ? currentTitle(tasks) : previous.current
  if (
    uses < 10 ||
    now - previous.at < TODO_REMINDER_MS ||
    (tasks?.length && !current) ||
    (current
      ? previous.remindedFor === current
      : previous.remindedAt !== undefined &&
        now - previous.remindedAt < NO_LIST_REMINDER_MS)
  )
    return { next, text: null }
  const minutes = Math.floor((now - previous.at) / 60_000)
  return {
    next: { ...next, ...(current ? { remindedFor: current } : { remindedAt: now }) },
    text: native
      ? `876: ${current ? `Your list still shows "${current}" after ${minutes} minutes.` : 'Keep a current todo list.'} Use TaskCreate and TaskUpdate (load them if needed), or TodoWrite. Hooks sync the list automatically.`
      : current
        ? `876: your todo list was last updated ${minutes} minutes ago and shows "${current}" as current. If you have moved on, call projects_session with action update and the whole tasks list.`
        : '876: this session has no todo list yet. Call projects_session with action update and tasks, one item per step, with one in_progress.',
  }
}

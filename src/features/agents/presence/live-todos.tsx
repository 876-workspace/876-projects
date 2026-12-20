import Link from 'next/link'
import {
  PhaseTimeline,
  type TimelineItem,
} from '@/design-system/data/phase-timeline'
import type { PresenceExecution, PresenceTodo } from './types'
import { todoTimelineState } from './plan-step'
import { AgentAvatar } from './agent-row'

function TaskTitle({ title }: { title: string }) {
  return title.split(/(\b[A-Z][A-Z0-9]{1,11}-\d+\b)/).map((part, index) =>
    /^[A-Z][A-Z0-9]{1,11}-\d+$/.test(part) ? (
      <Link
        key={index}
        href={`/issues/${encodeURIComponent(part)}`}
        className="text-info underline"
      >
        {part}
      </Link>
    ) : (
      <span key={index}>{part}</span>
    )
  )
}

/** Mounted only while the card is expanded. */
export function LiveTodos({
  todos,
  owner,
  workers = [],
}: {
  todos: PresenceTodo[]
  owner: PresenceExecution
  workers?: PresenceExecution[]
}) {
  if (!todos.length) return null
  const stopped = owner.state === 'ended'
  const items: TimelineItem[] = todos.map((task) => {
    const state = todoTimelineState(task.status, stopped)
    return {
      id: task.id,
      state,
      title: <TaskTitle title={task.title} />,
      summary: owner.live ? owner.activity?.text : undefined,
      reason: 'Stopped before this step was finished.',
      trailing: task.status === 'skipped' ? 'Skipped' : undefined,
      children: task.workerIds?.length ? (
        <>
          {task.workerIds.map((id) => {
            const worker = workers.find((entry) => entry.id === id)
            return worker ? (
              <span key={id} className="mt-1.5 flex items-center gap-1.5">
                <AgentAvatar execution={worker} size="sm" />
                <span className="text-fg-muted min-w-0 text-xs [overflow-wrap:anywhere]">
                  {worker.title}
                </span>
                <span className="sr-only">
                  {task.workerStates?.[id] ?? task.workerStatus}
                </span>
              </span>
            ) : null
          })}
        </>
      ) : undefined,
    }
  })
  return (
    <section aria-label="Todos">
      <PhaseTimeline items={items} label="Todos" compact />
    </section>
  )
}

import Link from 'next/link'
import { cn } from '@/lib/utils'
import type { PresenceExecution, PresenceTodo } from './types'
import { PlanStepItem } from './plan-step'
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
  return (
    <section aria-label="Todos">
      {stopped && todos.some((task) => task.status === 'in-progress') ? (
        <p className="text-fg-muted text-xs">Stopped before all steps were finished.</p>
      ) : null}
      <ol className="min-w-0">
        {todos.map((task, index) => (
          <PlanStepItem
            key={task.id}
            status={task.status}
            idle={stopped}
            last={index === todos.length - 1}
          >
            <p
              className={cn(
                'text-[13px] leading-5 break-words',
                task.status === 'completed' || task.status === 'skipped'
                  ? 'text-fg-muted'
                  : 'text-fg',
                !stopped && task.status === 'in-progress' && 'font-medium'
              )}
            >
              <TaskTitle title={task.title} />
            </p>
            {task.workerIds?.map((id) => {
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
          </PlanStepItem>
        ))}
      </ol>
    </section>
  )
}

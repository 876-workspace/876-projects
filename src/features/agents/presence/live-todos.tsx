import Link from 'next/link'
import { CheckCircle, Loader2Icon, Minus } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import type { PresenceExecution, PresenceTodo, PresenceTodoStatus } from './types'
import { AgentAvatar } from './agent-row'

const TODO_STATE = {
  pending: { label: 'Pending', icon: null, tone: 'text-fg-muted' },
  'in-progress': {
    label: 'In progress',
    icon: Loader2Icon,
    tone: 'text-info motion-safe:animate-spin',
  },
  completed: { label: 'Completed', icon: CheckCircle, tone: 'text-good' },
  skipped: { label: 'Skipped', icon: Minus, tone: 'text-fg-muted' },
} satisfies Record<
  PresenceTodoStatus,
  { label: string; icon: typeof CheckCircle | null; tone: string }
>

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
export function LiveTodos({ todos, owner }: { todos: PresenceTodo[]; owner: PresenceExecution }) {
  if (!todos.length) return null
  return (
    <section aria-label="Todos" className="space-y-2">
      <h4 className="text-fg flex items-center gap-2 text-base font-medium">
        Todos
        <AgentAvatar execution={owner} size="sm" />
        <span className="text-fg-muted text-xs">{owner.title}</span>
      </h4>
      <ul className="space-y-3">
        {todos.map((task) => {
          const completed = task.status === 'completed'
          const state = TODO_STATE[task.status]
          const Icon = state.icon
          return (
            <li key={task.id} className="flex items-start gap-2 text-sm">
              <span
                role="img"
                aria-label={state.label}
                title={state.label}
                className={cn(
                  'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center',
                  state.tone
                )}
              >
                {Icon ? (
                  <Icon aria-hidden className="size-4" />
                ) : (
                  <span
                    aria-hidden
                    className="border-line size-3.5 rounded-[3px] border"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1 break-words">
                <span className={cn(completed && 'text-fg-muted line-through')}>
                  <TaskTitle title={task.title} />
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

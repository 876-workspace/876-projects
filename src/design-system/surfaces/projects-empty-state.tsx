import type { ReactNode } from 'react'

/**
 * Card empty state: a named situation with its next action. Never a bare
 * sentence — always pair the title with an explanation, an action, or both.
 */
export function ProjectsEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-8 text-center">
      {icon ? (
        <span
          aria-hidden="true"
          className="bg-secondary text-fg-muted mb-2 flex size-9 items-center justify-center rounded-full [&_svg]:size-4"
        >
          {icon}
        </span>
      ) : null}
      <p className="text-fg text-small font-medium">{title}</p>
      {description ? (
        <p className="text-fg-muted text-caption max-w-sm">{description}</p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  )
}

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
    <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
      {icon ? (
        <span
          aria-hidden="true"
          className="bg-surface-2 text-fg-muted mb-1 flex size-10 items-center justify-center rounded-full [&_svg]:size-5"
        >
          {icon}
        </span>
      ) : null}
      <p className="text-fg text-[13px] font-medium">{title}</p>
      {description ? (
        <p className="text-fg-muted max-w-sm text-xs">{description}</p>
      ) : null}
      {action ? <div className="mt-2.5">{action}</div> : null}
    </div>
  )
}

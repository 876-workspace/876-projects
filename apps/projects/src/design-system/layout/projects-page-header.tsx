import type { ReactNode } from 'react'

/**
 * Projects-native page header: eyebrow, medium-weight title, description,
 * and contextual actions on the same visual line. Replaces the shared
 * ResourceToolbar on migrated routes.
 */
export function ProjectsPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: ReactNode
  title: string
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0 flex-1">
        {eyebrow ? <p className="projects-eyebrow mb-1">{eyebrow}</p> : null}
        <h1 className="projects-page-title">{title}</h1>
        {description ? (
          <p className="projects-page-description mt-1.5">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:pt-1">
          {actions}
        </div>
      ) : null}
    </div>
  )
}

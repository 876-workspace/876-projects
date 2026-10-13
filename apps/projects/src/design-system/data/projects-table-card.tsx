import type { ReactNode } from 'react'
import { cn } from '@876/core/utils'

/**
 * One bounded list surface; page headers and record details stay outside.
 * The visible title is optional: route-level lists whose page header
 * already names them render titleless (with an aria-label instead) so the
 * route name is not repeated inside the first card.
 */
export function ProjectsTableCard({
  title,
  ariaLabel,
  description,
  toolbar,
  filters,
  footer,
  children,
}: {
  title?: string
  ariaLabel?: string
  description?: ReactNode
  toolbar?: ReactNode
  filters?: ReactNode
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <section
      className="projects-table-card"
      aria-label={title ? undefined : ariaLabel}
    >
      {title || description ? (
        <header className="projects-table-card-header">
          {title ? (
            <h2 className="text-fg text-heading font-semibold tracking-tight">
              {title}
            </h2>
          ) : null}
          {description ? (
            <p className={cn('text-fg-muted text-small', title && 'mt-1')}>
              {description}
            </p>
          ) : null}
        </header>
      ) : null}
      {toolbar ? (
        <div className="projects-table-card-toolbar">{toolbar}</div>
      ) : null}
      {filters ? (
        <div className="projects-table-card-filters">{filters}</div>
      ) : null}
      <div className="projects-table-card-content">{children}</div>
      {footer ? (
        <footer className="projects-table-card-footer">{footer}</footer>
      ) : null}
    </section>
  )
}

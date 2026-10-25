import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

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
  action,
  toolbar,
  filters,
  footer,
  children,
}: {
  title?: string
  ariaLabel?: string
  description?: ReactNode
  /** Trailing header action: a "See all" link or a round "…" button. */
  action?: ReactNode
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
      {title || description || action ? (
        <header className="projects-table-card-header">
          <div className="min-w-0">
            {title ? <h2 className="projects-card-title">{title}</h2> : null}
            {description ? (
              <p
                className={cn(
                  title
                    ? 'projects-card-description'
                    : 'text-fg-muted text-small'
                )}
              >
                {description}
              </p>
            ) : null}
          </div>
          {action ? <div className="-my-1 shrink-0">{action}</div> : null}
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

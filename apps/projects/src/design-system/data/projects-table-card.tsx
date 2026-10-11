import type { ReactNode } from 'react'

/** One bounded list surface; page headers and record details stay outside. */
export function ProjectsTableCard({
  title,
  description,
  toolbar,
  filters,
  footer,
  children,
}: {
  title: string
  description?: ReactNode
  toolbar?: ReactNode
  filters?: ReactNode
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="projects-table-card">
      <header className="projects-table-card-header">
        <h2 className="text-fg text-heading font-semibold tracking-tight">
          {title}
        </h2>
        {description ? (
          <p className="text-fg-muted text-small mt-1">{description}</p>
        ) : null}
      </header>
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

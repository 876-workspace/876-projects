import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

/**
 * Projects card: the content unit. Near-white surface, hairline border,
 * 20px radius, no elevation. Its title lives inside it (ProjectsCardHeader).
 * For real content groupings — not every subsection.
 */
export function ProjectsCard({
  children,
  className,
  padding = true,
}: {
  children: ReactNode
  className?: string
  padding?: boolean
}) {
  return (
    <div className={cn('projects-card', padding && 'p-card', className)}>
      {children}
    </div>
  )
}

export function ProjectsCardTitle({
  children,
  className,
  id,
}: {
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <h2 id={id} className={cn('projects-card-title', className)}>
      {children}
    </h2>
  )
}

/**
 * Card header: title, an optional quiet description, and an optional
 * trailing action (a round "…" button or a "See all" link).
 */
export function ProjectsCardHeader({
  title,
  description,
  action,
  id,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  id?: string
  className?: string
}) {
  return (
    <div className={cn('projects-card-header', className)}>
      <div className="min-w-0">
        <ProjectsCardTitle id={id}>{title}</ProjectsCardTitle>
        {description ? (
          <p className="projects-card-description">{description}</p>
        ) : null}
      </div>
      {action ? <div className="-my-1 shrink-0">{action}</div> : null}
    </div>
  )
}

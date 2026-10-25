import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'
import { ChevronRightIcon } from '@/components/ui/icons'
import { cn } from '../../lib/utils.js'

/**
 * Workspace section: pairs one ProjectsSectionHeader with one content
 * card. With exactly one direct ProjectsCard/ProjectsTableCard child the
 * section itself becomes the card and the header moves inside it (see
 * .projects-section in theme/projects.css); otherwise it is rhythm only.
 */
export function ProjectsSection({
  children,
  className,
  ...rest
}: {
  children: ReactNode
  className?: string
} & Omit<ComponentProps<'section'>, 'children' | 'className'>) {
  return (
    <section
      className={cn('projects-section flex min-w-0 flex-col', className)}
      {...rest}
    >
      {children}
    </section>
  )
}

/**
 * Section header: card title with an optional quiet detail and an optional
 * "See all ›" action.
 * For headings inside a card (forms, settings groups), use
 * ProjectsSectionHeading instead.
 */
export function ProjectsSectionHeader({
  title,
  detail,
  action,
  href,
  id,
}: {
  title: ReactNode
  detail?: ReactNode
  action?: ReactNode
  href?: string
  id?: string
}) {
  return (
    <div className="projects-section-header">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 id={id} className="projects-section-title">
          {title}
        </h2>
        {detail ? (
          <span className="projects-section-detail">{detail}</span>
        ) : null}
      </div>
      {action ??
        (href ? (
          <Link href={href} className="projects-section-action">
            See all
            <ChevronRightIcon aria-hidden="true" className="size-3.5" />
          </Link>
        ) : null)}
    </div>
  )
}

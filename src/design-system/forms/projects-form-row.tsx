import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'

/**
 * One labelled form row: label left, control right on desktop; stacked on
 * mobile. Replaces the shared FormRow on migrated routes.
 */
export function ProjectsFormRow({
  htmlFor,
  label,
  required,
  hint,
  className,
  children,
}: {
  htmlFor?: string
  label: string
  required?: boolean
  hint?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'grid min-w-0 gap-1.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-start sm:gap-4',
        className
      )}
    >
      <div className="sm:pt-2">
        <span className="inline-flex items-center gap-1">
          <ProjectsFieldLabel htmlFor={htmlFor}>{label}</ProjectsFieldLabel>
          {/* Outside the <label> so the asterisk never becomes part of the
              control's accessible name. */}
          {required ? (
            <span aria-hidden="true" className="text-bad text-xs font-medium">
              *
            </span>
          ) : null}
        </span>
        {hint ? (
          <p className="text-fg-muted text-caption mt-0.5">{hint}</p>
        ) : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

import type { ReactNode } from 'react'
import { cn } from '@876/core/utils'

/**
 * Quiet Projects card: near-white surface, hairline border, large restrained
 * radius, no elevation. For real content groupings — not every subsection.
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
    <div
      className={cn(
        'border-line bg-surface rounded-card border',
        padding && 'p-[18px]',
        className
      )}
    >
      {children}
    </div>
  )
}

export function ProjectsCardTitle({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <h2
      className={cn(
        'text-fg text-[15px] leading-6 font-medium tracking-[-0.01em]',
        className
      )}
    >
      {children}
    </h2>
  )
}

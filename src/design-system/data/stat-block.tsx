import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

/**
 * Stat block: a small muted label over a tabular value. Zero and empty
 * values stay full-size in the subtle tone so the strip keeps its
 * presence. Renders a link when href is set.
 */
export function StatBlock({
  label,
  value,
  muted = false,
  href,
  size = 'lg',
  className,
}: {
  label: ReactNode
  value: ReactNode
  muted?: boolean
  href?: string
  /** lg renders the 24px stat value; sm the 17px summary value. */
  size?: 'lg' | 'sm'
  className?: string
}) {
  const body = (
    <>
      <span className="text-fg-subtle text-caption block truncate">
        {label}
      </span>
      <span
        className={cn(
          'block tracking-tight tabular-nums',
          size === 'lg'
            ? 'text-stat leading-none'
            : 'text-heading leading-snug',
          muted ? 'text-fg-subtle' : 'text-fg'
        )}
      >
        {value}
      </span>
    </>
  )
  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          'focus-visible:outline-info flex min-w-0 flex-col items-start gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2',
          className
        )}
      >
        {body}
      </Link>
    )
  }
  return (
    <div className={cn('flex min-w-0 flex-col items-start gap-2', className)}>
      {body}
    </div>
  )
}

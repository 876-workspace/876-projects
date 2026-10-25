import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

/**
 * Entity chip: an identifier or reference rendered as a touchable token
 * instead of an underlined link. Renders a span when no href is set
 * (branch names, keys, static references).
 */
export function EntityChip({
  href,
  children,
  mono = false,
  className,
}: {
  href?: string
  children: ReactNode
  mono?: boolean
  className?: string
}) {
  const classes = cn(
    'focus-visible:outline-info border-line bg-surface text-fg inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-lg border px-2.5 text-small font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2',
    mono && 'font-mono text-xs',
    href && 'hover:bg-surface-2 transition-colors duration-120',
    className
  )
  if (href) {
    return (
      <Link href={href} className={classes}>
        <span className="min-w-0 truncate">{children}</span>
      </Link>
    )
  }
  return (
    <span className={classes}>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  )
}

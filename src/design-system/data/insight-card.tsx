import * as React from 'react'

import { cn } from '@/lib/utils'

type InsightCardProps = Omit<React.ComponentProps<'section'>, 'title'> & {
  /** Short outlined chip at the top, such as the kind of insight. */
  chip?: React.ReactNode
  title: React.ReactNode
  /** An optional white pill button. Pass a `Button`. */
  action?: React.ReactNode
}

/**
 * The one gradient surface (`.ds-insight`): white text over the navy, blue and
 * sand wash. Use at most one per page, and only for an insight the page
 * actually computed.
 */
function InsightCard({
  chip,
  title,
  action,
  className,
  children,
  ...props
}: InsightCardProps) {
  return (
    <section
      data-console-ds
      data-slot="insight-card"
      className={cn(
        'ds-insight p-card flex min-h-48 flex-col items-start gap-3',
        className
      )}
      {...props}
    >
      {chip ? (
        <span className="text-caption h-control-xs rounded-pill inline-flex items-center border border-current/40 px-3 font-medium">
          {chip}
        </span>
      ) : null}
      <h2 className="text-heading">{title}</h2>
      {children ? <div className="text-body opacity-90">{children}</div> : null}
      {action ? <div className="mt-auto pt-2">{action}</div> : null}
    </section>
  )
}

export { InsightCard, type InsightCardProps }

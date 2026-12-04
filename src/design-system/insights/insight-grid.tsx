import type * as React from 'react'
import { cn } from '@/lib/utils'

export function InsightGrid({
  children,
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="insight-grid"
      className={cn(
        'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 [&>[data-size=standard]]:col-span-2 sm:[&>[data-size=standard]]:col-span-1 [&>[data-size=wide]]:col-span-full',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

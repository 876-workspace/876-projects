import type { ReactNode, SelectHTMLAttributes } from 'react'
import { cn } from '@876/core/utils'
import { ChevronDown } from '@876/ui/icons'

/**
 * Projects-native select without navigation behavior. For filter selects
 * that push a URL per option, see ProjectsFilterSelect.
 */
export function ProjectsNativeSelect({
  className,
  children,
  ...props
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> & {
  className?: string
  children: ReactNode
}) {
  return (
    <span className={cn('relative inline-flex min-w-0', className)}>
      <select
        className="focus-visible:outline-info border-line bg-surface text-fg rounded-control text-small hover:border-line-strong h-8 w-full min-w-0 cursor-pointer appearance-none border pr-7 pl-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="text-fg-muted pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2"
      />
    </span>
  )
}

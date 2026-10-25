import type { ReactNode, SelectHTMLAttributes } from 'react'
import { cn } from '../../lib/utils.js'
import { ChevronDown } from '@/components/ui/icons'

/**
 * Form select: white field with a hairline, matching ProjectsInput.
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
        className="focus-visible:outline-info border-line-strong bg-surface text-fg rounded-control text-small hover:border-fg-subtle/40 h-control w-full min-w-0 cursor-pointer appearance-none border pr-8 pl-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="text-fg-muted pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2"
      />
    </span>
  )
}

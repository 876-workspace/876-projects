import Link from 'next/link'

import { cn } from '@/lib/utils'

/**
 * Segmented switch whose options are links, so the choice lives in the URL and
 * the control stays a server component. Console's `SegmentedControl` keeps
 * local state; `RouteTabs` matches the pathname, not a query value.
 */
export function SegmentedLinks<T extends string>({
  options,
  value,
  ariaLabel,
  className,
}: {
  options: ReadonlyArray<{ value: T; label: string; href: string }>
  value: T
  ariaLabel: string
  className?: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        'ds-segmented max-w-full min-w-0 overflow-x-auto',
        className
      )}
    >
      {options.map((option) => (
        <Link
          key={option.value}
          href={option.href}
          aria-current={option.value === value ? 'true' : undefined}
          data-active={option.value === value ? 'true' : undefined}
          className="ds-segment shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
        >
          {option.label}
        </Link>
      ))}
    </div>
  )
}

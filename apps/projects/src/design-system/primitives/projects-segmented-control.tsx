import Link from 'next/link'
import { cn } from '@876/core/utils'

/**
 * Quiet segmented control: one muted surface with an inset selected segment.
 * Options navigate (links), so this stays a server component.
 */
export function ProjectsSegmentedControl<T extends string>({
  options,
  value,
  ariaLabel,
}: {
  options: ReadonlyArray<{ value: T; label: string; href: string }>
  value: T
  ariaLabel: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="border-line bg-surface-2 inline-flex h-8 items-center gap-0.5 rounded-[9px] border p-0.5"
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <Link
            key={option.value}
            href={option.href}
            aria-current={active ? 'true' : undefined}
            className={cn(
              'focus-visible:outline-info flex h-7 items-center rounded-[7px] px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1',
              active
                ? 'bg-surface text-fg shadow-xs'
                : 'text-fg-muted hover:text-fg'
            )}
          >
            {option.label}
          </Link>
        )
      })}
    </div>
  )
}

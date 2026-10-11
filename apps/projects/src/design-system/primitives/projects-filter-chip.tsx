import Link from 'next/link'
import { XMarkIcon } from '@876/ui/icons'

/**
 * Quiet removable filter chip. Links to the filter-less URL so clearing
 * stays a plain navigation.
 */
export function ProjectsFilterChip({
  label,
  removeHref,
  removeLabel,
}: {
  label: string
  removeHref: string
  removeLabel: string
}) {
  return (
    <span className="bg-warn-soft text-fg-body border-warn/30 rounded-control text-caption inline-flex min-h-7 items-center gap-1 border pr-1 pl-2.5 font-medium">
      {label}
      <Link
        href={removeHref}
        aria-label={removeLabel}
        className="focus-visible:outline-info hover:text-fg inline-flex size-5 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <XMarkIcon className="size-3" aria-hidden="true" />
      </Link>
    </span>
  )
}

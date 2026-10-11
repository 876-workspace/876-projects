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
    <span className="bg-surface-2 text-fg-muted inline-flex h-6 items-center gap-1 rounded-full pr-1 pl-2.5 text-[11.5px] font-medium">
      {label}
      <Link
        href={removeHref}
        aria-label={removeLabel}
        className="hover:text-fg inline-flex size-4 items-center justify-center rounded-full"
      >
        <XMarkIcon className="size-3" aria-hidden="true" />
      </Link>
    </span>
  )
}

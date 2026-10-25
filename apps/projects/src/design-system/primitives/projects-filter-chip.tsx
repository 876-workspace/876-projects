import Link from 'next/link'
import { XMarkIcon } from '@/components/ui/icons'

/**
 * Applied filter chip: the reference's warm active chip, removable. Links to the filter-less URL so clearing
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
    <span data-active="true" className="projects-chip gap-1 pr-1.5">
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

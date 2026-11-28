import Link from 'next/link'
import { XMarkIcon } from '@/components/ui/icons'

/**
 * Applied filter chip: inverted neutral active chip (D06/P1), removable.
 * Links to the filter-less URL so clearing stays a plain navigation.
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
        className="hover:text-frame/75 inline-flex size-5 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-(--projects-focus)"
      >
        <XMarkIcon className="size-3" aria-hidden="true" />
      </Link>
    </span>
  )
}

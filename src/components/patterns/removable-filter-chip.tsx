import Link from 'next/link'

import { XMarkIcon } from '@/components/ui/icons'

/**
 * Applied filter chip with a remove link. Console's `FilterChip` is a button
 * and cannot hold a link, so this renders the same inverted pill and links to
 * the filter-less URL, which keeps clearing a plain navigation.
 */
export function RemovableFilterChip({
  label,
  removeHref,
  removeLabel,
}: {
  label: string
  removeHref: string
  removeLabel: string
}) {
  return (
    <span
      data-slot="filter-chip"
      data-active="true"
      className="bg-fg text-frame text-small inline-flex h-(--console-control-sm) w-fit shrink-0 items-center gap-1 rounded-(--console-radius-pill) pr-1.5 pl-3.5 whitespace-nowrap"
    >
      {label}
      <Link
        href={removeHref}
        aria-label={removeLabel}
        className="hover:text-frame/75 inline-flex size-5 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
      >
        <XMarkIcon className="size-3" aria-hidden="true" />
      </Link>
    </span>
  )
}

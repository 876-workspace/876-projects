'use client'
import { FilterSelect } from '@/components/patterns/filter-select'

export type FilterOption = { value: string; label: string }
export type FilterSpec = {
  param: string
  label: string
  value: string
  options: readonly FilterOption[]
}

/**
 * Every control writes its URL param, so a filtered list is a shareable link.
 * An absent param inherits the view; "Any" is the explicit `all`.
 */
export function InitiativeFilterBar({
  filters,
  display,
}: {
  filters: readonly FilterSpec[]
  display: readonly FilterSpec[]
}) {
  const render = (spec: FilterSpec) => (
    <FilterSelect
      key={spec.param}
      ariaLabel={spec.label}
      paramKey={spec.param}
      value={spec.value}
      options={spec.options.map((option) => ({ ...option, href: '#' }))}
    />
  )
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Filters and display"
    >
      {filters.map(render)}
      <span
        className="bg-line mx-1 hidden h-5 w-px sm:inline-block"
        aria-hidden="true"
      />
      {display.map(render)}
    </div>
  )
}

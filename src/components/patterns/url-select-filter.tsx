'use client'

import { useRouter, useSearchParams } from 'next/navigation'

import { NativeSelect } from '@/design-system/forms/native-select'
import {
  AppliedFilters,
  FilterField,
  FilterMenu,
} from '@/design-system/overlays/filter-menu'

/**
 * One choice kept in the address, for a page that is not a record list: the
 * Filter button and, once something is chosen, what is applied.
 */
export function UrlSelectFilter({
  basePath,
  paramKey,
  label,
  allLabel,
  options,
  value,
}: {
  basePath: string
  paramKey: string
  label: string
  /** The choice that applies no filter. */
  allLabel: string
  options: readonly { value: string; label: string }[]
  value: string
}) {
  const router = useRouter()
  const searchParams = useSearchParams()

  function hrefFor(next: string): string {
    const params = new URLSearchParams(searchParams)
    if (next) params.set(paramKey, next)
    else params.delete(paramKey)
    // A changed filter starts on the first page.
    params.delete('starting_after')
    params.delete('ending_before')
    const query = params.toString()
    return query ? `${basePath}?${query}` : basePath
  }

  const chosen = options.find((option) => option.value === value)

  return (
    <>
      <FilterMenu
        activeCount={value ? 1 : 0}
        clearHref={value ? hrefFor('') : undefined}
      >
        <FilterField label={label}>
          <NativeSelect
            aria-label={label}
            value={value}
            onChange={(event) => router.push(hrefFor(event.target.value))}
            className="w-full"
          >
            <option value="">{allLabel}</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </FilterField>
      </FilterMenu>
      {value ? (
        <AppliedFilters
          filters={[
            {
              id: paramKey,
              field: label,
              value: chosen?.label ?? value,
              removeHref: hrefFor(''),
            },
          ]}
          clearHref={hrefFor('')}
        />
      ) : null}
    </>
  )
}

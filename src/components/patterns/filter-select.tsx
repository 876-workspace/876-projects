'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { NativeSelect } from '@/design-system/forms/native-select'

import { buildFilterHref } from './filter-href'

/**
 * Filter select: a Console `NativeSelect` that navigates. By default each
 * option goes to its fixed href. With `paramKey` set, options instead set
 * that query param while keeping the other current params (and clearing
 * pagination cursors); `defaultValue` is expressed as an absent param.
 */
export function FilterSelect<T extends string>({
  options,
  value,
  ariaLabel,
  paramKey,
  defaultValue,
}: {
  options: ReadonlyArray<{ value: T; label: string; href: string }>
  value: T
  ariaLabel: string
  paramKey?: string
  defaultValue?: T
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <NativeSelect
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => {
        if (paramKey) {
          router.push(
            buildFilterHref(
              pathname,
              new URLSearchParams(searchParams.toString()),
              paramKey,
              event.target.value,
              defaultValue
            )
          )
          return
        }
        const next = options.find(
          (option) => option.value === event.target.value
        )
        if (next) router.push(next.href)
      }}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </NativeSelect>
  )
}

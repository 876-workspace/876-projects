'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ChevronDown } from '@876/ui/icons'

/**
 * Compact filter select. By default each option navigates to its fixed href.
 * With `paramKey` set, options instead set that query param while preserving
 * the other current params (and clearing pagination cursors); `defaultValue`
 * is expressed as an absent param.
 */
export function ProjectsFilterSelect<T extends string>({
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

  function handleParamChange(nextValue: string) {
    const params = new URLSearchParams(searchParams.toString())
    params.delete('after')
    params.delete('before')
    if (paramKey) {
      if (nextValue === defaultValue) {
        params.delete(paramKey)
      } else {
        params.set(paramKey, nextValue)
      }
    }
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }

  return (
    <span className="relative inline-flex max-w-full min-w-0">
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(event) => {
          if (paramKey) {
            handleParamChange(event.target.value)
            return
          }
          const next = options.find(
            (option) => option.value === event.target.value
          )
          if (next) router.push(next.href)
        }}
        className="focus-visible:outline-info border-line bg-surface text-fg rounded-control text-small hover:border-line-strong h-8 max-w-full min-w-0 cursor-pointer appearance-none border pr-7 pl-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="text-fg-muted pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2"
      />
    </span>
  )
}

'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ChevronDown } from '@/components/ui/icons'

/**
 * Filter select, styled as a filled secondary control (Last 12 months in
 * the reference). By default each option navigates to its fixed href.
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
        className="focus-visible:outline-info bg-secondary text-fg rounded-control text-small hover:bg-secondary-hover h-control max-w-full min-w-0 cursor-pointer appearance-none pr-8 pl-3 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="text-fg-muted pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2"
      />
    </span>
  )
}

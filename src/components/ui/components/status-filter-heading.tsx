'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { CheckIcon, ChevronDown } from '../icons.js'
import { cn } from '../lib/utils.js'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu.js'

export type StatusFilterOption = {
  value: string
  label: string
  headingLabel?: string
}

type Props = {
  /** Fallback label shown when the current value has no matching option (e.g. page title). */
  label: string
  /** The current filter value, resolved server-side from the URL. */
  value: string
  /** Plain serializable option list — no icons or functions (RSC → client boundary). */
  options: StatusFilterOption[]
  /** URL query param name. Defaults to `status`. */
  paramKey?: string
  /**
   * Path the filter links navigate to. Defaults to the current pathname. A
   * list/detail section whose list is a parallel-route slot passes its list
   * path, so changing the filter with a record open returns to the list and
   * re-renders it instead of leaving it stale beside the card.
   */
  basePath?: string
  /**
   * The option that means "no status filter", expressed as an absent query
   * param. Defaults to `all`. A list whose server default is a specific status
   * (Active Users, Active Customers) passes `active`, so `All` is written
   * explicitly as `?status=all` and the bare URL keeps meaning Active.
   */
  defaultValue?: string
}

/**
 * Zoho-Books-style filterable page heading: the title itself is the filter
 * control. Renders the active option's label with a chevron; clicking opens
 * a dropdown of status options that navigate to `?<paramKey>=<value>`,
 * preserving other query params and resetting pagination cursors.
 *
 * Pass as `ResourceToolbar`'s `titleFilter` prop in place of a plain string
 * `title` on list pages filtered by a lifecycle status. See
 * `.claude/rules/app-layout.md` (§5 list status filter).
 *
 * Shared across every sidebar-style app — do not copy this into an app.
 */
export function StatusFilterHeading({
  label,
  value,
  options,
  paramKey = 'status',
  basePath,
  defaultValue = 'all',
}: Props) {
  const currentPathname = usePathname()
  const pathname = basePath ?? currentPathname
  const searchParams = useSearchParams()

  function hrefFor(optionValue: string) {
    const params = new URLSearchParams(searchParams)

    params.delete('after')
    params.delete('before')
    if (optionValue === defaultValue) {
      params.delete(paramKey)
    } else {
      params.set(paramKey, optionValue)
    }

    const query = params.toString()
    return query ? `${pathname}?${query}` : pathname
  }

  const activeOption = options.find((option) => option.value === value)

  return (
    <h1 className="876-page-title text-foreground">
      <DropdownMenu>
        <DropdownMenuTrigger
          className="group hover:text-foreground/80 inline-flex items-center gap-1 outline-none"
          aria-label={`Filter ${label.toLowerCase()} by status`}
        >
          {activeOption?.headingLabel ?? activeOption?.label ?? label}
          <ChevronDown className="text-muted-foreground size-5 shrink-0 transition-transform group-data-[popup-open]:rotate-180" />
        </DropdownMenuTrigger>
        {/* Thumb-sized rows on a phone; the compact cursor menu from sm up. */}
        <DropdownMenuContent
          align="start"
          className="w-auto min-w-52 rounded-2xl p-2 sm:min-w-40 sm:rounded-xl sm:p-1.5"
        >
          {options.map((option) => {
            const isActive = option.value === value
            return (
              <DropdownMenuItem
                key={option.value}
                className="rounded-xl px-3 py-3 text-[0.9375rem] sm:rounded-md sm:px-2 sm:py-1.5 sm:text-sm"
                render={
                  <Link
                    href={hrefFor(option.value)}
                    aria-current={isActive ? 'true' : undefined}
                  />
                }
              >
                <span className={cn(isActive && 'font-medium')}>
                  {option.label}
                </span>
                {isActive && <CheckIcon className="ml-auto size-4" />}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </h1>
  )
}

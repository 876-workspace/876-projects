'use client'

import * as React from 'react'

import { cn } from '../lib/utils.js'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from './combobox.js'
import { Spinner } from './spinner.js'

export type SearchableSelectOption = {
  /**
   * A stable, unique React key when multiple options intentionally share the
   * same submitted value (for example, countries with one dialling code).
   */
  key?: string
  value: string
  label: string
  /**
   * A short value shown in its own column to the left of the label, e.g. a
   * dialling code beside a country. Kept as a separate column rather than
   * folded into `label` so the codes align down the list instead of ragging.
   */
  leadingLabel?: string
}

type Props = {
  /** Applied to the trigger so a `<Label htmlFor>` points at the control. */
  id?: string
  ariaLabel?: string
  options: readonly SearchableSelectOption[]
  /** The selected option's `value`, or `''` when nothing is selected. */
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyMessage?: string
  /** Called as the popup search query changes, for server-backed options. */
  onSearchChange?: (query: string) => void
  loading?: boolean
  error?: string | null
  disabled?: boolean
  className?: string
}

/**
 * A select whose options are filtered by a search field inside the popup.
 *
 * Native `<select>` and the plain `Select` primitive both stop being usable
 * somewhere around fifty options — a country list is well past that. The search
 * field lives inside the popup rather than beside the trigger so the trigger
 * still reads as a single form control.
 *
 * The trigger shows the selected option's `label`. Passing a bare list of codes
 * as options would render the code instead, which is how a country field ends
 * up displaying "BB" rather than "Barbados".
 */
export function SearchableSelect({
  id,
  ariaLabel,
  options,
  value,
  onValueChange,
  placeholder = 'Select an option',
  searchPlaceholder = 'Search…',
  emptyMessage = 'No matches found.',
  onSearchChange,
  loading = false,
  error = null,
  disabled,
  className,
}: Props) {
  return (
    <Combobox
      items={options}
      value={value === '' ? null : value}
      onValueChange={(next) =>
        onValueChange(typeof next === 'string' ? next : '')
      }
      onInputValueChange={onSearchChange}
      disabled={disabled}
    >
      <ComboboxTrigger
        id={id}
        aria-label={ariaLabel}
        data-placeholder={value === '' ? '' : undefined}
        className={cn(
          "border-line-strong bg-raised focus-visible:border-accent-solid aria-invalid:border-bad aria-invalid:ring-bad/25 data-placeholder:text-fg-faint rounded-control text-body shadow-control flex h-(--console-control) w-full items-center justify-between gap-1.5 border py-2 pr-2 pl-2.5 whitespace-nowrap transition-[color,box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
          className
        )}
      >
        <ComboboxValue placeholder={placeholder} />
      </ComboboxTrigger>

      <ComboboxContent>
        <ComboboxInput placeholder={searchPlaceholder} showTrigger={false} />
        <ComboboxEmpty>
          {error ?? (loading ? <Spinner /> : emptyMessage)}
        </ComboboxEmpty>
        <ComboboxList>
          {(option: SearchableSelectOption) => (
            <ComboboxItem
              key={option.key ?? option.value}
              value={option.value}
              className="group/option data-selected:bg-accent-soft data-selected:text-accent-fg data-selected:data-highlighted:bg-accent-soft data-selected:data-highlighted:text-accent-fg"
            >
              {option.leadingLabel ? (
                <span className="flex w-full items-center gap-3">
                  <span className="text-fg-muted group-data-selected/option:text-accent-fg w-12 shrink-0 tabular-nums">
                    {option.leadingLabel}
                  </span>
                  <span className="truncate">{option.label}</span>
                </span>
              ) : (
                option.label
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

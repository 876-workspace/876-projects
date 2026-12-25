'use client'

import * as React from 'react'
import {
  DATE_PRESETS,
  type ResourceViewField,
  type ViewConditionValue,
  type ViewOperator,
} from '@876/projects/views'
import type { DateRange } from 'react-day-picker'

import { ChevronDown } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { Button } from '@/design-system/primitives/button'
import { Calendar } from '@/components/ui/components/calendar'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'
import { formatRelativeDateLabel } from '@/components/ui/views/filter-utils'

function toIso(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function fromIso(value: unknown): Date | undefined {
  if (typeof value !== 'string') return undefined
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return undefined
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

/** The button label for a date condition value: a preset name or a range. */
export function describeDateChoice(
  operator: ViewOperator,
  value: ViewConditionValue | undefined
): string {
  if (operator === 'relative' && typeof value === 'string') {
    const label = formatRelativeDateLabel(value)
    return label.charAt(0).toUpperCase() + label.slice(1)
  }
  if (operator === 'between' && Array.isArray(value)) {
    const [from, to] = value
    if (typeof from === 'string' && from && typeof to === 'string' && to)
      return `${from} – ${to}`
  }
  return 'Choose dates'
}

/**
 * Presets beside a calendar (D11). A preset is stored as a dynamic value on a
 * `relative` condition; Custom date is a `between` range of ISO dates.
 */
export function DatePresetInput({
  field,
  operator,
  value,
  onChange,
  onOperatorChange,
}: {
  field: ResourceViewField
  operator: ViewOperator
  value: ViewConditionValue | undefined
  onChange: (value: ViewConditionValue | undefined) => void
  onOperatorChange?: (
    operator: ViewOperator,
    value: ViewConditionValue | undefined
  ) => void
}) {
  const [open, setOpen] = React.useState(false)
  const pair = operator === 'between' && Array.isArray(value) ? value : []
  const [range, setRange] = React.useState<DateRange | undefined>(() => ({
    from: fromIso(pair[0]),
    to: fromIso(pair[1]),
  }))
  const custom = operator === 'between'

  function choosePreset(preset: (typeof DATE_PRESETS)[number]) {
    if (preset.value === null) {
      onOperatorChange?.('between', ['', ''])
      setRange(undefined)
      return
    }
    if (operator === 'relative') onChange(preset.value)
    else onOperatorChange?.('relative', preset.value)
    setOpen(false)
  }

  function chooseRange(next: DateRange | undefined) {
    setRange(next)
    const nextValue: ViewConditionValue =
      next?.from && next.to ? [toIso(next.from), toIso(next.to)] : ['', '']
    if (operator === 'between') onChange(nextValue)
    else onOperatorChange?.('between', nextValue)
    if (next?.from && next.to) setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`${field.label} dates`}
            aria-expanded={open}
            className="h-9 min-w-0 flex-1 justify-between gap-2 font-normal"
          />
        }
      >
        <span className="truncate">{describeDateChoice(operator, value)}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 opacity-60"
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto max-w-[calc(100vw-1rem)] flex-row gap-0 p-0 max-md:flex-col"
      >
        <ul
          role="listbox"
          aria-label={`${field.label} presets`}
          className="border-line flex flex-col gap-0.5 p-1.5 md:w-40 md:border-r"
        >
          {DATE_PRESETS.map((preset) => {
            const selected =
              preset.value === null
                ? custom
                : operator === 'relative' && value === preset.value
            return (
              <li key={preset.label} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => choosePreset(preset)}
                  className={cn(
                    'hover:bg-filled w-full rounded-sm px-2 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-(--console-focus)',
                    selected && 'bg-accent-soft font-medium'
                  )}
                >
                  {preset.label}
                </button>
              </li>
            )
          })}
        </ul>
        <Calendar
          mode="range"
          selected={range}
          onSelect={chooseRange}
          defaultMonth={range?.from}
          numberOfMonths={1}
        />
      </PopoverContent>
    </Popover>
  )
}

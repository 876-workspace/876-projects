'use client'

import { useMemo, useRef } from 'react'

import { cn } from '../../../lib/utils.js'
import { Button } from '@/components/ui/components/button'
import { Input } from '@/components/ui/components/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/components/native-select'
import { Skeleton } from '@/components/ui/components/skeleton'

import { formatMinutesToHMM, parseDurationToMinutes } from './duration.js'
import type { ContextOption } from './shared.js'

export type WeeklyGridRow = {
  key: string
  contextValue: string | null
  /** Minutes per day, exactly 7 entries starting at the week start. */
  minutes: number[]
}

export type WeeklyTimeGridProps = {
  weekLabel: string
  weekStartsOn?: number
  rows: readonly WeeklyGridRow[]
  contextOptions: readonly ContextOption[]
  onChange: (rows: WeeklyGridRow[]) => void
  className?: string
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

let rowCounter = 0
function nextRowKey(): string {
  rowCounter += 1
  return `new-row-${rowCounter}`
}

/**
 * Weekly entry grid: one row per context, seven day columns from the host
 * `weekStartsOn`. Cells accept `H:MM` text and emit minutes per day through
 * `onChange`. Tab moves across, arrows move between cells, Enter moves down.
 */
export function WeeklyTimeGrid({
  weekLabel,
  weekStartsOn = 1,
  rows,
  contextOptions,
  onChange,
  className,
}: WeeklyTimeGridProps) {
  const weekdays = useMemo(
    () =>
      Array.from(
        { length: 7 },
        (_, index) => WEEKDAY_SHORT[(weekStartsOn + index) % 7]
      ),
    [weekStartsOn]
  )
  const inputs = useRef<(HTMLInputElement | null)[][]>([])

  function setCell(rowIndex: number, dayIndex: number, element: HTMLInputElement | null) {
    inputs.current[rowIndex] ??= []
    inputs.current[rowIndex][dayIndex] = element
  }

  function focusCell(rowIndex: number, dayIndex: number) {
    inputs.current[rowIndex]?.[dayIndex]?.focus()
    inputs.current[rowIndex]?.[dayIndex]?.select()
  }

  function patchCell(rowIndex: number, dayIndex: number, text: string) {
    const minutes = parseDurationToMinutes(text)
    if (minutes === null && text.trim() !== '') return
    const next = rows.map((row, index) =>
      index === rowIndex
        ? {
            ...row,
            minutes: row.minutes.map((value, day) =>
              day === dayIndex ? (minutes ?? 0) : value
            ),
          }
        : row
    )
    onChange(next)
  }

  const dayTotals = useMemo(() => {
    const totals = [0, 0, 0, 0, 0, 0, 0]
    for (const row of rows)
      row.minutes.forEach((value, day) => {
        totals[day] += value
      })
    return totals
  }, [rows])
  const grandTotal = dayTotals.reduce((sum, value) => sum + value, 0)

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{weekLabel}</h2>
        <span className="text-muted-foreground text-sm tabular-nums">
          Week total {formatMinutesToHMM(grandTotal)}
        </span>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b">
            <th className="px-2 py-2 text-left font-medium">Context</th>
            {weekdays.map((name) => (
              <th key={name} className="w-20 px-1 py-2 text-center font-medium">
                {name}
              </th>
            ))}
            <th className="w-20 px-2 py-2 text-right font-medium">Total</th>
            <th className="w-10">
              <span className="sr-only">Row actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => {
            const rowTotal = row.minutes.reduce((sum, value) => sum + value, 0)
            return (
              <tr key={row.key} className="border-b last:border-0">
                <td className="px-2 py-1.5">
                  <NativeSelect
                    aria-label={`Context for row ${rowIndex + 1}`}
                    value={row.contextValue ?? ''}
                    onChange={(event) =>
                      onChange(
                        rows.map((candidate, index) =>
                          index === rowIndex
                            ? {
                                ...candidate,
                                contextValue:
                                  event.target.value === ''
                                    ? null
                                    : event.target.value,
                              }
                            : candidate
                        )
                      )
                    }
                  >
                    <NativeSelectOption value="">No context</NativeSelectOption>
                    {contextOptions.map((option) => (
                      <NativeSelectOption key={option.value} value={option.value}>
                        {option.group
                          ? `${option.group} · ${option.label}`
                          : option.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </td>
                {row.minutes.map((value, dayIndex) => (
                  <td key={dayIndex} className="px-1 py-1.5">
                    <Input
                      ref={(node) => setCell(rowIndex, dayIndex, node)}
                      aria-label={`${weekdays[dayIndex]} hours for row ${rowIndex + 1}`}
                      className="text-center tabular-nums"
                      inputMode="decimal"
                      value={value === 0 ? '' : formatMinutesToHMM(value)}
                      placeholder="0:00"
                      onChange={(event) =>
                        patchCell(rowIndex, dayIndex, event.target.value)
                      }
                      onKeyDown={(event) => {
                        const lastRow = rows.length - 1
                        if (event.key === 'ArrowRight') {
                          event.preventDefault()
                          focusCell(rowIndex, Math.min(6, dayIndex + 1))
                        } else if (event.key === 'ArrowLeft') {
                          event.preventDefault()
                          focusCell(rowIndex, Math.max(0, dayIndex - 1))
                        } else if (
                          event.key === 'ArrowDown' ||
                          event.key === 'Enter'
                        ) {
                          event.preventDefault()
                          focusCell(Math.min(lastRow, rowIndex + 1), dayIndex)
                        } else if (event.key === 'ArrowUp') {
                          event.preventDefault()
                          focusCell(Math.max(0, rowIndex - 1), dayIndex)
                        }
                      }}
                    />
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {formatMinutesToHMM(rowTotal)}
                </td>
                <td className="py-1.5 pr-1 text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove row ${rowIndex + 1}`}
                    onClick={() =>
                      onChange(rows.filter((_, index) => index !== rowIndex))
                    }
                  >
                    ×
                  </Button>
                </td>
              </tr>
            )
          })}
          <tr className="border-t">
            <td className="px-2 py-2 font-medium">Day total</td>
            {dayTotals.map((total, dayIndex) => (
              <td
                key={dayIndex}
                className="px-1 py-2 text-center tabular-nums"
              >
                {formatMinutesToHMM(total)}
              </td>
            ))}
            <td className="px-2 py-2 text-right font-medium tabular-nums">
              {formatMinutesToHMM(grandTotal)}
            </td>
            <td />
          </tr>
        </tbody>
      </table>

      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            onChange([
              ...rows,
              { key: nextRowKey(), contextValue: null, minutes: [0, 0, 0, 0, 0, 0, 0] },
            ])
          }
        >
          Add row
        </Button>
      </div>
    </div>
  )
}

/** Grid-shaped skeleton: header plus three placeholder rows. */
export function WeeklyTimeGridSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3', className)} aria-hidden>
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-24" />
      </div>
      {Array.from({ length: 3 }, (_, index) => (
        <Skeleton key={index} className="h-10 w-full" />
      ))}
    </div>
  )
}

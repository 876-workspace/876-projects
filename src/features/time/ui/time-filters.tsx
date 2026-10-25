'use client'

import { FormRow } from '@/components/ui/components/form-row'
import { Input } from '@/components/ui/components/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/components/native-select'

import type { ApprovalStatus } from './shared.js'

import type { ContextOption, WorkerOption } from './shared.js'

export type TimePeriod =
  | 'this-week'
  | 'last-week'
  | 'this-month'
  | 'custom'

export type TimeFilterValues = {
  status: 'all' | ApprovalStatus
  period: TimePeriod
  from: string
  to: string
  contextValue: string | null
  workerId: string | null
}

export type TimeFiltersProps = {
  filters: TimeFilterValues
  contextOptions: readonly ContextOption[]
  workerOptions?: readonly WorkerOption[]
  onChange: (filters: TimeFilterValues) => void
  className?: string
}

/**
 * Entry-list filter bar. Controlled presentation only: the host holds the
 * filter state and reloads data. Renders fully with empty option lists.
 */
export function TimeFilters({
  filters,
  contextOptions,
  workerOptions = [],
  onChange,
  className,
}: TimeFiltersProps) {
  function patch(patchValues: Partial<TimeFilterValues>) {
    onChange({ ...filters, ...patchValues })
  }

  return (
    <div aria-label="Time filters" className={className}>
      <div className="flex flex-col gap-4">
        <FormRow htmlFor="time-filter-status" label="Status">
          <NativeSelect
            id="time-filter-status"
            value={filters.status}
            onChange={(event) =>
              patch({ status: event.target.value as TimeFilterValues['status'] })
            }
          >
            <NativeSelectOption value="all">All statuses</NativeSelectOption>
            <NativeSelectOption value="draft">Draft</NativeSelectOption>
            <NativeSelectOption value="submitted">Submitted</NativeSelectOption>
            <NativeSelectOption value="approved">Approved</NativeSelectOption>
            <NativeSelectOption value="rejected">Rejected</NativeSelectOption>
          </NativeSelect>
        </FormRow>

        <FormRow htmlFor="time-filter-period" label="Period">
          <NativeSelect
            id="time-filter-period"
            value={filters.period}
            onChange={(event) =>
              patch({ period: event.target.value as TimePeriod })
            }
          >
            <NativeSelectOption value="this-week">This week</NativeSelectOption>
            <NativeSelectOption value="last-week">Last week</NativeSelectOption>
            <NativeSelectOption value="this-month">This month</NativeSelectOption>
            <NativeSelectOption value="custom">Custom</NativeSelectOption>
          </NativeSelect>
        </FormRow>

        {filters.period === 'custom' ? (
          <FormRow label="Custom range">
            <div className="flex items-center gap-2">
              <Input
                type="date"
                aria-label="From date"
                value={filters.from}
                onChange={(event) => patch({ from: event.target.value })}
              />
              <span aria-hidden className="text-muted-foreground text-sm">
                to
              </span>
              <Input
                type="date"
                aria-label="To date"
                value={filters.to}
                onChange={(event) => patch({ to: event.target.value })}
              />
            </div>
          </FormRow>
        ) : null}

        <FormRow htmlFor="time-filter-context" label="Context">
          <NativeSelect
            id="time-filter-context"
            value={filters.contextValue ?? ''}
            onChange={(event) =>
              patch({
                contextValue:
                  event.target.value === '' ? null : event.target.value,
              })
            }
          >
            <NativeSelectOption value="">All contexts</NativeSelectOption>
            {contextOptions.map((option) => (
              <NativeSelectOption key={option.value} value={option.value}>
                {option.group
                  ? `${option.group} · ${option.label}`
                  : option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>

        <FormRow htmlFor="time-filter-worker" label="Worker">
          <NativeSelect
            id="time-filter-worker"
            value={filters.workerId ?? ''}
            onChange={(event) =>
              patch({
                workerId: event.target.value === '' ? null : event.target.value,
              })
            }
          >
            <NativeSelectOption value="">All workers</NativeSelectOption>
            {workerOptions.map((option) => (
              <NativeSelectOption key={option.value} value={option.value}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
      </div>
    </div>
  )
}

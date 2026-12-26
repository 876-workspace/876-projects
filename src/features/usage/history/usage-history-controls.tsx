'use client'

import { useState } from 'react'

import { SegmentedControl } from '@/design-system/data/segmented-control'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { FilterField, MenuButton } from '@/design-system/overlays/filter-menu'
import { Button } from '@/design-system/primitives/button'

import {
  addDays,
  HISTORY_BREAKDOWNS,
  HISTORY_MAX_DAYS,
  HISTORY_MEASURES,
  HISTORY_RANGES,
  type DayRange,
  type HistoryMeasure,
  type HistoryView,
} from './usage-history-query'

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})
export const rangeText = ({ since, until }: DayRange) =>
  dateFormat.formatRange(new Date(since), new Date(until))

function CustomRange({
  view,
  onChange,
}: {
  view: HistoryView
  onChange: (range: DayRange) => void
}) {
  const [since, setSince] = useState(view.since)
  const [until, setUntil] = useState(view.until)
  const problem =
    !since || !until
      ? 'Choose both dates.'
      : since > until
        ? 'The first day is after the last day.'
        : until > addDays(since, HISTORY_MAX_DAYS - 1)
          ? `Choose at most ${HISTORY_MAX_DAYS} days.`
          : null
  return (
    <form
      aria-label="Custom range"
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (!problem) onChange({ since, until })
      }}
    >
      <FilterField label="From" htmlFor="usage-history-since">
        <Input
          id="usage-history-since"
          type="date"
          value={since}
          onChange={(event) => setSince(event.target.value)}
        />
      </FilterField>
      <FilterField label="To" htmlFor="usage-history-until">
        <Input
          id="usage-history-until"
          type="date"
          value={until}
          onChange={(event) => setUntil(event.target.value)}
        />
      </FilterField>
      {problem ? (
        <p role="alert" className="text-small text-fg-muted">
          {problem}
        </p>
      ) : null}
      <Button
        type="submit"
        size="sm"
        className="self-end"
        disabled={problem !== null}
      >
        Apply
      </Button>
    </form>
  )
}

/** The choices that make up a view. They scroll in one row on a phone. */
export function UsageHistoryControls({
  view,
  measure,
  paidIsOffered,
  projects,
  onChange,
  onMeasureChange,
}: {
  view: HistoryView
  measure: HistoryMeasure
  paidIsOffered: boolean
  projects: { id: string; name: string }[]
  onChange: (
    change: Partial<
      Pick<HistoryView, 'range' | 'since' | 'until' | 'breakdown' | 'projectId'>
    >
  ) => void
  onMeasureChange: (measure: HistoryMeasure) => void
}) {
  const known = projects.some(({ id }) => id === view.projectId)
  return (
    <div
      role="group"
      aria-label="Usage history view"
      className="flex items-center gap-2 max-md:-mx-1 max-md:overflow-x-auto max-md:px-1 max-md:pb-1 md:flex-wrap [&>*]:shrink-0"
    >
      <SegmentedControl<HistoryView['range']>
        ariaLabel="Range"
        options={HISTORY_RANGES}
        value={view.range}
        onValueChange={(range) => onChange({ range })}
      />
      <MenuButton
        // Closes when another range is there.
        key={`${view.since} ${view.until}`}
        label={view.range === 'custom' ? rangeText(view) : 'Custom'}
        align="start"
      >
        <CustomRange
          view={view}
          onChange={(range) => onChange({ range: 'custom', ...range })}
        />
      </MenuButton>
      <SegmentedControl<HistoryMeasure>
        ariaLabel="Measure"
        options={HISTORY_MEASURES.filter(
          ({ value }) => value !== 'paid' || paidIsOffered
        )}
        value={measure}
        onValueChange={onMeasureChange}
      />
      <NativeSelect
        size="sm"
        aria-label="Breakdown"
        value={view.breakdown}
        onChange={(event) =>
          onChange({
            breakdown: event.target.value as HistoryView['breakdown'],
          })
        }
      >
        {HISTORY_BREAKDOWNS.map(({ value, label }) => (
          <option key={value} value={value}>
            By {label.toLowerCase()}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect
        size="sm"
        aria-label="Project"
        value={view.projectId ?? ''}
        onChange={(event) =>
          onChange({ projectId: event.target.value || null })
        }
      >
        <option value="">All projects</option>
        {view.projectId && !known ? (
          <option value={view.projectId}>Selected project</option>
        ) : null}
        {projects.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </NativeSelect>
    </div>
  )
}

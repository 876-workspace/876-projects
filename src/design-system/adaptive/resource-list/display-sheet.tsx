'use client'

import * as React from 'react'
import type { ListView } from '@/components/ui/lib/list-view'

import { Checkbox } from '@/design-system/forms/checkbox'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/design-system/forms/native-select'
import { ListViewSwitcher } from '@/design-system/data/list-view-switcher'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import { Button } from '@/design-system/primitives/button'

import { useResolvedActions, useRunAction } from '../actions/action-commands'
import type { PageAction } from '../actions/types'
import { useSizeClass } from '../environment/use-size-class'
import { Overlay } from '../overlay/overlay'

export type DisplaySortField = { id: string; label: string }
export type DisplaySort = { field: string; direction: 'asc' | 'desc' } | null
export type DisplayDensity = 'comfortable' | 'compact'

/**
 * What the Display sheet edits. Each part is optional: a list without a
 * sort leaves `sort` out and the section does not render.
 */
export type DisplaySheetProps = {
  /** The list's resource key; the overlay id is `<resource>.display`. */
  resource: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Table, list or cards (`?layout=`); medium and expanded only. */
  layout?: { value: ListView }
  sort?: {
    fields: readonly DisplaySortField[]
    value: DisplaySort
    onChange: (sort: DisplaySort) => void
  }
  density?: {
    value: DisplayDensity
    onChange: (density: DisplayDensity) => void
  }
  /** Table columns; medium and expanded only, phones show rows. */
  columns?: {
    options: readonly { id: string; label: string }[]
    value: readonly string[]
    onChange: (columns: string[]) => void
  }
  /** The page's secondary actions on compact (Phase 3's `secondary`). */
  actions?: readonly PageAction[]
}

const DENSITIES = [
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'compact', label: 'Compact' },
] as const

/**
 * The Display sheet (D12): how the list looks. An inspector overlay with id
 * `<resource>.display`, a sheet on phones. Layout and columns show only on
 * medium and expanded, because phones always use rows.
 */
export function DisplaySheet({
  resource,
  open,
  onOpenChange,
  layout,
  sort,
  density,
  columns,
  actions = [],
}: DisplaySheetProps) {
  const wide = useSizeClass() !== 'compact'
  const resolved = useResolvedActions(actions)
  const run = useRunAction()
  return (
    <Overlay
      id={`${resource}.display`}
      intent="inspector"
      open={open}
      onOpenChange={onOpenChange}
      title="Display"
      description="Choose how this list is sorted and shown."
      detents={[0.6, 1]}
    >
      <div data-slot="display-sheet" className="flex flex-col">
        {wide && layout ? (
          <section className="ds-display-section">
            <h3 className="ds-display-label">Layout</h3>
            <ListViewSwitcher value={layout.value} paramKey="layout" />
          </section>
        ) : null}
        {sort && sort.fields.length > 0 ? (
          <section className="ds-display-section">
            <h3 className="ds-display-label" id={`${resource}-sort`}>
              Sort
            </h3>
            <div className="flex gap-2">
              <NativeSelect
                aria-labelledby={`${resource}-sort`}
                className="min-w-0 flex-1"
                value={sort.value?.field ?? ''}
                onChange={(event) =>
                  sort.onChange(
                    event.target.value
                      ? {
                          field: event.target.value,
                          direction: sort.value?.direction ?? 'asc',
                        }
                      : null
                  )
                }
              >
                <NativeSelectOption value="">Default order</NativeSelectOption>
                {sort.fields.map((field) => (
                  <NativeSelectOption key={field.id} value={field.id}>
                    {field.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {sort.value ? (
                <SegmentedControl
                  ariaLabel="Sort direction"
                  value={sort.value.direction}
                  options={[
                    { value: 'asc', label: 'Ascending' },
                    { value: 'desc', label: 'Descending' },
                  ]}
                  onValueChange={(direction) =>
                    sort.onChange({ field: sort.value!.field, direction })
                  }
                />
              ) : null}
            </div>
          </section>
        ) : null}
        {density ? (
          <section className="ds-display-section">
            <h3 className="ds-display-label">Density</h3>
            <SegmentedControl
              ariaLabel="Density"
              value={density.value}
              options={DENSITIES}
              onValueChange={density.onChange}
            />
          </section>
        ) : null}
        {wide && columns ? (
          <section className="ds-display-section">
            <h3 className="ds-display-label">Columns</h3>
            {columns.options.map((option) => {
              const checked = columns.value.includes(option.id)
              return (
                <label key={option.id} className="flex items-center gap-2">
                  <Checkbox
                    checked={checked}
                    disabled={checked && columns.value.length === 1}
                    onCheckedChange={(next) =>
                      columns.onChange(
                        next
                          ? [...columns.value, option.id]
                          : columns.value.filter((id) => id !== option.id)
                      )
                    }
                  />
                  {option.label}
                </label>
              )
            })}
          </section>
        ) : null}
        {resolved.length > 0 ? (
          <section className="ds-display-section">
            <h3 className="ds-display-label">Actions</h3>
            {resolved.map((action) => (
              <Button
                key={action.id}
                type="button"
                variant={
                  action.tone === 'destructive' ? 'destructive' : 'outline'
                }
                disabled={action.disabled}
                data-action-id={action.id}
                onClick={() => {
                  onOpenChange(false)
                  run(action)
                }}
              >
                {action.label}
              </Button>
            ))}
          </section>
        ) : null}
      </div>
    </Overlay>
  )
}

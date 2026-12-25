'use client'

import * as React from 'react'
import type { ViewLayout } from '@876/projects/views'

import type { ResourceViewController } from '@/components/ui/views/use-resource-view'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'

type DisplayController = Pick<
  ResourceViewController,
  | 'resource'
  | 'activeSort'
  | 'activeGroupBy'
  | 'layout'
  | 'setSort'
  | 'setGroupBy'
  | 'setLayout'
>

const LAYOUT_LABELS: Record<ViewLayout, string> = {
  table: 'Table',
  list: 'List',
  board: 'Board',
  calendar: 'Calendar',
  timeline: 'Timeline',
  gallery: 'Gallery',
}

/** Sort, group and layout of the view being edited. */
export function ViewDisplayMenu({ view }: { view: DisplayController }) {
  const [open, setOpen] = React.useState(false)
  const trigger = React.useRef<HTMLButtonElement>(null)
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        size="sm"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        Display
      </Button>
      <Overlay
        id="views.display"
        intent="picker"
        open={open}
        onOpenChange={setOpen}
        title="Display"
        anchor={trigger}
        detents={[0.5, 1]}
      >
        <ViewDisplayFields view={view} />
      </Overlay>
    </>
  )
}

function ViewDisplayFields({ view }: { view: DisplayController }) {
  const { resource } = view
  const sortable = resource.capabilities.sort
    ? resource.sortable.map((id) => ({
        id,
        label:
          resource.fieldsById[id]?.label ??
          resource.columnsById[id]?.label ??
          id,
      }))
    : []
  const groupable = resource.capabilities.grouping
    ? resource.fields.filter((field) => field.groupable)
    : []
  const layouts = resource.layouts.length > 1 ? resource.layouts : []
  const first = view.activeSort[0]
  if (!sortable.length && !groupable.length && !layouts.length)
    return (
      <p className="text-body text-fg-muted p-4">
        This list has no display options.
      </p>
    )
  return (
    <div className="flex flex-col gap-4 p-4">
      {layouts.length ? (
        <DisplayField
          label="Layout"
          value={view.layout}
          options={layouts.map((id) => ({ id, label: LAYOUT_LABELS[id] }))}
          onChange={(next) => view.setLayout(next as ViewLayout)}
        />
      ) : null}
      {sortable.length ? (
        <>
          <DisplayField
            label="Sort by"
            value={first?.field ?? ''}
            options={[{ id: '', label: 'View default' }, ...sortable]}
            onChange={(field) =>
              view.setSort(
                field ? [{ field, direction: first?.direction ?? 'asc' }] : []
              )
            }
          />
          <DisplayField
            label="Direction"
            value={first?.direction ?? 'asc'}
            disabled={!first}
            options={[
              { id: 'asc', label: 'Ascending' },
              { id: 'desc', label: 'Descending' },
            ]}
            onChange={(direction) =>
              first &&
              view.setSort([
                { field: first.field, direction: direction as 'asc' | 'desc' },
              ])
            }
          />
        </>
      ) : null}
      {groupable.length ? (
        <DisplayField
          label="Group by"
          value={view.activeGroupBy ?? ''}
          options={[{ id: '', label: 'No grouping' }, ...groupable]}
          onChange={(field) => view.setGroupBy(field || null)}
        />
      ) : null}
    </div>
  )
}

function DisplayField({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string
  value: string
  options: readonly { id: string; label: string }[]
  disabled?: boolean
  onChange: (value: string) => void
}) {
  return (
    <label className="text-body flex items-center justify-between gap-4">
      <span className="font-medium">{label}</span>
      <NativeSelect
        className="w-44"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </NativeSelect>
    </label>
  )
}

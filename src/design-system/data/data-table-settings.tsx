'use client'

import * as React from 'react'
import { VIEW_FILTER_LIMITS, type ViewDensity } from '@876/projects/views'

import {
  AdjustmentsHorizontalIcon,
  ArrowDownFromLine,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  GripVertical,
  PlusIcon,
  XIcon,
} from '@/components/ui/icons'
import type { ResourceViewController } from '@/components/ui/views/use-resource-view'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { Checkbox } from '@/design-system/forms/checkbox'
import { InlineSearchInput } from '@/design-system/forms/inline-search-input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Switch } from '@/design-system/forms/switch'
import { Button } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'

import { SegmentedControl } from './segmented-control'

type SettingsView = Pick<
  ResourceViewController,
  | 'resource'
  | 'activeColumns'
  | 'activeSort'
  | 'activeGroupBy'
  | 'density'
  | 'wrapText'
  | 'displayChanged'
  | 'setColumns'
  | 'setSort'
  | 'setGroupBy'
  | 'setDensity'
  | 'toggleWrapText'
  | 'resetDisplay'
>

const DENSITY_OPTIONS = [
  { value: 'comfortable' as const, label: 'Comfortable' },
  { value: 'compact' as const, label: 'Compact' },
]
const ROW =
  'flex min-h-9 items-center justify-between gap-3 px-4 max-md:min-h-11'
const FOCUS =
  'outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)'

function move<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]
  if (from >= 0 && to >= 0 && to < next.length)
    next.splice(to, 0, next.splice(from, 1)[0]!)
  return next
}

/**
 * The gear at the end of a table's header row: which fields show and in what
 * order, row height, wrapping, grouping and sorting. It changes what this
 * person sees now; saving the view keeps it. The dot says the table differs
 * from the view.
 */
export function DataTableSettings({
  view,
  onExport,
}: {
  view: SettingsView
  onExport?: () => void
}) {
  const [open, setOpen] = React.useState(false)
  const trigger = React.useRef<HTMLButtonElement>(null)
  const changed = view.displayChanged
  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={
          changed ? 'Table settings, changed from the view' : 'Table settings'
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        data-changed={changed || undefined}
        className={cn(
          'text-fg-muted hover:bg-hover hover:text-fg rounded-control relative inline-flex size-7 items-center justify-center opacity-0 transition-opacity group-hover/table-header:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 data-changed:opacity-100 [@media(hover:none)]:opacity-100',
          FOCUS
        )}
        onClick={() => setOpen(true)}
      >
        <AdjustmentsHorizontalIcon aria-hidden="true" className="size-4" />
        {changed ? (
          <span
            aria-hidden="true"
            className="bg-accent-solid absolute top-1 right-1 size-1.5 rounded-full"
          />
        ) : null}
      </button>
      <Overlay
        id="table.settings"
        intent="picker"
        open={open}
        onOpenChange={setOpen}
        title="Table settings"
        anchor={trigger}
        detents={[0.6, 1]}
      >
        <SettingsPanel
          view={view}
          onExport={
            onExport
              ? () => {
                  setOpen(false)
                  onExport()
                }
              : undefined
          }
        />
      </Overlay>
    </>
  )
}

function SettingsPanel({
  view,
  onExport,
}: {
  view: SettingsView
  onExport?: () => void
}) {
  const [page, setPage] = React.useState<'main' | 'fields'>('main')
  const fieldsButton = React.useRef<HTMLButtonElement>(null)
  const { resource } = view
  if (page === 'fields')
    return (
      <FieldsPage
        view={view}
        onBack={() => {
          setPage('main')
          requestAnimationFrame(() => fieldsButton.current?.focus())
        }}
      />
    )

  const groupable = resource.capabilities.grouping
    ? resource.fields.filter((field) => field.groupable)
    : []
  return (
    <div className="flex flex-col gap-1 py-2">
      {resource.capabilities.columns ? (
        <button
          ref={fieldsButton}
          type="button"
          className={cn(ROW, 'hover:bg-hover text-body w-full', FOCUS)}
          onClick={() => setPage('fields')}
        >
          Fields
          <span className="text-fg-muted flex items-center gap-1 tabular-nums">
            {view.activeColumns.length} of {resource.columns.length}
            <ChevronRight aria-hidden="true" className="size-4" />
          </span>
        </button>
      ) : null}
      {resource.capabilities.density ? (
        <div className={ROW}>
          <span className="text-body">Row height</span>
          <SegmentedControl<ViewDensity>
            ariaLabel="Row height"
            value={view.density}
            onValueChange={view.setDensity}
            options={DENSITY_OPTIONS}
          />
        </div>
      ) : null}
      <label className={cn(ROW, 'text-body')}>
        Wrap long text
        <Switch
          size="sm"
          checked={view.wrapText}
          onCheckedChange={() => view.toggleWrapText()}
        />
      </label>
      {groupable.length ? (
        <label className={cn(ROW, 'text-body')}>
          Group by
          <NativeSelect
            size="sm"
            className="w-40"
            value={view.activeGroupBy ?? ''}
            onChange={(event) => view.setGroupBy(event.target.value || null)}
          >
            <option value="">No grouping</option>
            {groupable.map((field) => (
              <option key={field.id} value={field.id}>
                {field.label}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
      {resource.capabilities.sort && resource.sortable.length ? (
        <SortRules view={view} />
      ) : null}
      <div className="border-line mt-1 flex items-center justify-between gap-2 border-t px-2 pt-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!view.displayChanged}
          onClick={view.resetDisplay}
        >
          Reset to view
        </Button>
        {onExport ? (
          <Button type="button" variant="ghost" size="sm" onClick={onExport}>
            <ArrowDownFromLine aria-hidden="true" />
            Export CSV
          </Button>
        ) : null}
      </div>
    </div>
  )
}

/** Up to three sort rules, in order. */
function SortRules({ view }: { view: SettingsView }) {
  const { resource, activeSort } = view
  const fields = resource.sortable.map((id) => ({
    id,
    label:
      resource.fieldsById[id]?.label ?? resource.columnsById[id]?.label ?? id,
  }))
  const free = fields.filter(
    (field) => !activeSort.some((rule) => rule.field === field.id)
  )
  return (
    <fieldset className="flex flex-col gap-1.5 px-4 py-1.5">
      <legend className="text-body float-left mb-1.5">Sort</legend>
      {activeSort.map((rule, index) => (
        <div key={rule.field} className="flex items-center gap-1">
          <NativeSelect
            size="sm"
            className="min-w-0 flex-1"
            aria-label={`Sort field ${index + 1}`}
            value={rule.field}
            onChange={(event) =>
              view.setSort(
                activeSort.map((item) =>
                  item === rule ? { ...item, field: event.target.value } : item
                )
              )
            }
          >
            {fields
              .filter(
                (field) => field.id === rule.field || free.includes(field)
              )
              .map((field) => (
                <option key={field.id} value={field.id}>
                  {field.label}
                </option>
              ))}
          </NativeSelect>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Sort ${index + 1}: ${
              rule.direction === 'asc' ? 'ascending' : 'descending'
            }, change direction`}
            onClick={() =>
              view.setSort(
                activeSort.map((item) =>
                  item === rule
                    ? {
                        ...item,
                        direction: item.direction === 'asc' ? 'desc' : 'asc',
                      }
                    : item
                )
              )
            }
          >
            {rule.direction === 'asc' ? (
              <ChevronUp aria-hidden="true" />
            ) : (
              <ChevronDown aria-hidden="true" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove sort ${index + 1}`}
            onClick={() =>
              view.setSort(activeSort.filter((item) => item !== rule))
            }
          >
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      ))}
      {free.length > 0 &&
      activeSort.length < VIEW_FILTER_LIMITS.maxSortFields ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() =>
            view.setSort([
              ...activeSort,
              { field: free[0]!.id, direction: 'asc' },
            ])
          }
        >
          <PlusIcon aria-hidden="true" />
          Add sort
        </Button>
      ) : null}
    </fieldset>
  )
}

/** Which fields show, and their order: shown fields first, each with a handle. */
function FieldsPage({
  view,
  onBack,
}: {
  view: SettingsView
  onBack: () => void
}) {
  const { resource, activeColumns, setColumns } = view
  const [query, setQuery] = React.useState('')
  const [dragged, setDragged] = React.useState<string | null>(null)
  const back = React.useRef<HTMLButtonElement>(null)
  React.useEffect(() => back.current?.focus(), [])

  const columns = [
    ...activeColumns.flatMap((id) => resource.columnsById[id] ?? []),
    ...resource.columns.filter((column) => !activeColumns.includes(column.id)),
  ].filter((column) =>
    column.label.toLowerCase().includes(query.trim().toLowerCase())
  )

  return (
    <div className="flex flex-col gap-2 py-2">
      <div className="flex items-center justify-between gap-2 px-2">
        <Button
          ref={back}
          type="button"
          variant="ghost"
          size="sm"
          onClick={onBack}
        >
          <ChevronLeft aria-hidden="true" />
          Fields
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={activeColumns.length === resource.columns.length}
          onClick={() =>
            setColumns([
              ...activeColumns,
              ...resource.columns
                .map((column) => column.id)
                .filter((id) => !activeColumns.includes(id)),
            ])
          }
        >
          Show all
        </Button>
      </div>
      <InlineSearchInput
        className="mx-4"
        ariaLabel="Find a field"
        placeholder="Find a field"
        value={query}
        onChange={setQuery}
      />
      <ul className="max-h-80 overflow-y-auto max-md:max-h-none">
        {columns.map((column) => {
          const index = activeColumns.indexOf(column.id)
          const shown = index >= 0
          // The last visible field stays.
          const locked =
            shown && (column.hideable === false || activeColumns.length === 1)
          return (
            <li
              key={column.id}
              className={cn(
                'hover:bg-hover flex min-h-9 items-center gap-2 px-4 max-md:min-h-11',
                dragged === column.id && 'opacity-50'
              )}
              onDragOver={(event) => {
                if (dragged && shown) event.preventDefault()
              }}
              onDrop={(event) => {
                event.preventDefault()
                if (dragged && shown)
                  setColumns(
                    move(activeColumns, activeColumns.indexOf(dragged), index)
                  )
                setDragged(null)
              }}
            >
              <label className="text-body flex min-w-0 flex-1 items-center gap-3">
                <Checkbox
                  checked={shown}
                  disabled={locked}
                  onCheckedChange={(checked) =>
                    setColumns(
                      checked
                        ? [...activeColumns, column.id]
                        : activeColumns.filter((id) => id !== column.id)
                    )
                  }
                />
                <span className="truncate">{column.label}</span>
              </label>
              {shown ? (
                <button
                  type="button"
                  draggable
                  aria-label={`Move ${column.label}, use the arrow keys`}
                  className={cn(
                    'text-fg-faint rounded-control flex size-7 cursor-grab items-center justify-center',
                    FOCUS
                  )}
                  onDragStart={(event) => {
                    setDragged(column.id)
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', column.id)
                  }}
                  onDragEnd={() => setDragged(null)}
                  onKeyDown={(event) => {
                    const step =
                      event.key === 'ArrowUp'
                        ? -1
                        : event.key === 'ArrowDown'
                          ? 1
                          : 0
                    if (!step) return
                    event.preventDefault()
                    setColumns(move(activeColumns, index, index + step))
                  }}
                >
                  <GripVertical aria-hidden="true" className="size-4" />
                </button>
              ) : null}
            </li>
          )
        })}
        {columns.length === 0 ? (
          <li className="text-body text-fg-muted px-4 py-3">
            No matching fields
          </li>
        ) : null}
      </ul>
    </div>
  )
}

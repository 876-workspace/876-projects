'use client'

import * as React from 'react'

import { XIcon } from '@/components/ui/icons'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { Button } from '@/design-system/primitives/button'

/** An action a list page offers for the selected rows. */
interface DataTableBulkAction<TData> {
  id: string
  label: string
  /** Destructive actions ask for confirmation before they run. */
  destructive?: boolean
  /** Limits the action and its confirmation to applicable rows. */
  eligible?: (row: TData) => boolean
  /** Runs with the selected rows; `clear` empties the selection. */
  onSelect: (rows: TData[], clear: () => void) => void | Promise<void>
}

/**
 * Floating bar at the bottom centre of the list while rows are selected: the
 * count, the page's actions and a button that clears the selection. It sits
 * above the list footer, which floats at the same edge.
 */
function DataTableActionBar<TData>({
  rows,
  actions,
  onClear,
}: {
  rows: TData[]
  actions: readonly DataTableBulkAction<TData>[]
  onClear: () => void
}) {
  const [confirming, setConfirming] =
    React.useState<DataTableBulkAction<TData> | null>(null)

  if (rows.length === 0) return null

  const rowsFor = (action: DataTableBulkAction<TData>) =>
    action.eligible ? rows.filter(action.eligible) : rows
  const confirmingCount = confirming ? rowsFor(confirming).length : 0

  return (
    <>
      <div
        role="toolbar"
        aria-label="Selected rows"
        data-console-ds=""
        data-slot="data-table-action-bar"
        className="bg-raised border-line shadow-raised text-body text-fg fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-(--console-radius-panel) border px-3 py-2"
      >
        <span role="status" className="px-1 font-medium tabular-nums">
          {rows.length} selected
        </span>
        {actions
          .filter((action) => rowsFor(action).length > 0)
          .map((action) => (
            <Button
              key={action.id}
              type="button"
              size="sm"
              variant={action.destructive ? 'destructive' : 'outline'}
              onClick={() =>
                action.destructive
                  ? setConfirming(action)
                  : void action.onSelect(rowsFor(action), onClear)
              }
            >
              {action.label}
            </Button>
          ))}
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="Clear selection"
          onClick={onClear}
        >
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <Overlay
        id="table.bulk-confirm"
        intent="confirm"
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null)
        }}
        title={`${confirming?.label ?? ''} ${confirmingCount} selected?`}
        description={`This applies to ${confirmingCount} selected ${
          confirmingCount === 1 ? 'row' : 'rows'
        }.`}
        submit={{
          label: confirming?.label ?? '',
          destructive: true,
          onSelect: () => {
            const action = confirming
            setConfirming(null)
            if (action) void action.onSelect(rowsFor(action), onClear)
          },
        }}
      />
    </>
  )
}

export { DataTableActionBar, type DataTableBulkAction }

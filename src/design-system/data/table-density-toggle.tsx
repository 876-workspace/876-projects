'use client'

import { cn } from '@/lib/utils'
import { useTableDensity, type TableDensity } from './table-density.js'

const DENSITY_LABELS: Record<TableDensity, string> = {
  comfortable: 'Comfortable',
  compact: 'Compact',
}

/**
 * Comfortable / Compact row density toggle, as a segmented control (Console D04).
 * Desktop only: phones always render list rows.
 */
export function TableDensityToggle({
  value,
  onChange,
  disabled,
  className,
}: {
  value: TableDensity
  onChange: (density: TableDensity) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <div
      data-slot="table-density-toggle"
      role="group"
      aria-label="Row density"
      className={cn(
        'projects-segmented h-control-sm shrink-0 max-sm:hidden',
        className
      )}
    >
      {(['comfortable', 'compact'] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          disabled={disabled}
          onClick={() => {
            if (option !== value) onChange(option)
          }}
          className="projects-segment text-small outline-none focus-visible:ring-2 focus-visible:ring-(--projects-focus)"
        >
          {DENSITY_LABELS[option]}
        </button>
      ))}
    </div>
  )
}

/**
 * Self-contained density toggle backed by `useTableDensity`.
 */
export function StoredTableDensityToggle({
  storageKey,
  initial = 'comfortable',
  onDensity,
  className,
}: {
  storageKey: string
  initial?: TableDensity
  onDensity?: (density: TableDensity) => void
  className?: string
}) {
  const [density, setDensity] = useTableDensity(storageKey, initial)

  return (
    <TableDensityToggle
      value={density}
      onChange={(next) => {
        setDensity(next)
        onDensity?.(next)
      }}
      className={className}
    />
  )
}

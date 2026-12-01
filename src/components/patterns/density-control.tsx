'use client'

import { useCallback, useEffect, useState } from 'react'

import { SegmentedControl } from '@/design-system/data/segmented-control'
import {
  COMPACT_VIEW_REF,
  densityFromPreference,
  densityResource,
  type DensityList,
  type TableDensity,
} from '@/design-system/data/table-density'
import { useViewPreference } from '@/design-system/data/use-view-preference'
import { readStoredViewPreference } from '@/lib/client/view-preferences'
import { cn } from '@/lib/utils'

const DENSITY_OPTIONS = [
  { value: 'comfortable' as const, label: 'Comfortable' },
  { value: 'compact' as const, label: 'Compact' },
]

/**
 * Stored table density state backed by Console's `table-density` and
 * `useViewPreference` modules. Starts at `initial` on SSR and hydrates from
 * stored view preferences on mount.
 */
export function useListDensity(
  list: DensityList,
  initial: TableDensity = 'comfortable'
): [TableDensity, (next: TableDensity) => void, boolean] {
  const resource = densityResource(list)
  const { preference, pending, update } = useViewPreference(
    resource,
    initial === 'compact'
      ? { defaultViewRef: COMPACT_VIEW_REF, favoriteViewRefs: [] }
      : undefined
  )
  const [hydratedDensity, setHydratedDensity] = useState<TableDensity | null>(
    null
  )

  useEffect(() => {
    const stored = readStoredViewPreference(resource)
    if (stored) setHydratedDensity(densityFromPreference(stored))
  }, [resource])

  const density =
    preference.defaultViewRef !== null
      ? densityFromPreference(preference)
      : (hydratedDensity ?? initial)

  const setDensity = useCallback(
    (next: TableDensity) => {
      setHydratedDensity(next)
      void update(
        next === 'compact' ? 'set-default' : 'clear-default',
        next === 'compact' ? COMPACT_VIEW_REF : undefined
      )
    },
    [update]
  )

  return [density, setDensity, pending]
}

/**
 * Comfortable / Compact row density switch built on Console's
 * `SegmentedControl`. Desktop only: phones render list rows.
 */
export function DensityControl({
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
    <SegmentedControl
      ariaLabel="Row density"
      value={value}
      onValueChange={onChange}
      options={DENSITY_OPTIONS.map((option) => ({ ...option, disabled }))}
      className={cn('h-(--console-control-sm) shrink-0 max-md:hidden', className)}
    />
  )
}

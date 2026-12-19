'use client'

import { AdjustmentsHorizontalIcon, Funnel } from '@/components/ui/icons'

/**
 * The compact list's two pills under the large title (D12): Filter, with
 * the number of conditions applied, and Display. Each opens an inspector
 * overlay: the filter builder and the Display sheet.
 */
export function ListPills({
  filterCount,
  onFilter,
  onDisplay,
}: {
  filterCount: number
  onFilter: () => void
  onDisplay: () => void
}) {
  return (
    <div data-slot="list-pills" className="ds-list-pills">
      <button
        type="button"
        data-slot="list-pill-filter"
        aria-haspopup="dialog"
        aria-label={filterCount ? `Filter, ${filterCount} applied` : 'Filter'}
        className="ds-list-pill"
        onClick={onFilter}
      >
        <Funnel aria-hidden="true" />
        Filter
        {filterCount ? (
          <span className="ds-list-pill-count">· {filterCount}</span>
        ) : null}
      </button>
      <button
        type="button"
        data-slot="list-pill-display"
        aria-haspopup="dialog"
        className="ds-list-pill"
        onClick={onDisplay}
      >
        <AdjustmentsHorizontalIcon aria-hidden="true" />
        Display
      </button>
    </div>
  )
}

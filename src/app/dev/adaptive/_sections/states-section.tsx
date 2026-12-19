'use client'

import {
  AccessState,
  EmptyState,
  ErrorState,
  NoResultsState,
  OfflineState,
} from '@/design-system/adaptive/states/list-states'

/** Every list state on fixture copy, as a list page shows it (Console D12). */
export function StatesSection() {
  return (
    <section aria-labelledby="states-heading" className="flex flex-col gap-4">
      <h2 id="states-heading" className="text-heading text-fg">
        States
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <EmptyState
          title="No issues yet"
          description="Issues you create in this team show here."
          action={{ label: 'Create issue', onSelect: () => {} }}
        />
        <NoResultsState onClear={() => {}} />
        <ErrorState onRetry={() => {}} />
        <AccessState section="Reports" />
        <OfflineState onRetry={() => {}} />
      </div>
    </section>
  )
}

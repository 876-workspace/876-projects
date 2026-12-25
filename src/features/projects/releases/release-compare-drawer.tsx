'use client'

import { EntityChip } from '@/components/patterns/entity-chip'
import type { ReleaseCompareData } from './release-helpers.js'
import { Sheet, SheetContent, SheetTitle } from '@/design-system/overlays/sheet'
import { Callout } from '@/design-system/data/callout'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { Spinner } from '@/components/ui/components/spinner'

export function ReleaseCompareDrawer({
  open,
  onOpenChange,
  loading = false,
  error = null,
  data,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  loading?: boolean
  error?: string | null
  data: ReleaseCompareData | null
}) {
  const title = data
    ? `${data.unit}: ${data.from} → ${data.to}`
    : 'Compare releases'

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <div className="space-y-6 p-6">
          <SheetTitle>{title}</SheetTitle>

          {error ? (
            <Callout tone="negative" role="alert">
              {error}
            </Callout>
          ) : null}

          {loading ? (
            <p className="text-fg-muted text-small">
              <Spinner aria-label="Loading comparison" />
            </p>
          ) : data ? (
            <div className="space-y-6">
              <section aria-label="Changes" className="space-y-2">
                <h3 className="text-fg text-small font-medium">Changes</h3>
                {data.changes.length === 0 ? (
                  <p className="text-fg-muted text-caption">
                    No change entries recorded between these versions.
                  </p>
                ) : (
                  <ul className="divide-line border-line divide-y border-y">
                    {data.changes.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-start justify-between gap-3 py-2 text-sm"
                      >
                        <span className="text-fg min-w-0">{entry.summary}</span>
                        <EntityChip className="shrink-0">
                          {entry.category}
                        </EntityChip>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="Breaking" className="space-y-2">
                <h3 className="text-fg text-small font-medium">Breaking</h3>
                {data.breaking.length === 0 ? (
                  <p className="text-fg-muted text-caption">None</p>
                ) : (
                  <ul className="divide-line border-line divide-y border-y">
                    {data.breaking.map((entry) => (
                      <li key={entry.id} className="py-2 text-sm">
                        {entry.summary}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="Migrations" className="space-y-2">
                <h3 className="text-fg text-small font-medium">Migrations</h3>
                {data.migrations.length === 0 ? (
                  <p className="text-fg-muted text-caption">None</p>
                ) : (
                  <ul className="divide-line border-line divide-y border-y">
                    {data.migrations.map((migration) => (
                      <li
                        key={migration}
                        className="py-2 font-mono text-xs break-all"
                      >
                        {migration}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="Packages" className="space-y-2">
                <h3 className="text-fg text-small font-medium">Packages</h3>
                {data.packages.length === 0 ? (
                  <p className="text-fg-muted text-caption">
                    No package version changes.
                  </p>
                ) : (
                  <ul className="divide-line border-line divide-y border-y">
                    {data.packages.map((pkg) => (
                      <li
                        key={pkg.package}
                        className="flex items-center justify-between gap-3 py-2 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="text-fg truncate font-mono text-xs">
                            {pkg.package}
                          </p>
                          <p className="text-fg-muted font-mono text-xs tabular-nums">
                            {pkg.fromVersion ?? '—'} → {pkg.toVersion ?? '—'}
                          </p>
                        </div>
                        <EntityChip>{pkg.source}</EntityChip>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Select two releases to compare</EmptyTitle>
                <EmptyDescription>
                  Choose two versions from the table to inspect changes,
                  breaking items, migrations, and packages.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

'use client'

import { Page, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'
import { Button } from '@/design-system/primitives/button'

/** Stands in for a page whose connection dropped while it loads again. */
export function ReconnectingPage() {
  return (
    <Page role="status" aria-label="Reconnecting">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="mt-4 h-14 w-full" />
      <Skeleton className="mt-2 h-14 w-full" />
      <Skeleton className="mt-2 h-14 w-full" />
    </Page>
  )
}

/** Shown when the page still cannot load after several automatic retries. */
export function ConnectionLostPage({ retry }: { retry: () => void }) {
  return (
    <Page>
      <div className="flex max-w-xl flex-col gap-3 py-12">
        <PageTitle>This page could not load</PageTitle>
        <p className="text-fg-muted text-small">
          The connection to 876 Projects keeps dropping. Check your internet
          connection, then try again.
        </p>
        <div>
          <Button type="button" onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    </Page>
  )
}

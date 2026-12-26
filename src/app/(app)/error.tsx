'use client'
import { useReportBoundaryError } from '@/lib/use-report-boundary-error'
import { useConnectionRecovery } from '@/design-system/adaptive/pwa/use-connection-recovery'
import {
  ConnectionLostPage,
  ReconnectingPage,
} from '@/design-system/layout/connection-recovery-page'
import { useReloadOnChunkError } from '@/design-system/adaptive/pwa/chunk-reload'
import { Page, PageTitle } from '@/design-system/layout/page'
import { Button } from '@/design-system/primitives/button'

// Keeps the app shell mounted when a page below this layout throws while
// rendering, instead of escalating to global-error. It does not catch a throw
// from the layout beside it.
export default function ErrorBoundary({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useReportBoundaryError(error)
  // After a deploy, an open tab can ask for chunks that no longer exist.
  useReloadOnChunkError(error)
  const recovery = useConnectionRecovery(error, retry)
  if (recovery === 'reconnecting') return <ReconnectingPage />
  if (recovery === 'gave-up') return <ConnectionLostPage retry={retry} />
  return (
    <Page>
      <div className="flex max-w-xl flex-col gap-3 py-12">
        <PageTitle>Something went wrong</PageTitle>
        <p className="text-fg-muted text-small">
          This section could not be rendered.
        </p>
        {error.digest ? (
          <p className="text-fg-muted text-caption font-mono">
            Reference {error.digest}
          </p>
        ) : null}
        <div>
          <Button type="button" onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    </Page>
  )
}

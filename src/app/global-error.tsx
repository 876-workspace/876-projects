'use client'

import { useConnectionRecovery } from '@/design-system/adaptive/pwa/use-connection-recovery'
import { useReportBoundaryError } from '@/lib/use-report-boundary-error'

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useReportBoundaryError(error)
  // The shell itself is gone here, so only a full reload brings it back.
  const reload = () => window.location.reload()
  const recovery = useConnectionRecovery(error, reload)
  if (recovery === 'reconnecting')
    return (
      <html>
        <body>
          <p role="status">Reconnecting…</p>
        </body>
      </html>
    )
  return (
    <html>
      <body>
        <h1>Something went wrong</h1>
        <button type="button" onClick={recovery === 'gave-up' ? reload : retry}>
          Try again
        </button>
      </body>
    </html>
  )
}

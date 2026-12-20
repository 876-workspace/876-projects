'use client'

import { useReportBoundaryError } from '@/lib/use-report-boundary-error'

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useReportBoundaryError(error)
  return (
    <html>
      <body>
        <h1>Something went wrong</h1>
        <button type="button" onClick={retry}>
          Try again
        </button>
      </body>
    </html>
  )
}

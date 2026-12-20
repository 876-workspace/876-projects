'use client'

import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'

const reported = new WeakSet<Error>()

export function useReportBoundaryError(error: Error & { digest?: string }) {
  useEffect(() => {
    if (reported.has(error)) return
    reported.add(error)
    Sentry.captureException(error, {
      tags: { route: window.location.pathname, digest: error.digest },
    })
  }, [error])
}

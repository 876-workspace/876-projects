'use client'

import * as Sentry from '@sentry/nextjs'
import { useParams } from 'next/navigation'
import { useEffect, useEffectEvent } from 'react'

import { sendClientError } from '@/design-system/adaptive/pwa/client-error-report'

const reported = new WeakSet<Error>()

export function useReportBoundaryError(error: Error & { digest?: string }) {
  const params = useParams()
  const report = useEffectEvent((failure: Error & { digest?: string }) => {
    Sentry.captureException(failure, {
      tags: { route: window.location.pathname, digest: failure.digest },
    })
    sendClientError(failure, params ?? {})
  })

  useEffect(() => {
    if (reported.has(error)) return
    reported.add(error)
    report(error)
  }, [error])
}

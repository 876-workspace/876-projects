'use client'

import { useEffect, useRef } from 'react'
import { dailyReviewClient } from '@/lib/client/daily-review'

/**
 * Counts one daily human read when a Docs page actually opens in the browser.
 * Runs client-side once per page visit so SSR link prefetches do not inflate counts.
 */
export function DocsPageReadTracker({
  projectId,
  pageId,
}: {
  projectId: string
  pageId: string
}) {
  const recordedRef = useRef<string | null>(null)

  useEffect(() => {
    const key = `${projectId}:${pageId}`
    if (recordedRef.current === key) return
    recordedRef.current = key
    void dailyReviewClient.recordDocsPageRead(projectId, pageId).catch(() => {})
  }, [projectId, pageId])

  return null
}

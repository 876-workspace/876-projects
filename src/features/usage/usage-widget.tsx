'use client'

import type { ReactNode } from 'react'
import { InsightTile, type InsightState } from '@/design-system/insights'
import { UsageSheetBody } from './usage-sheet-body'
import { useUsageSummary } from './use-usage-summary'

/**
 * The usage sheet's content drawn inline as a dashboard tile, without the
 * ring. It reads its own summary so the numbers stay current.
 */
export function UsageWidget({
  title,
  size,
  caption,
  action,
}: {
  title: string
  size: 'compact' | 'standard' | 'wide'
  caption?: ReactNode
  action?: ReactNode
}) {
  const {
    summary,
    now,
    timeZone,
    refresh,
    refreshing,
    error,
    denied,
    loading,
  } = useUsageSummary()
  const state: InsightState = denied
    ? { kind: 'unavailable', reason: 'You do not have access to fleet usage.' }
    : error && !summary
      ? {
          kind: 'error',
          message: 'Usage could not be loaded.',
          onRetry: refresh,
        }
      : loading || !summary
        ? { kind: 'loading' }
        : summary.accounts.length === 0
          ? { kind: 'empty', message: 'No AI accounts connected.' }
          : { kind: 'ready' }
  return (
    <InsightTile
      title={title}
      size={size}
      period={caption}
      action={action}
      state={state}
    >
      {summary ? (
        <UsageSheetBody
          summary={summary}
          now={now}
          timeZone={timeZone}
          onRefresh={refresh}
          refreshing={refreshing}
          showHeader={false}
        />
      ) : null}
    </InsightTile>
  )
}

'use client'

import type { ReactNode } from 'react'
import { useShellChrome } from '@/components/shell/shell-chrome'
import { InsightTile, type InsightState } from '@/design-system/insights'
import type { UsageSummaryState } from '@/types/usage'
import { UsageSheetBody } from './usage-sheet-body'
import { useUsageSummary } from './use-usage-summary'

type UsageWidgetProps = {
  title: string
  size: 'compact' | 'standard' | 'wide'
  caption?: ReactNode
  action?: ReactNode
}

function tileState({
  phase,
  summary,
  refresh,
}: UsageSummaryState): InsightState {
  if (phase === 'denied')
    return {
      kind: 'unavailable',
      reason: 'You do not have access to fleet usage.',
    }
  if (phase === 'failed')
    return {
      kind: 'error',
      message: 'Usage could not be loaded.',
      onRetry: refresh,
    }
  if (!summary) return { kind: 'loading' }
  if (summary.accounts.length === 0)
    return { kind: 'empty', message: 'No AI accounts connected.' }
  return { kind: 'ready' }
}

/**
 * The usage sheet's content drawn inline as a dashboard tile, without the
 * ring. It reads its own summary so the numbers stay current.
 */
export function UsageWidget(props: UsageWidgetProps) {
  const viewer = useShellChrome()?.viewer ?? null
  return (
    <ViewerUsageWidget
      key={JSON.stringify([viewer?.orgId, viewer?.userId])}
      viewer={viewer}
      {...props}
    />
  )
}

function ViewerUsageWidget({
  viewer,
  title,
  size,
  caption,
  action,
}: UsageWidgetProps & { viewer: Parameters<typeof useUsageSummary>[0] }) {
  const usage = useUsageSummary(viewer)
  return (
    <InsightTile
      title={title}
      size={size}
      period={caption}
      action={action}
      state={tileState(usage)}
    >
      {usage.summary ? (
        <UsageSheetBody
          summary={usage.summary}
          now={usage.now}
          timeZone={usage.timeZone}
          onRefresh={usage.refresh}
          refreshing={usage.refreshing}
          refreshFailed={usage.refreshFailed}
          showHeader={false}
        />
      ) : null}
    </InsightTile>
  )
}

'use client'

import type { RefObject } from 'react'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import type { UsageSummaryState } from '@/types/usage'
import { UsageSheetBody } from './usage-sheet-body'
import { UsageSheetStatus } from './usage-sheet-status'

/**
 * The usage sheet the ring opens (Console D04): a picker, so a bottom sheet
 * on phones, at 62% height and draggable to full, and a popover anchored to
 * the ring on wider screens. Both render `UsageSheetBody`, or why there is no
 * usage to show.
 */
export function UsageSheet({
  usage,
  open,
  onOpenChange,
  anchor,
}: {
  usage: UsageSummaryState
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The ring the popover grows out of. */
  anchor: RefObject<HTMLElement | null>
}) {
  const compact = useIsCompact()
  return (
    <Overlay
      id="usage.sheet"
      intent="picker"
      open={open}
      onOpenChange={onOpenChange}
      title="Usage"
      description="Limits for your AI accounts"
      anchor={anchor}
      detents={[0.62, 1]}
    >
      {usage.summary ? (
        <UsageSheetBody
          summary={usage.summary}
          now={usage.now}
          timeZone={usage.timeZone}
          onRefresh={usage.refresh}
          refreshing={usage.refreshing}
          refreshFailed={usage.refreshFailed}
          inset={compact}
        />
      ) : (
        <UsageSheetStatus
          phase={usage.phase === 'loading' ? 'loading' : 'failed'}
          offline={usage.offline}
          refreshing={usage.refreshing}
          onRetry={usage.refresh}
        />
      )}
    </Overlay>
  )
}

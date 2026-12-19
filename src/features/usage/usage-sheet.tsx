'use client'

import type { RefObject } from 'react'
import type { FleetUsageSummary } from '@876/projects/contracts'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { UsageSheetBody } from './usage-sheet-body'

/**
 * The usage sheet the ring opens (Console D04): a picker, so a bottom sheet
 * on phones, at 62% height and draggable to full, and a popover anchored to
 * the ring on wider screens. Both render `UsageSheetBody`.
 */
export function UsageSheet({
  summary,
  now,
  timeZone,
  open,
  onOpenChange,
  onRefresh,
  refreshing,
  anchor,
}: {
  summary: FleetUsageSummary
  now: number
  timeZone?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onRefresh?: () => void
  refreshing?: boolean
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
      <UsageSheetBody
        summary={summary}
        now={now}
        timeZone={timeZone}
        onRefresh={onRefresh}
        refreshing={refreshing}
        inset={compact}
      />
    </Overlay>
  )
}

'use client'

import { useState, type RefObject } from 'react'
import { Info, RefreshCw } from '@/components/ui/icons'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import type { UsageSummaryState } from '@/types/usage'
import { UsageSheetBody } from './usage-sheet-body'
import { UsageSheetStatus } from './usage-sheet-status'

/**
 * The usage sheet the ring opens (Console D04): a picker, so a bottom sheet
 * on phones, at 62% height and draggable to full, and a popover anchored to
 * the ring on wider screens. The overlay draws the one header, with refresh
 * and about; the content is the same on both.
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
  const [about, setAbout] = useState(false)
  return (
    <Overlay
      id="usage.sheet"
      intent="picker"
      size="md"
      open={open}
      onOpenChange={onOpenChange}
      title="Usage"
      description="Limits for your AI accounts"
      anchor={anchor}
      detents={[0.62, 1]}
      headerActions={[
        {
          id: 'refresh',
          label: 'Refresh usage',
          icon: <RefreshCw aria-hidden />,
          onSelect: usage.refresh,
          busy: usage.refreshing,
        },
        {
          id: 'about',
          label: 'About usage readings',
          icon: <Info aria-hidden />,
          onSelect: () => setAbout((shown) => !shown),
          pressed: about,
        },
      ]}
    >
      {usage.summary ? (
        <UsageSheetBody
          summary={usage.summary}
          now={usage.now}
          timeZone={usage.timeZone}
          old={usage.old}
          refreshFailed={usage.refreshFailed}
          about={about}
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

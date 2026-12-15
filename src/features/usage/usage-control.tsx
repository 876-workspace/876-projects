'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { UsageRing } from './usage-ring'
import { UsageSheet } from './usage-sheet'
import { useUsageSummary } from './use-usage-summary'

/**
 * The header's usage control: the ring and the sheet it opens. Renders
 * nothing until the server has answered, for viewers who may not see the
 * fleet, and when there are no accounts. With accounts but no fresh reading
 * the ring is dashed.
 */
export function UsageControl({ className }: { className?: string }) {
  const { summary, now, timeZone, refresh, refreshing } = useUsageSummary()
  const [open, setOpen] = useState(false)
  if (!summary || summary.accounts.length === 0) return null
  return (
    <UsageSheet
      summary={summary}
      now={now}
      timeZone={timeZone}
      open={open}
      onOpenChange={setOpen}
      onRefresh={refresh}
      refreshing={refreshing}
      trigger={<UsageRing summary={summary} className={cn(className)} />}
    />
  )
}

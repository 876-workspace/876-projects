'use client'

import { useState, type ReactElement } from 'react'
import type { FleetUsageSummary } from '@876/projects/contracts'
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
  BottomSheetTrigger,
} from '@/components/shell/bottom-sheet'
import { useIsMobile } from '@/components/ui/hooks/use-mobile'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'
import { cn } from '@/lib/utils'
import { UsageSheetBody } from './usage-sheet-body'

/**
 * The usage sheet around its trigger (the ring): a bottom sheet on phones, at
 * half height with a button to open it to full height, and a 360 px popover
 * anchored to the trigger on desktop. Both render `UsageSheetBody`.
 */
export function UsageSheet({
  summary,
  now,
  timeZone,
  open,
  onOpenChange,
  onRefresh,
  refreshing,
  trigger,
}: {
  summary: FleetUsageSummary
  now: number
  timeZone?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onRefresh?: () => void
  refreshing?: boolean
  trigger: ReactElement
}) {
  const phone = useIsMobile()
  const [full, setFull] = useState(false)
  const body = (inset: boolean) => (
    <UsageSheetBody
      summary={summary}
      now={now}
      timeZone={timeZone}
      onRefresh={onRefresh}
      refreshing={refreshing}
      inset={inset}
    />
  )
  if (phone)
    return (
      <BottomSheet
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next)
          if (!next) setFull(false)
        }}
      >
        <BottomSheetTrigger render={trigger} />
        <BottomSheetContent
          full={full}
          closeClassName="right-auto left-3.5"
          className={cn('px-4 pt-4 pb-6', !full && 'max-h-[62dvh]')}
          aria-describedby={undefined}
        >
          <BottomSheetTitle className="sr-only">Usage</BottomSheetTitle>
          <BottomSheetDescription className="sr-only">
            Limits for your AI accounts
          </BottomSheetDescription>
          <div className="pt-8">{body(true)}</div>
          <button
            type="button"
            onClick={() => setFull((value) => !value)}
            className="text-fg-muted text-caption focus-visible:outline-info mt-3 self-center rounded-full px-3 py-2 outline-none focus-visible:outline-2"
          >
            {full ? 'Show less' : 'Show more'}
          </button>
        </BottomSheetContent>
      </BottomSheet>
    )
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent
        align="end"
        aria-label="Usage"
        className="max-h-[min(80dvh,640px)] w-[360px] overflow-y-auto"
      >
        {body(false)}
      </PopoverContent>
    </Popover>
  )
}

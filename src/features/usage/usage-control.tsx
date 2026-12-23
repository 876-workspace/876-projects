'use client'

import { useRef, useState } from 'react'
import type { UsageViewer } from '@/types/usage'
import { UsageRing } from './usage-ring'
import { UsageSheet } from './usage-sheet'
import { useUsageSummary } from './use-usage-summary'

/**
 * The usage control: the ring and the sheet it opens. On phones it sits in
 * the top bar's status slot. It keeps its place while usage loads and when it
 * cannot be loaded, and renders nothing only for a viewer who may not see the
 * fleet or when there are no accounts. Key it on the viewer.
 */
export function UsageControl({
  viewer,
  className,
}: {
  viewer: UsageViewer
  className?: string
}) {
  const usage = useUsageSummary(viewer)
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  if (usage.phase === 'denied' || usage.summary?.accounts.length === 0)
    return null
  return (
    <>
      <UsageRing
        ref={anchor}
        summary={usage.summary}
        phase={usage.phase}
        old={usage.old}
        now={usage.now}
        onOpen={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={className}
      />
      <UsageSheet
        usage={usage}
        open={open}
        onOpenChange={setOpen}
        anchor={anchor}
      />
    </>
  )
}

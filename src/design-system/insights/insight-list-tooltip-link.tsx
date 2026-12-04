'use client'

import type * as React from 'react'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'

/** A list row link that explains itself on hover and focus. */
export function InsightListTooltipLink({
  tooltip,
  children,
  ...props
}: React.ComponentProps<'a'> & { tooltip: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger render={<a {...props} />}>
          {children}
          <span className="sr-only">{tooltip}</span>
        </TooltipTrigger>
        <TooltipContent className="rounded-control max-w-64">
          {tooltip}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

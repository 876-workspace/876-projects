'use client'

import { ChevronLeftIcon, XMarkIcon } from '../icons'
import { cn } from '../lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/tooltip'
import { RecordCollectionLink } from './record-collection-navigation'

/** Look of every record close control: a round, red 32px button. */
export const recordCloseButtonClassName =
  'bg-destructive/10 text-destructive hover:bg-destructive hover:text-on-tone focus-visible:ring-destructive/40 inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-colors duration-150 outline-none focus-visible:ring-3 print:hidden'

/**
 * The close control of a record page: a round red button that links back to
 * the collection, keeping the collection's view and filters.
 */
export function RecordCloseButton({
  href,
  recordType,
  label,
  className,
}: {
  href: string
  /** Names what closes, e.g. "customer", for the accessible label. */
  recordType?: string
  /** Overrides the accessible label entirely. */
  label?: string
  className?: string
}) {
  const ariaLabel = label ?? (recordType ? `Close ${recordType}` : 'Close')
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <RecordCollectionLink
            href={href}
            aria-label={ariaLabel}
            data-slot="record-close-button"
            className={cn(recordCloseButtonClassName, className)}
          />
        }
      >
        <XMarkIcon
          aria-hidden
          data-slot="record-close-icon"
          className="size-4"
        />
        {/* A host's phone layout shows this and turns the control into "back". */}
        <ChevronLeftIcon
          aria-hidden
          data-slot="record-back-icon"
          className="hidden"
        />
      </TooltipTrigger>
      <TooltipContent>Close</TooltipContent>
    </Tooltip>
  )
}

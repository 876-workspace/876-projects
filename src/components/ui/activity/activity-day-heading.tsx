import { cn } from '../lib/utils'
import { RailSegment, type RailColumn, type RailEnd } from './activity-rail'

/**
 * Sits in the content column; the rail passes through its row so the line reads as continuous.
 * A sticky heading paints `--activity-heading-background` (default: the page background) so entries
 * scrolling beneath it stay hidden. A host on another surface sets the property to that surface,
 * so the heading reads as plain text rather than a band.
 */
export function ActivityDayHeading({
  heading,
  first,
  next,
  column,
  sticky = false,
}: {
  heading: string
  first: boolean
  /** The marker of the entry under this heading, where the rail piece stops. */
  next: RailEnd
  column: RailColumn
  sticky?: boolean
}) {
  return (
    <li
      className={cn(
        'relative col-span-2 grid grid-cols-subgrid',
        sticky &&
          'sticky top-0 z-10 bg-[var(--activity-heading-background,var(--background))]'
      )}
      role="presentation"
    >
      {first ? null : <RailSegment start="top" end={next} column={column} />}
      <h3
        className={cn(
          'text-muted-foreground col-start-2 pb-3 text-[11px] leading-5 font-semibold tracking-wider uppercase',
          first ? 'pt-0' : 'pt-5'
        )}
      >
        {heading}
      </h3>
    </li>
  )
}

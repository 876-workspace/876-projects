import { cn } from '../lib/utils'
import type { ActivityVariant } from './types'

/**
 * A row's piece of the rail. Every row draws its own piece, so the line keeps 6 px clear above and
 * below every marker. A detailed row's disc fills 0 to 36 px; in compact and execution rows an icon
 * fills 0 to 20 px and a circle 6 to 14 px, so the rail runs longer next to a circle.
 * - `start`: where the piece begins in this row — under its disc, icon or circle, or at the top
 *   (a day heading).
 * - `end`: where it stops — above the next row's marker, at the bottom of this row (a day heading
 *   follows), or fading out because older activity follows.
 * - `column`: the marker column the line is centred in: 36 px (detailed) or 20 px.
 */
export type RailStart = 'disc' | 'icon' | 'circle' | 'top'
export type RailEnd = 'disc' | 'icon' | 'circle' | 'bottom' | 'fade'
export type RailColumn = 'wide' | 'narrow'
export type RailSegmentProps = {
  start: RailStart
  end: RailEnd
  column: RailColumn
}

const START_CLASSES: Record<RailStart, string> = {
  disc: 'top-[42px]',
  icon: 'top-[26px]',
  circle: 'top-[20px]',
  top: 'top-0',
}

// The next row's marker starts 0 px (disc or icon) or 6 px (circle) below this row's bottom edge.
const END_CLASSES: Record<RailEnd, string> = {
  disc: 'bottom-1.5',
  icon: 'bottom-1.5',
  circle: 'bottom-0',
  bottom: 'bottom-0',
  fade: 'bottom-0 [mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)]',
}

const COLUMN_CLASSES: Record<RailColumn, string> = {
  wide: 'left-[17px]',
  narrow: 'left-[9px]',
}

/** A 2 px line centred in the marker column. The parent row must be `relative`. */
export function RailSegment({ start, end, column }: RailSegmentProps) {
  return (
    <span
      aria-hidden="true"
      data-activity-rail=""
      className={cn(
        // `--border` alone fades into the page; the muted foreground at low opacity stays visible
        // on both the light and the dark background.
        'bg-muted-foreground/25 pointer-events-none absolute w-0.5 rounded-full',
        COLUMN_CLASSES[column],
        START_CLASSES[start],
        END_CLASSES[end]
      )}
    />
  )
}

/** Detailed rows sit on 36 px tinted discs; compact and execution rows keep 20 px markers. */
export function markerColumn(variant: ActivityVariant): RailColumn {
  return variant === 'detailed' ? 'wide' : 'narrow'
}

/** The list grid: the marker column, then the content column. */
export const ACTIVITY_LIST_CLASSES: Record<RailColumn, string> = {
  wide: 'grid max-w-3xl grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3',
  narrow: 'grid max-w-3xl grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3',
}

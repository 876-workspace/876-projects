import { Skeleton } from '../components/skeleton'
import { cn } from '../lib/utils'
import { ACTIVITY_LIST_CLASSES, markerColumn } from './activity-rail'
import type { ActivityVariant } from './types'

const ROWS = 4

/** The loaded grid with grey bars, so nothing jumps when data arrives. */
export function ActivitySkeleton({
  label,
  variant,
}: {
  label: string
  variant: ActivityVariant
}) {
  const column = markerColumn(variant)
  return (
    <ol
      aria-busy="true"
      aria-label={label}
      className={ACTIVITY_LIST_CLASSES[column]}
    >
      {Array.from({ length: ROWS }, (_, index) => (
        <li
          key={index}
          className={cn(
            'col-span-2 grid grid-cols-subgrid last:pb-0',
            column === 'wide' ? 'pb-5' : 'pb-4'
          )}
        >
          <Skeleton
            className={cn(
              'rounded-full',
              column === 'wide' ? 'size-9' : 'size-5'
            )}
          />
          <div
            className={cn(
              'flex flex-col gap-2',
              column === 'wide' ? 'pt-[11px]' : 'pt-[3px]'
            )}
          >
            <Skeleton className="h-3.5 w-[60%]" />
            <Skeleton className="h-3 w-[35%]" />
          </div>
        </li>
      ))}
    </ol>
  )
}

import { cn } from '../../lib/utils.js'

/**
 * Quiet pulsing placeholder block. Skeletons must reproduce the destination
 * structure — compose these, don't stack generic gray rectangles.
 */
export function ProjectsSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('bg-fg/[0.07] animate-pulse rounded-md', className)}
    />
  )
}

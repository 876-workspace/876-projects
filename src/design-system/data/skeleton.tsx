import { cn } from '@/lib/utils'

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-console-ds
      data-slot="skeleton"
      className={cn('bg-filled rounded-row animate-pulse', className)}
      {...props}
    />
  )
}

export { Skeleton }

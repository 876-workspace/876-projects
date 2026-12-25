import { OrgAvatar } from '@/design-system/primitives/org-avatar'
import { cn } from '@/lib/utils'

/**
 * A team's mark: a tinted tile with its initials, the same in lists, headers
 * and pickers. Decorative; the name beside it is the label.
 */
export function TeamMark({
  name,
  size = 'sm',
  className,
}: {
  name: string
  /** `sm` beside a row, `lg` in a record header. */
  size?: 'sm' | 'lg'
  className?: string
}) {
  return (
    <span aria-hidden="true" className="flex shrink-0">
      <OrgAvatar
        name={name}
        size={size === 'lg' ? 'lg' : 'sm'}
        className={cn(
          size === 'sm' && 'size-5 rounded-md text-[9px]',
          className
        )}
      />
    </span>
  )
}

import { Badge } from '@/components/ui/components/badge'
import type { IssuePriority } from '@876/projects/contracts'

export function formatIssuePriority(priority: IssuePriority): string {
  switch (priority) {
    case 'urgent':
      return 'Urgent'
    case 'high':
      return 'High'
    case 'medium':
      return 'Medium'
    case 'low':
      return 'Low'
    case 'none':
    default:
      return 'None'
  }
}

export function IssuePriorityBadge({
  priority,
  className,
  showDot = false,
}: {
  priority: IssuePriority
  className?: string
  showDot?: boolean
}) {
  const dotClass =
    priority === 'urgent'
      ? 'bg-destructive'
      : priority === 'high'
        ? 'bg-warning'
        : 'bg-muted-foreground'
  const badgeContent = (content: string) => (
    <>
      {showDot ? (
        <span
          aria-hidden="true"
          className={`size-1.5 shrink-0 rounded-full ${dotClass}`}
        />
      ) : null}
      {content}
    </>
  )

  switch (priority) {
    case 'urgent':
      return (
        <Badge variant="destructive" className={className}>
          {badgeContent('Urgent')}
        </Badge>
      )
    case 'high':
      return (
        <Badge variant="warning" className={className}>
          {badgeContent('High')}
        </Badge>
      )
    case 'medium':
      return (
        <Badge variant="secondary" className={className}>
          {badgeContent('Medium')}
        </Badge>
      )
    case 'low':
      return (
        <Badge variant="outline" className={className}>
          {badgeContent('Low')}
        </Badge>
      )
    case 'none':
    default:
      return (
        <Badge variant="outline" className={className}>
          {badgeContent('None')}
        </Badge>
      )
  }
}

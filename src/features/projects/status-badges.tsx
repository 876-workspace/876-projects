import { Badge } from '@/components/ui/components/badge'
import type { ProjectHealth, ProjectStatus } from '@876/projects/contracts'

export function formatIssueStatus(status: string): string {
  switch (status) {
    case 'backlog':
      return 'Backlog'
    case 'todo':
      return 'Todo'
    case 'in-progress':
      return 'In Progress'
    case 'in-review':
      return 'In Review'
    case 'done':
      return 'Done'
    case 'canceled':
      return 'Canceled'
    default:
      return status
        .replaceAll('-', ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase())
  }
}

export function IssueStatusBadge({
  status,
  label,
  className,
  showDot = false,
  dotColor,
}: {
  status: string
  label?: string
  className?: string
  showDot?: boolean
  dotColor?: string | null
}) {
  const content = label ?? formatIssueStatus(status)
  const dotClass =
    status === 'done'
      ? 'bg-success'
      : status === 'in-progress' || status === 'in-review'
        ? 'bg-info'
        : status === 'canceled'
          ? 'bg-muted-foreground/40'
          : 'bg-muted-foreground/60'
  const badgeContent = (
    <>
      {showDot ? (
        <span
          aria-hidden="true"
          className={`size-1.5 shrink-0 rounded-full ${dotColor ? '' : dotClass}`}
          style={dotColor ? { backgroundColor: dotColor } : undefined}
        />
      ) : null}
      {content}
    </>
  )

  switch (status) {
    case 'backlog':
      return (
        <Badge variant="secondary" className={className}>
          {badgeContent}
        </Badge>
      )
    case 'todo':
      return (
        <Badge variant="outline" className={className}>
          {badgeContent}
        </Badge>
      )
    case 'in-progress':
      return (
        <Badge variant="warning" className={className}>
          {badgeContent}
        </Badge>
      )
    case 'in-review':
      return (
        <Badge variant="info" className={className}>
          {badgeContent}
        </Badge>
      )
    case 'done':
      return (
        <Badge variant="success" className={className}>
          {badgeContent}
        </Badge>
      )
    case 'canceled':
      return (
        <Badge variant="secondary" className={className}>
          {badgeContent}
        </Badge>
      )
    default:
      return (
        <Badge variant="secondary" className={className}>
          {badgeContent}
        </Badge>
      )
  }
}

export function formatProjectStatus(status: ProjectStatus): string {
  switch (status) {
    case 'planned':
      return 'Planned'
    case 'active':
      return 'Active'
    case 'paused':
      return 'Paused'
    case 'completed':
      return 'Completed'
    case 'canceled':
      return 'Canceled'
    default:
      return status
  }
}

export function ProjectStatusBadge({
  status,
  className,
}: {
  status: ProjectStatus
  className?: string
}) {
  switch (status) {
    case 'planned':
      return (
        <Badge variant="outline" className={className}>
          Planned
        </Badge>
      )
    case 'active':
      return (
        <Badge variant="info" className={className}>
          Active
        </Badge>
      )
    case 'paused':
      return (
        <Badge variant="warning" className={className}>
          Paused
        </Badge>
      )
    case 'completed':
      return (
        <Badge variant="success" className={className}>
          Completed
        </Badge>
      )
    case 'canceled':
      return (
        <Badge variant="secondary" className={className}>
          Canceled
        </Badge>
      )
    default:
      return (
        <Badge variant="secondary" className={className}>
          {status}
        </Badge>
      )
  }
}

export function formatProjectHealth(health: ProjectHealth): string {
  switch (health) {
    case 'no-signal':
      return 'No signal'
    case 'on-track':
      return 'On track'
    case 'at-risk':
      return 'At risk'
    case 'off-track':
      return 'Off track'
    default:
      return health
  }
}

export function ProjectHealthBadge({
  health,
  className,
}: {
  health: ProjectHealth
  className?: string
}) {
  switch (health) {
    case 'no-signal':
      return (
        <Badge variant="secondary" className={className}>
          No signal
        </Badge>
      )
    case 'on-track':
      return (
        <Badge variant="success" className={className}>
          On track
        </Badge>
      )
    case 'at-risk':
      return (
        <Badge variant="warning" className={className}>
          At risk
        </Badge>
      )
    case 'off-track':
      return (
        <Badge variant="destructive" className={className}>
          Off track
        </Badge>
      )
    default:
      return (
        <Badge variant="secondary" className={className}>
          {health}
        </Badge>
      )
  }
}

/** Solid avatar colour for an issue's workflow state on phone lists. */
export function issueStatusTone(status: string): string {
  switch (status) {
    case 'todo':
      return 'bg-muted-foreground/60'
    case 'in-progress':
      return 'bg-info'
    case 'in-review':
      return 'bg-info'
    case 'done':
      return 'bg-success'
    case 'canceled':
      return 'bg-muted-foreground/40'
    default:
      return 'bg-muted-foreground/60'
  }
}

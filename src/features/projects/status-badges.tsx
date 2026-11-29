import type * as React from 'react'
import { Badge } from '@/components/ui/components/badge'
import type { ToneName } from '@/design-system/primitives/tone'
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

function issueStatusBadgeTone(status: string): ToneName {
  switch (status) {
    case 'in-progress':
      return 'warning'
    case 'in-review':
      return 'info'
    case 'done':
      return 'positive'
    default:
      return 'neutral'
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
  const tone = issueStatusBadgeTone(status)
  const style =
    showDot && dotColor
      ? ({ '--tone': dotColor } as React.CSSProperties)
      : undefined

  return (
    <Badge
      tone={tone}
      variant={status === 'todo' ? 'outline' : 'pill'}
      data-dot={showDot ? undefined : 'false'}
      className={className}
      style={style}
    >
      {content}
    </Badge>
  )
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
  variant = 'pill',
}: {
  status: ProjectStatus
  className?: string
  variant?: 'pill' | 'dot' | 'outline'
}) {
  const tone: ToneName =
    status === 'active'
      ? 'info'
      : status === 'paused'
        ? 'warning'
        : status === 'completed'
          ? 'positive'
          : 'neutral'

  return (
    <Badge
      tone={tone}
      variant={status === 'planned' ? 'outline' : variant}
      className={className}
    >
      {formatProjectStatus(status)}
    </Badge>
  )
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
  variant = 'pill',
}: {
  health: ProjectHealth
  className?: string
  variant?: 'pill' | 'dot' | 'outline'
}) {
  const tone: ToneName =
    health === 'on-track'
      ? 'positive'
      : health === 'at-risk'
        ? 'warning'
        : health === 'off-track'
          ? 'negative'
          : 'neutral'

  return (
    <Badge tone={tone} variant={variant} className={className}>
      {formatProjectHealth(health)}
    </Badge>
  )
}

/** Solid avatar colour for an issue's workflow state on phone lists. */
export function issueStatusTone(status: string): string {
  switch (status) {
    case 'todo':
      return 'bg-slate'
    case 'in-progress':
      return 'bg-amber'
    case 'in-review':
      return 'bg-blue'
    case 'done':
      return 'bg-green'
    case 'canceled':
      return 'bg-slate'
    default:
      return 'bg-slate'
  }
}

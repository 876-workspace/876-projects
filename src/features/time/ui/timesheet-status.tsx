import { Badge } from '@/components/ui/components/badge'

import type { ApprovalStatus } from './shared.js'

export type TimesheetStatusProps = {
  status: ApprovalStatus
  locked?: boolean
  className?: string
}

/**
 * Timesheet lifecycle badge plus a locked indicator. Pure display — safe to
 * render from a server host. The locked marker is plain text: badges are
 * reserved for approval status.
 */
export function TimesheetStatus({ status, locked = false, className }: TimesheetStatusProps) {
  return (
    <span className={className}>
      <span className="inline-flex items-center gap-2">
        <Badge
          variant={
            status === 'approved'
              ? 'success'
              : status === 'rejected'
                ? 'destructive'
                : status === 'submitted'
                  ? 'info'
                  : 'secondary'
          }
        >
          {status}
        </Badge>
        {locked ? (
          <span className="text-muted-foreground text-xs">Locked</span>
        ) : null}
      </span>
    </span>
  )
}

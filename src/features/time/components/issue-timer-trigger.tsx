'use client'

import { Button } from '@/design-system/primitives/button'

export const OPEN_ISSUE_TIMER = 'projects:open-issue-timer'

export type IssueTimerTarget = {
  projectId: string
  issueId: string
  issueIdentifier: string
}

export function IssueTimerTrigger({ target }: { target: IssueTimerTarget }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="hidden sm:inline-flex"
      onClick={() =>
        window.dispatchEvent(
          new CustomEvent<IssueTimerTarget>(OPEN_ISSUE_TIMER, {
            detail: target,
          })
        )
      }
    >
      Track time
    </Button>
  )
}

'use client'

import type { Issue } from '@876/projects/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { cyclesClient } from '@/lib/client/cycles'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'

export function CycleIssues({
  cycleId,
  assignedIssues,
  onError,
}: {
  cycleId: string
  assignedIssues: readonly Issue[]
  onError: (error: { code: string; message: string }) => void
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function removeIssue(issueId: string) {
    if (pending) return
    setPending(true)
    const result = await cyclesClient.unassignIssue(cycleId, issueId)
    setPending(false)
    if (result.error) {
      onError(result.error)
      return
    }
    router.refresh()
  }

  return (
    <ProjectsSection aria-label="Work items">
      <ProjectsSectionHeader
        title="Work items"
        detail={`${assignedIssues.length} assigned`}
      />
      <ProjectsCard>
        {assignedIssues.length === 0 ? (
          <div className="text-fg-muted text-[12.5px]">
            No work items assigned.
          </div>
        ) : (
          <ul className="divide-line divide-y">
            {assignedIssues.map((issue) => (
              <li
                key={issue.id}
                className="flex min-h-9 items-center justify-between gap-3 py-1.5 text-[12.5px]"
              >
                <Link
                  href={`/issues/${encodeURIComponent(issue.id)}`}
                  className="focus-visible:outline-info text-fg min-w-0 truncate rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {issue.identifier} · {issue.title}
                </Link>
                <ProjectsButton
                  variant="secondary"
                  size="sm"
                  onClick={() => removeIssue(issue.id)}
                  disabled={pending}
                >
                  Remove
                </ProjectsButton>
              </li>
            ))}
          </ul>
        )}
      </ProjectsCard>
    </ProjectsSection>
  )
}

'use client'

import type { Issue } from '@876/projects/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { cyclesClient } from '@/lib/client/cycles'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'
import { Button } from '@/design-system/primitives/button'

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
    <Section aria-label="Work items">
      <SectionHeader
        title="Work items"
        detail={`${assignedIssues.length} assigned`}
      />
      <Card>
        <CardContent>
          {assignedIssues.length === 0 ? (
            <div className="text-fg-muted text-small">
              No work items assigned.
            </div>
          ) : (
            <ul className="divide-line divide-y">
              {assignedIssues.map((issue) => (
                <li
                  key={issue.id}
                  className="text-small flex min-h-9 items-center justify-between gap-3 py-1.5"
                >
                  <Link
                    href={`/issues/${encodeURIComponent(issue.id)}`}
                    className="focus-visible:outline-info text-fg min-w-0 truncate rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {issue.identifier} · {issue.title}
                  </Link>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => removeIssue(issue.id)}
                    disabled={pending}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </Section>
  )
}

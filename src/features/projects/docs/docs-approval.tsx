'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { DocsPageDetail } from '@876/projects/contracts'
import { ProjectsButton } from '@/design-system/primitives/projects-button'

export type DocsApprovalState = DocsPageDetail['approval']

export function formatApprovalDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
  })
}

/** The line shown beside a page: pending since a date, or who approved it. */
export function approvalSummary(approval: DocsApprovalState): string | null {
  if (approval.awaiting)
    return approval.since === null
      ? 'Waiting for approval'
      : `Waiting for approval since ${formatApprovalDate(approval.since)}`
  if (approval.approvedBy && approval.approvedAt !== null)
    return `Approved by ${approval.approvedBy.name} on ${formatApprovalDate(approval.approvedAt)}`
  return null
}

export function DocsApproval({
  projectId,
  pageRef,
  approval,
  canApprove,
}: {
  projectId: string
  pageRef: string
  approval: DocsApprovalState
  canApprove: boolean
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const summary = approvalSummary(approval)
  if (summary === null) return null

  async function approve() {
    setPending(true)
    setError(null)
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/docs/approve`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ pageRef }),
        }
      )
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string } | string
      } | null
      if (!response.ok) {
        const message =
          typeof body?.error === 'string' ? body.error : body?.error?.message
        setError(message ?? 'The page could not be approved. Try again.')
        return
      }
      router.refresh()
    } catch {
      setError('The page could not be approved. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-fg-muted">{summary}</p>
      {approval.awaiting && canApprove ? (
        <ProjectsButton
          type="button"
          variant="primary"
          disabled={pending}
          onClick={approve}
        >
          Approve
        </ProjectsButton>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger text-small">
          {error}
        </p>
      ) : null}
    </div>
  )
}

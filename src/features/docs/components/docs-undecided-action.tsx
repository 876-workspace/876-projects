'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ProjectsButton } from '@/design-system/primitives/projects-button'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

/** The one action on an Undecided item, replaced by the Decision link once proposed. */
export function DocsUndecidedAction({
  projectId,
  itemId,
  proposedDecisionId,
  canPropose,
}: {
  projectId: string
  itemId: string
  proposedDecisionId: string | null
  canPropose: boolean
}) {
  const [decisionId, setDecisionId] = useState(proposedDecisionId)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function propose() {
    setPending(true)
    setError(null)
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/docs/undecided/${encodeURIComponent(itemId)}/propose`,
        { method: 'POST' }
      )
      const body = (await response.json().catch(() => null)) as {
        data?: { decisionId?: string } | null
        error?: { message?: string } | string
      } | null
      if (!response.ok || !body?.data?.decisionId) {
        const message =
          typeof body?.error === 'string' ? body.error : body?.error?.message
        setError(message ?? 'The decision could not be proposed. Try again.')
        return
      }
      setDecisionId(body.data.decisionId)
    } catch {
      setError('The decision could not be proposed. Try again.')
    } finally {
      setPending(false)
    }
  }

  if (decisionId)
    return (
      <p className="text-small">
        <Link
          className={linkClass}
          href={`/projects/${encodeURIComponent(projectId)}/decisions/${encodeURIComponent(decisionId)}`}
        >
          {decisionId}
        </Link>
      </p>
    )
  if (!canPropose) return null
  return (
    <div className="space-y-1">
      <ProjectsButton type="button" disabled={pending} onClick={propose}>
        Propose a decision
      </ProjectsButton>
      {error ? (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

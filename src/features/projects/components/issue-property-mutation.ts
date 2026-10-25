'use client'

import type { UpdateIssueInput } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import { toast } from '@/components/ui/components/sonner'
import { issuesClient } from '@/lib/client'

export type IssuePropertyPatch = Omit<
  UpdateIssueInput,
  'actor' | 'actorUserId' | 'expectedRevision'
>

type MutationOptions = {
  onRollback?: () => void
}

// A successful write bumps the revision before router.refresh() delivers the
// new prop. Every control on the page shares this per-issue record, so a quick
// edit to a second property isn't reported as a conflict. Revisions only grow.
const latestRevisions = new Map<string, number>()

export function currentIssueRevision(
  issueRef: string,
  revision: number
): number {
  return Math.max(revision, latestRevisions.get(issueRef) ?? revision)
}

export function recordIssueRevision(issueRef: string, revision: number) {
  if (!Number.isInteger(revision)) return
  latestRevisions.set(issueRef, currentIssueRevision(issueRef, revision))
}

/** Forget recorded revisions; tests share this module between cases. */
export function clearIssueRevisions() {
  latestRevisions.clear()
}

export function useIssuePropertyMutation(issueRef: string, revision: number) {
  const router = useRouter()
  const pendingRef = useRef(false)
  const [pending, setPending] = useState(false)

  async function mutate(
    patch: IssuePropertyPatch,
    options: MutationOptions = {}
  ): Promise<boolean> {
    if (pendingRef.current) return false
    pendingRef.current = true
    setPending(true)

    const result = await issuesClient.update(issueRef, {
      ...patch,
      expectedRevision: currentIssueRevision(issueRef, revision),
    })

    pendingRef.current = false
    setPending(false)

    if (result.error || !result.data) {
      options.onRollback?.()
      if (result.error?.code === 'projects/issue-revision-conflict') {
        toast.error(
          'This issue changed elsewhere. Showing the latest version.'
        )
        router.refresh()
        return false
      }
      toast.error(result.error?.message ?? 'The issue could not be updated.')
      return false
    }

    recordIssueRevision(issueRef, result.data.revision)
    router.refresh()
    return true
  }

  return { mutate, pending }
}

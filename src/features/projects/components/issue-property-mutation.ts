'use client'

import type { Issue, UpdateIssueInput } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import { toast } from '@/components/ui/components/sonner'
import { issuesClient } from '@/lib/client'
import { showDependencyWarning } from './dependency-order-confirm.js'

export type IssuePropertyPatch = Omit<
  UpdateIssueInput,
  'actor' | 'actorUserId' | 'expectedRevision'
>

type MutationOptions = {
  onRollback?: () => void
  inverse?: IssuePropertyPatch
}

const ACTION_REGION_ID = 'issue-action-announcements'
const FAILURE_REGION_ID = 'issue-failure-announcements'

/**
 * One shared pair of live regions carries issue action feedback: completed
 * actions announce politely, failures and conflicts assertively. Toasts stay
 * the visual layer; these regions are the screen-reader layer.
 */
function liveRegion(
  id: string,
  politeness: 'polite' | 'assertive'
): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const existing = document.getElementById(id)
  if (existing) return existing
  const region = document.createElement('div')
  region.id = id
  region.setAttribute('aria-live', politeness)
  region.setAttribute('aria-atomic', 'true')
  region.className = 'sr-only'
  document.body.append(region)
  return region
}

function announce(
  id: string,
  politeness: 'polite' | 'assertive',
  message: string
) {
  const region = liveRegion(id, politeness)
  if (!region) return
  // Clear first so repeating the same message still re-announces.
  region.textContent = ''
  window.setTimeout(() => {
    region.textContent = message
  }, 50)
}

export function announceIssueAction(message: string) {
  announce(ACTION_REGION_ID, 'polite', message)
}

export function announceIssueFailure(message: string) {
  announce(FAILURE_REGION_ID, 'assertive', message)
}

/**
 * A project move is lossless when the server cleared nothing and reassigned
 * no team: goal, task list and cycle associations were absent before and
 * after, and the team is unchanged. Only lossless moves offer an inverse.
 */
export function projectMoveIsLossless(
  before: Pick<Issue, 'teamId' | 'goal' | 'taskListId' | 'cycleId'>,
  after: Pick<Issue, 'teamId' | 'goal' | 'taskListId' | 'cycleId'>
): boolean {
  return (
    after.teamId === before.teamId &&
    !before.goal &&
    !before.taskListId &&
    !before.cycleId &&
    !after.goal &&
    !after.taskListId &&
    !after.cycleId
  )
}

let undoAction: (() => Promise<void>) | null = null
let undoTimer: ReturnType<typeof setTimeout> | undefined
let shortcutInstalled = false

export function offerIssueUndo(action: () => Promise<void>) {
  undoAction = action
  clearTimeout(undoTimer)
  undoTimer = setTimeout(() => {
    undoAction = null
  }, 10_000)
  if (!shortcutInstalled && typeof window !== 'undefined') {
    shortcutInstalled = true
    window.addEventListener('keydown', (event) => {
      const target = event.target
      if (
        event.defaultPrevented ||
        !(event.metaKey || event.ctrlKey) ||
        event.shiftKey ||
        event.altKey ||
        event.key.toLowerCase() !== 'z' ||
        (target instanceof HTMLElement &&
          (target.isContentEditable ||
            !!target.closest(
              'input, textarea, select, [contenteditable="true"]'
            )))
      )
        return
      if (!undoAction) return
      event.preventDefault()
      void runIssueUndo()
    })
  }
  toast.success('Issue updated', {
    duration: 10_000,
    action: {
      label: 'Undo',
      onClick: () => {
        if (undoAction === action) void runIssueUndo()
      },
    },
  })
  announceIssueAction('Issue updated')
}

async function runIssueUndo() {
  const action = undoAction
  undoAction = null
  clearTimeout(undoTimer)
  if (action) await action()
}

export function offerPropertyUndo(
  issueRef: string,
  revision: number,
  inverse: IssuePropertyPatch,
  refresh: () => void
) {
  offerIssueUndo(async () => {
    const result = await issuesClient.update(issueRef, {
      ...inverse,
      expectedRevision: revision,
    })
    if (result.error || !result.data) {
      const message =
        result.error?.code === 'projects/issue-revision-conflict'
          ? 'Undo failed because this issue changed elsewhere.'
          : (result.error?.message ?? 'Undo failed.')
      toast.error(message)
      announceIssueFailure(message)
    } else {
      recordIssueRevision(issueRef, result.data.revision)
      toast.success('Change undone')
      announceIssueAction('Change undone')
    }
    refresh()
  })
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

    const expectedRevision = currentIssueRevision(issueRef, revision)
    const result = await issuesClient.update(issueRef, {
      ...patch,
      expectedRevision,
    })

    pendingRef.current = false
    setPending(false)

    if (result.error || !result.data) {
      options.onRollback?.()
      if (result.error?.code === 'projects/issue-revision-conflict') {
        toast.error('This issue changed elsewhere. Showing the latest version.')
        announceIssueFailure(
          'This issue changed elsewhere. Showing the latest version.'
        )
        router.refresh()
        return false
      }
      toast.error(result.error?.message ?? 'The issue could not be updated.')
      announceIssueFailure(
        result.error?.message ?? 'The issue could not be updated.'
      )
      return false
    }

    recordIssueRevision(issueRef, result.data.revision)
    showDependencyWarning(result.data)
    if (options.inverse && expectedRevision === revision)
      offerPropertyUndo(issueRef, result.data.revision, options.inverse, () =>
        router.refresh()
      )
    else announceIssueAction('Issue updated')
    router.refresh()
    return true
  }

  return { mutate, pending }
}

'use client'

import type { BulkIssueOperation, Issue } from '@876/projects/contracts'
import { useMemo, useSyncExternalStore } from 'react'

type Patch = Partial<
  Pick<
    Issue,
    | 'status'
    | 'priority'
    | 'assigneeUserId'
    | 'estimate'
    | 'dueDate'
    | 'projectId'
    | 'cycleId'
    | 'parentIssueId'
  >
>

/** The visible effect of an operation, or null when it cannot be previewed. */
export function operationPatch(operation: BulkIssueOperation): Patch | null {
  switch (operation.type) {
    case 'set-status':
      return { status: operation.value }
    case 'set-priority':
      return { priority: operation.value }
    case 'set-assignee':
      return { assigneeUserId: operation.userId }
    case 'set-estimate':
      return { estimate: operation.estimate }
    case 'set-due-date':
      return { dueDate: operation.dueDate }
    case 'set-project':
      return { projectId: operation.projectId }
    case 'set-cycle':
      return { cycleId: operation.cycleId }
    case 'set-parent':
      return { parentIssueId: operation.parentIssueId }
    default:
      return null
  }
}

let overlay: ReadonlyMap<string, Patch> = new Map()
const listeners = new Set<() => void>()

function emit(next: ReadonlyMap<string, Patch>) {
  overlay = next
  listeners.forEach((listener) => listener())
}

/**
 * Shows the expected result of an edit at once. The returned function
 * rolls the preview back; call it on failure, or after the refreshed server
 * data has arrived.
 */
export function applyOptimisticIssuePatch(
  ids: readonly string[],
  operation: BulkIssueOperation
): () => void {
  const patch = operationPatch(operation)
  if (!patch) return () => {}
  const next = new Map(overlay)
  for (const id of ids) next.set(id, { ...next.get(id), ...patch })
  emit(next)
  return () => {
    const cleared = new Map(overlay)
    for (const id of ids) cleared.delete(id)
    emit(cleared)
  }
}

export function clearOptimisticIssuePatches() {
  emit(new Map())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function applyOptimisticPatches<T extends Issue>(
  issues: readonly T[],
  patches: ReadonlyMap<string, Patch>
): T[] {
  if (patches.size === 0) return issues as T[]
  return issues.map((issue) => {
    const patch = patches.get(issue.id)
    return patch ? { ...issue, ...patch } : issue
  })
}

/** Rows with any in-flight optimistic edits applied. */
export function useOptimisticIssues<T extends Issue>(
  issues: readonly T[]
): T[] {
  const patches = useSyncExternalStore(
    subscribe,
    () => overlay,
    () => overlay
  )
  return useMemo(
    () => applyOptimisticPatches(issues, patches),
    [issues, patches]
  )
}

'use client'

import {
  dependencyOrderWarningSchema,
  type DependencyOrderWarning,
  type Issue,
  type IssueDependencyType,
} from '@876/projects/contracts'
import { useRef, useState } from 'react'

import { toast } from '@/components/ui/components/sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/design-system/overlays/alert-dialog'
import { issuesClient } from '@/lib/client'
import type { ClientResult } from '@/types/client'

const TYPE_LABELS: Record<IssueDependencyType, string> = {
  'finish-to-start': 'Finish to start',
  'start-to-start': 'Start to start',
  'finish-to-finish': 'Finish to finish',
  'start-to-finish': 'Start to finish',
}

export const DEPENDENCY_ORDER_UNCONFIRMED =
  'projects/issue-dependency-order-unconfirmed'
export const DEPENDENCY_ORDER_BLOCKED =
  'projects/issue-dependency-order-blocked'

/** The open predecessors an API error carries, when it is a dependency order stop. */
export function dependencyWarningFromError(
  error: { details?: unknown } | null | undefined
): DependencyOrderWarning | null {
  const parsed = dependencyOrderWarningSchema.safeParse(
    (error?.details as { dependencyWarning?: unknown } | undefined)
      ?.dependencyWarning
  )
  return parsed.success ? parsed.data : null
}

type Row = { type: IssueDependencyType; label: string; items: string[] }

function rows(warning: DependencyOrderWarning): Row[] {
  return (Object.keys(TYPE_LABELS) as IssueDependencyType[]).flatMap((type) => {
    const predecessors = warning.predecessorsByType[type]
    if (!predecessors?.length) return []
    return [
      {
        type,
        label: TYPE_LABELS[type],
        items: predecessors.map(
          (predecessor) =>
            `${predecessor.identifier} ${predecessor.title}: ${
              predecessor.waitingFor === 'start'
                ? 'not started'
                : predecessor.satisfiedWhen === 'completed'
                  ? 'not finished'
                  : `not ${predecessor.satisfiedWhen} yet`
            }`
        ),
      },
    ]
  })
}

/** One line naming the open predecessors, for toasts and inline errors. */
export function describeDependencyWarning(warning: DependencyOrderWarning) {
  const identifiers = Object.values(warning.predecessorsByType).flatMap(
    (predecessors) => predecessors?.map((p) => p.identifier) ?? []
  )
  return `Waiting on ${identifiers.join(', ')}.`
}

/** A toast for a status change the API saved ahead of its predecessors. */
export function showDependencyWarning(
  issue: Pick<Issue, 'dependencyWarning'> | null | undefined
) {
  const warning = issue?.dependencyWarning
  if (!warning) return
  toast.warning(
    `${
      warning.transition === 'start' ? 'Started' : 'Completed'
    } out of dependency order. ${describeDependencyWarning(warning)}`
  )
}

/**
 * A confirmation step for status changes. `confirm` opens a dialog listing the
 * open predecessors by dependency type and resolves with the person's answer;
 * render `dialog` once in the component that uses it.
 */
export function useDependencyOrderConfirm() {
  const [warning, setWarning] = useState<DependencyOrderWarning | null>(null)
  const resolver = useRef<((confirmed: boolean) => void) | null>(null)

  function settle(confirmed: boolean) {
    resolver.current?.(confirmed)
    resolver.current = null
    setWarning(null)
  }

  function confirm(next: DependencyOrderWarning) {
    resolver.current?.(false)
    setWarning(next)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }

  const starting = warning?.transition === 'start'
  const dialog = (
    <AlertDialog
      open={warning !== null}
      onOpenChange={(open) => {
        if (!open) settle(false)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {starting
              ? 'Start before its dependencies allow?'
              : 'Complete before its dependencies allow?'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            These issues are still open:
          </AlertDialogDescription>
        </AlertDialogHeader>
        {warning ? (
          <dl className="flex flex-col gap-3">
            {rows(warning).map((row) => (
              <div key={row.type}>
                <dt className="text-fg text-small font-medium">{row.label}</dt>
                {row.items.map((item) => (
                  <dd key={item} className="text-fg-muted text-small">
                    {item}
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => settle(false)}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction onClick={() => settle(true)}>
            {starting ? 'Start anyway' : 'Complete anyway'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { confirm, dialog }
}

type UpdateParams = Parameters<typeof issuesClient.update>[1]

/**
 * Updates an Issue's status, asking the person first when the change skips
 * past open predecessors. Resolves to null when they cancel.
 */
export async function updateStatusInDependencyOrder(
  issueRef: string,
  params: UpdateParams,
  confirm: (warning: DependencyOrderWarning) => Promise<boolean>
): Promise<ClientResult<Issue> | null> {
  const first = await issuesClient.update(issueRef, {
    ...params,
    dependencyOrder: 'ask',
  })
  if (first.error?.code !== DEPENDENCY_ORDER_UNCONFIRMED) return first
  const warning = dependencyWarningFromError(first.error)
  if (!warning || !(await confirm(warning))) return null
  return issuesClient.update(issueRef, {
    ...params,
    dependencyOrder: 'proceed',
  })
}

/** The message for a failed status change, naming open predecessors when blocked. */
export function dependencyOrderErrorMessage(
  error: { code: string; message: string; details?: unknown } | null | undefined
): string | null {
  if (error?.code !== DEPENDENCY_ORDER_BLOCKED) return null
  const warning = dependencyWarningFromError(error)
  return warning
    ? `${error.message} ${describeDependencyWarning(warning)}`
    : error.message
}

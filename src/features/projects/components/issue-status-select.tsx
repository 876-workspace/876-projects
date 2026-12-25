'use client'

import { toast } from '@/components/ui/components/sonner'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import {
  dependencyOrderErrorMessage,
  showDependencyWarning,
  updateStatusInDependencyOrder,
  useDependencyOrderConfirm,
} from './dependency-order-confirm.js'
import {
  announceIssueFailure,
  currentIssueRevision,
  recordIssueRevision,
  offerPropertyUndo,
} from './issue-property-mutation.js'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'

export type IssueStatusOption = {
  key: string
  label: string
  category?: string
}

type Props = {
  issueRef: string
  currentStatus: string
  statuses: readonly IssueStatusOption[]
  canEdit: boolean
  revision?: number
  variant?: 'compact'
  className?: string
}

function transitionMessage(code: string, message: string): string {
  if (code === 'projects/transition-requirements-unmet')
    return `${message} Add the missing details — or leave a comment — then retry.`
  return message
}

export function IssueStatusSelect({
  issueRef,
  currentStatus,
  statuses,
  canEdit,
  revision,
  variant = 'compact',
  className = '',
}: Props) {
  const router = useRouter()
  const id = useId()
  const [selected, setSelected] = useState(currentStatus)
  const [comment, setComment] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{
    code: string
    message: string
  } | null>(null)
  const [needsComment, setNeedsComment] = useState(false)
  const [retryStatus, setRetryStatus] = useState<string | null>(null)
  const dependencyOrder = useDependencyOrderConfirm()

  const [serverStatus, setServerStatus] = useState(currentStatus)
  if (serverStatus !== currentStatus) {
    setServerStatus(currentStatus)
    setSelected(currentStatus)
  }

  async function attemptMove(nextStatus: string, withComment?: string) {
    if (!canEdit || pending || nextStatus === currentStatus) return
    setPending(true)
    const expectedRevision =
      revision === undefined
        ? undefined
        : currentIssueRevision(issueRef, revision)
    setError(null)
    setRetryStatus(nextStatus)
    const result = await updateStatusInDependencyOrder(
      issueRef,
      {
        status: nextStatus,
        ...(withComment && withComment.trim() !== ''
          ? { comment: withComment.trim() }
          : {}),
        ...(revision === undefined ? {} : { expectedRevision }),
      },
      dependencyOrder.confirm
    )
    setPending(false)
    if (!result) {
      setSelected(currentStatus)
      setRetryStatus(null)
      return
    }
    if (result.error || !result.data) {
      setSelected(currentStatus)
      const code = result.error?.code ?? 'projects/status-change-failed'
      const message = transitionMessage(
        code,
        dependencyOrderErrorMessage(result.error) ??
          result.error?.message ??
          'The status could not be changed.'
      )
      setError({ code, message })
      setNeedsComment(code === 'projects/transition-requirements-unmet')
      toast.error("Couldn't change status. Try again.")
      announceIssueFailure("Couldn't change status. Try again.")
      return
    }
    recordIssueRevision(issueRef, result.data.revision)
    showDependencyWarning(result.data)
    if (revision !== undefined && expectedRevision === revision && !withComment)
      offerPropertyUndo(
        issueRef,
        result.data.revision,
        { status: currentStatus },
        () => router.refresh()
      )
    setSelected(nextStatus)
    setRetryStatus(null)
    setComment('')
    setNeedsComment(false)
    router.refresh()
  }

  function cancel() {
    setSelected(currentStatus)
    setComment('')
    setError(null)
    setNeedsComment(false)
    setRetryStatus(null)
  }

  const selectedCategory = statuses.find(
    (status) => status.key === selected
  )?.category
  const statusDot =
    selectedCategory === 'completed' || selectedCategory === 'done'
      ? 'bg-good'
      : selectedCategory === 'started' || selectedCategory === 'in-progress'
        ? 'bg-info'
        : 'bg-fg-muted'

  return (
    <div
      data-slot="issue-status-select"
      data-variant={variant}
      className={`relative flex min-w-0 flex-col gap-2 ${className}`}
    >
      <Label htmlFor={`issue-status-${id}`} className="sr-only">
        Status
      </Label>
      <span className="relative inline-flex min-w-0">
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 left-2.5 z-10 size-1.5 -translate-y-1/2 rounded-full ${statusDot}`}
        />
        <NativeSelect
          id={`issue-status-${id}`}
          aria-label="Status"
          title={
            canEdit ? undefined : "You don't have permission to change status"
          }
          value={selected}
          disabled={!canEdit || pending}
          onChange={(event) => {
            const next = event.target.value
            setSelected(next)
            void attemptMove(next)
          }}
          className="w-full [&_select]:pl-7"
        >
          {statuses.map((status) => (
            <option key={status.key} value={status.key}>
              {status.label}
            </option>
          ))}
        </NativeSelect>
      </span>
      <div className="absolute top-full right-0 z-30 mt-2 w-72">
        {error ? (
          <div className="flex flex-col gap-2">
            <div
              role="alert"
              className="border-bad/30 bg-raised shadow-pop rounded-[14px] border p-3"
            >
              <p className="text-fg text-small font-medium">
                {error.code === 'projects/transition-not-allowed' ||
                error.code === 'projects/issue-dependency-order-blocked'
                  ? 'Status change not allowed'
                  : 'Status not changed'}
              </p>
              <p className="text-fg-muted mt-0.5 text-xs">{error.message}</p>
            </div>
            {needsComment ? (
              <div className="bg-raised shadow-pop border-line flex flex-col gap-2 rounded-[14px] border p-3">
                <Label htmlFor={`issue-status-comment-${id}`}>
                  Comment (required by this transition)
                </Label>
                <Textarea
                  id={`issue-status-comment-${id}`}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  rows={3}
                  placeholder="Explain why this state is changing"
                />
                <div className="flex items-center gap-2">
                  <ActionButton
                    type="button"
                    size="sm"
                    busy={pending}
                    disabled={comment.trim() === '' || retryStatus === null}
                    onClick={() =>
                      retryStatus && void attemptMove(retryStatus, comment)
                    }
                  >
                    Retry with comment
                  </ActionButton>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={cancel}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
        {pending ? (
          <span
            role="status"
            className="bg-raised text-fg-muted border-line shadow-pop text-caption inline-block rounded-lg border px-2 py-1"
          >
            Updating…
          </span>
        ) : null}
      </div>
      {dependencyOrder.dialog}
    </div>
  )
}

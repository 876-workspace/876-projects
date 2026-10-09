'use client'

import { AppError, type AppErrorValue } from '@876/ui/app-error'
import { Button } from '@876/ui/button'
import { Label } from '@876/ui/label'
import { NativeSelect, NativeSelectOption } from '@876/ui/native-select'
import { toast } from '@876/ui/sonner'
import { Textarea } from '@876/ui/textarea'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import { issuesClient } from '@/lib/client'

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
  variant = 'compact',
  className = '',
}: Props) {
  const router = useRouter()
  const id = useId()
  const [selected, setSelected] = useState(currentStatus)
  const [comment, setComment] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorValue | null>(null)
  const [needsComment, setNeedsComment] = useState(false)
  const [retryStatus, setRetryStatus] = useState<string | null>(null)

  const [serverStatus, setServerStatus] = useState(currentStatus)
  if (serverStatus !== currentStatus) {
    setServerStatus(currentStatus)
    setSelected(currentStatus)
  }

  async function attemptMove(nextStatus: string, withComment?: string) {
    if (!canEdit || pending || nextStatus === currentStatus) return
    setPending(true)
    setError(null)
    setRetryStatus(nextStatus)
    const result = await issuesClient.update(issueRef, {
      status: nextStatus,
      ...(withComment && withComment.trim() !== ''
        ? { comment: withComment.trim() }
        : {}),
    })
    setPending(false)
    if (result.error || !result.data) {
      setSelected(currentStatus)
      const code = result.error?.code ?? 'projects/status-change-failed'
      setError({
        code,
        message: transitionMessage(
          code,
          result.error?.message ?? 'The status could not be changed.'
        ),
      })
      setNeedsComment(code === 'projects/transition-requirements-unmet')
      toast.error("Couldn't change status. Try again.")
      return
    }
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
      ? 'bg-success'
      : selectedCategory === 'started' || selectedCategory === 'in-progress'
        ? 'bg-info'
        : 'bg-muted-foreground'

  return (
    <div
      data-slot="issue-status-select"
      data-variant={variant}
      className={`relative flex min-w-0 flex-col gap-2 ${className}`}
    >
      <Label htmlFor={`issue-status-${id}`} className="sr-only">
        Status
      </Label>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-5 left-3 z-10 size-2 -translate-y-1/2 rounded-full sm:top-4 ${statusDot}`}
      />
      <NativeSelect
        size="sm"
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
        className="[&>select]:border-border-strong w-full [&>select]:h-10 [&>select]:bg-[var(--876-surface)] [&>select]:pl-7 [&>select]:text-[0.8125rem] sm:[&>select]:h-8"
      >
        {statuses.map((status) => (
          <NativeSelectOption key={status.key} value={status.key}>
            {status.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <div className="absolute top-full right-0 z-30 mt-2 w-72">
        {error ? (
          <div className="flex flex-col gap-3">
            <AppError
              title={
                error.code === 'projects/transition-not-allowed'
                  ? 'Status change not allowed'
                  : 'Status not changed'
              }
              error={error}
              variant="form"
            />
            {needsComment ? (
              <div className="bg-background flex flex-col gap-2 rounded-lg border p-3 shadow-lg">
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
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      pending || comment.trim() === '' || retryStatus === null
                    }
                    onClick={() =>
                      retryStatus && void attemptMove(retryStatus, comment)
                    }
                  >
                    Retry with comment
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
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
            className="bg-background text-muted-foreground rounded-md border px-2 py-1 text-xs shadow-sm"
          >
            Updating…
          </span>
        ) : null}
      </div>
    </div>
  )
}

'use client'

import Link from 'next/link'
import type { Issue, IssueDisplayProperty } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import { Plus } from '@/components/ui/icons'
import { useOptimisticIssues } from '@/features/projects/issue-optimistic'
import {
  IssueBoardCard,
  IssueBoardColumn,
  IssueBoardStacked,
} from './issue-board.js'
import { formatDate } from '@/features/projects/format-date'
import { openQuickCreateIssue } from '@/lib/quick-create'

import { BoardClaim } from '@/features/fleet/board-claim'
import {
  dependencyOrderErrorMessage,
  showDependencyWarning,
  updateStatusInDependencyOrder,
  useDependencyOrderConfirm,
} from './dependency-order-confirm.js'
import { IssueActionsMenu } from './issue-actions-menu.js'
import { IssueBoardSelection } from './issue-board-selection.js'
import {
  announceIssueAction,
  announceIssueFailure,
  currentIssueRevision,
  offerPropertyUndo,
  recordIssueRevision,
} from './issue-property-mutation.js'
import { Callout } from '@/design-system/data/callout'
import { Label } from '@/design-system/forms/label'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { NativeSelect } from '@/design-system/forms/native-select'

export type BoardStatusOption = { key: string; label: string }

type Props = {
  issues: Issue[]
  states: readonly BoardStatusOption[]
  issuesHref: string
  userLabels?: Readonly<Record<string, string>>
  currentUserId?: string
  projects?: readonly { id: string; name: string }[]
  properties?: readonly IssueDisplayProperty[]
  showEmptyGroups?: boolean
  sharedHorizontalScroll?: boolean
  columnStateKeys?: readonly string[]
}

type FailedMove = {
  issueId: string
  identifier: string
  title: string
  toStatus: string
}

function transitionMessage(code: string, message: string): string {
  if (code === 'projects/transition-requirements-unmet')
    return `${message} Add the missing details — or leave a comment — then retry.`
  return message
}

export function BoardDragBoard({
  issues: serverIssues,
  states,
  issuesHref,
  userLabels = {},
  currentUserId,
  projects = [],
  properties,
  showEmptyGroups = true,
  sharedHorizontalScroll = false,
  columnStateKeys,
}: Props) {
  const router = useRouter()
  const commentId = useId()
  const issues = useOptimisticIssues(serverIssues)
  const visible = properties ? new Set(properties) : null
  const shows = (property: IssueDisplayProperty) =>
    visible
      ? visible.has(property)
      : property === 'identifier' || property === 'assignee'
  const [pendingId, setPendingId] = useState<string | null>(null)
  const dependencyOrder = useDependencyOrderConfirm()
  const [openMenu, setOpenMenu] = useState<{
    id: string
    scope: 'desktop' | 'mobile'
  } | null>(null)
  const [comment, setComment] = useState('')
  const [error, setError] = useState<{
    code: string
    message: string
  } | null>(null)
  const [needsComment, setNeedsComment] = useState(false)
  const [failedMove, setFailedMove] = useState<FailedMove | null>(null)

  const columns = states
    .filter(({ key }) => !columnStateKeys || columnStateKeys.includes(key))
    .map((state) => ({
      state,
      issues: issues.filter((issue) => issue.status === state.key),
    }))
    .filter((column) => showEmptyGroups || column.issues.length > 0)
  const orphaned = issues.filter(
    (issue) => !states.some((state) => state.key === issue.status)
  )

  async function requestMove(
    issue: Issue,
    toStatus: string,
    withComment?: string
  ) {
    if (pendingId || toStatus === issue.status) return
    setPendingId(issue.id)
    setError(null)
    const expectedRevision = currentIssueRevision(
      issue.identifier,
      issue.revision
    )
    const result = await updateStatusInDependencyOrder(
      issue.identifier,
      {
        status: toStatus,
        expectedRevision,
        ...(withComment && withComment.trim() !== ''
          ? { comment: withComment.trim() }
          : {}),
      },
      dependencyOrder.confirm
    )
    setPendingId(null)
    if (!result) return
    if (result.error || !result.data) {
      const code = result.error?.code ?? 'projects/status-change-failed'
      const message = transitionMessage(
        code,
        dependencyOrderErrorMessage(result.error) ??
          result.error?.message ??
          'The status could not be changed.'
      )
      setError({ code, message })
      announceIssueFailure(message)
      setNeedsComment(code === 'projects/transition-requirements-unmet')
      setFailedMove({
        issueId: issue.id,
        identifier: issue.identifier,
        title: issue.title,
        toStatus,
      })
      return
    }
    setFailedMove(null)
    setComment('')
    setNeedsComment(false)
    recordIssueRevision(issue.identifier, result.data.revision)
    showDependencyWarning(result.data)
    if (expectedRevision === issue.revision) {
      offerPropertyUndo(
        issue.identifier,
        result.data.revision,
        { status: issue.status },
        () => router.refresh()
      )
    } else {
      announceIssueAction(`Moved ${issue.identifier} to ${toStatus}`)
    }
    router.refresh()
  }

  function cancelMove() {
    setFailedMove(null)
    setComment('')
    setError(null)
    setNeedsComment(false)
  }

  return (
    <div data-slot="board-drag-board" className="flex flex-col gap-3">
      {error && failedMove ? (
        <div className="flex flex-col gap-3">
          <Callout
            tone="negative"
            role="alert"
            label={
              error.code === 'projects/transition-not-allowed'
                ? `Move to ${failedMove.toStatus} not allowed`
                : `“${failedMove.title}” not moved`
            }
          >
            {error.message}
          </Callout>
          {needsComment ? (
            <div className="border-line bg-raised flex flex-col gap-2 rounded-[14px] border p-3.5">
              <Label htmlFor={commentId}>
                Comment (required by this transition)
              </Label>
              <Textarea
                id={commentId}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                rows={3}
                placeholder="Explain why this state is changing"
              />
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={pendingId !== null || comment.trim() === ''}
                  onClick={() => {
                    const issue = issues.find(
                      (entry) => entry.id === failedMove.issueId
                    )
                    if (issue)
                      void requestMove(issue, failedMove.toStatus, comment)
                  }}
                >
                  Retry with comment
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={cancelMove}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="md:hidden">
        <IssueBoardStacked
          groups={columns.map(({ state, issues: columnIssues }) => ({
            key: state.key,
            label: state.label,
            issues: columnIssues,
          }))}
          issuesHref={issuesHref}
          assigneeLabels={userLabels}
          renderCard={(issue) => (
            <div
              onContextMenu={(event) => {
                event.preventDefault()
                setOpenMenu({ id: issue.id, scope: 'mobile' })
              }}
            >
              <IssueBoardCard
                issue={issue}
                issuesHref={issuesHref}
                assigneeLabels={userLabels}
                properties={properties}
                actions={
                  <IssueActionsMenu
                    issue={issue}
                    issuesHref={issuesHref}
                    statuses={states}
                    projects={projects}
                    currentUserId={currentUserId}
                    open={
                      openMenu?.scope === 'mobile' && openMenu.id === issue.id
                    }
                    onOpenChange={(open) =>
                      setOpenMenu(
                        open ? { id: issue.id, scope: 'mobile' } : null
                      )
                    }
                  />
                }
              />
            </div>
          )}
        />
      </div>
      <div
        className={
          sharedHorizontalScroll
            ? 'hidden gap-3 pb-2 md:flex'
            : 'relative -mx-1 hidden snap-x snap-mandatory [scrollbar-width:none] gap-3 overflow-x-auto px-1 pb-2 md:flex [&::-webkit-scrollbar]:hidden'
        }
      >
        {columns.map(({ state, issues: columnIssues }) => (
          <div
            key={state.key}
            data-slot="board-drag-column"
            data-state={state.key}
            onDragOver={(event) => {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
            }}
            onDrop={(event) => {
              event.preventDefault()
              const issueId = event.dataTransfer.getData('text/plain')
              const issue = issues.find((entry) => entry.id === issueId)
              if (issue) void requestMove(issue, state.key)
            }}
          >
            <IssueBoardColumn
              label={state.label}
              count={columnIssues.length}
              action={
                sharedHorizontalScroll ? undefined : (
                  <button
                    type="button"
                    aria-label={`Create issue in ${state.label}`}
                    onClick={() => openQuickCreateIssue({ status: state.key })}
                    className="text-fg-muted hover:text-fg focus-visible:outline-info rounded-sm p-0.5 focus-visible:outline-2 focus-visible:outline-offset-1"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                  </button>
                )
              }
            >
              {columnIssues.length === 0 ? (
                <p className="text-fg-muted flex items-center justify-center py-8 text-xs">
                  Drop issues here
                </p>
              ) : (
                columnIssues.map((issue) => (
                  <div
                    key={issue.id}
                    data-slot="board-drag-card"
                    draggable
                    onContextMenu={(event) => {
                      event.preventDefault()
                      setOpenMenu({ id: issue.id, scope: 'desktop' })
                    }}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/plain', issue.id)
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                    className="border-line bg-raised rounded-row hover:border-line-strong relative flex min-w-0 cursor-grab flex-col gap-2 border p-3 shadow-sm transition-colors active:cursor-grabbing"
                  >
                    <IssueBoardSelection
                      id={issue.id}
                      identifier={issue.identifier}
                    />
                    <div className="absolute top-1.5 right-1.5">
                      <IssueActionsMenu
                        issue={issue}
                        issuesHref={issuesHref}
                        statuses={states}
                        projects={projects}
                        currentUserId={currentUserId}
                        open={
                          openMenu?.scope === 'desktop' &&
                          openMenu.id === issue.id
                        }
                        onOpenChange={(open) =>
                          setOpenMenu(
                            open ? { id: issue.id, scope: 'desktop' } : null
                          )
                        }
                      />
                    </div>
                    <Link
                      href={`${issuesHref}/${issue.identifier}`}
                      className="focus-visible:outline-info text-fg text-body line-clamp-2 rounded-sm pr-7 leading-snug font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      draggable={false}
                    >
                      {issue.title}
                    </Link>
                    <BoardClaim issue={issue} />
                    <div className="text-fg-muted text-caption flex flex-wrap items-center gap-2">
                      {shows('identifier') ? (
                        <span className="shrink-0 font-mono tabular-nums">
                          {issue.identifier}
                        </span>
                      ) : null}
                      {shows('priority') && issue.priority !== 'none' ? (
                        <span className="shrink-0">
                          {formatIssuePriority(issue.priority)}
                        </span>
                      ) : null}
                      {shows('project') ? (
                        <span className="truncate">
                          {issue.projectKey || 'No project'}
                        </span>
                      ) : null}
                      {shows('dueDate') ? (
                        <span>
                          <span className="sr-only">Due date: </span>
                          {formatDate(issue.dueDate)}
                        </span>
                      ) : null}
                      {shows('estimate') ? (
                        <span>
                          <span className="sr-only">Estimate: </span>
                          {issue.estimate ?? '—'}
                        </span>
                      ) : null}
                      {shows('subIssueProgress') ? (
                        <span>
                          <span className="sr-only">Sub-issues: </span>
                          {issue.subIssueCount ?? 0}
                        </span>
                      ) : null}
                      {shows('labels')
                        ? issue.labels.slice(0, 2).map((label) => (
                            <span
                              key={label.id}
                              className="flex min-w-0 items-center gap-1"
                            >
                              <span
                                aria-hidden="true"
                                className="size-1.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor:
                                    label.color ?? 'currentColor',
                                }}
                              />
                              <span className="truncate">{label.name}</span>
                            </span>
                          ))
                        : null}
                      {shows('updated') ? (
                        <span>
                          <span className="sr-only">Updated: </span>
                          {formatDate(issue.updatedAt)}
                        </span>
                      ) : null}
                      {shows('assignee') && issue.assigneeUserId ? (
                        <span className="text-caption ml-auto max-w-[12ch] truncate">
                          {userLabels[issue.assigneeUserId] ??
                            issue.assigneeUserId}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Label
                        htmlFor={`board-move-${issue.id}`}
                        className="sr-only"
                      >
                        Move {issue.identifier} to state
                      </Label>
                      <NativeSelect
                        id={`board-move-${issue.id}`}
                        aria-label={`Move ${issue.identifier} to state`}
                        value={issue.status}
                        disabled={pendingId === issue.id}
                        onChange={(event) =>
                          void requestMove(issue, event.target.value)
                        }
                        className="max-w-full self-start"
                      >
                        {states.map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                  </div>
                ))
              )}
            </IssueBoardColumn>
          </div>
        ))}
      </div>
      {orphaned.length > 0 ? (
        <p className="text-fg-muted text-xs">
          {orphaned.length} issue{orphaned.length === 1 ? '' : 's'} in an
          unknown state are not shown on the board.
        </p>
      ) : null}
      {dependencyOrder.dialog}
    </div>
  )
}

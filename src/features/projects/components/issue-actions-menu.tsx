'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import type { Issue, IssuePriority } from '@876/projects/contracts'
import { toast } from '@/components/ui/components/sonner'
import { MoreHorizontalIcon } from '@/components/ui/icons'
import { buttonVariants } from '@/design-system/primitives/button'
import { issuesClient } from '@/lib/client'
import { cn } from '@/lib/utils'

import {
  dependencyOrderErrorMessage,
  showDependencyWarning,
  updateStatusInDependencyOrder,
  useDependencyOrderConfirm,
} from './dependency-order-confirm.js'
import { issueHref } from '../issues/issue-collection.js'
import { useIssueHref } from '../issues/issue-href.js'
import { IssueDuplicateAction } from './issue-duplicate-action.js'
import {
  announceIssueAction,
  announceIssueFailure,
  currentIssueRevision,
  offerPropertyUndo,
  projectMoveIsLossless,
  recordIssueRevision,
} from './issue-property-mutation.js'
import { WorkItemCombobox } from './work-item-combobox.js'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'

export type IssueActionStatus = { key: string; label: string }
export type IssueActionProject = { id: string; name: string }

export type IssueActionsConfig = {
  statuses: readonly IssueActionStatus[]
  projects?: readonly IssueActionProject[]
  currentUserId?: string
}

const PRIORITIES: ReadonlyArray<{ value: IssuePriority; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
]

type Props = {
  issue: Issue
  statuses: readonly IssueActionStatus[]
  projects?: readonly IssueActionProject[]
  currentUserId?: string
  /** What else the list lets people do with the Issue. */
  actions?: readonly { label: string; onSelect: () => void }[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Open from the start and without a button: something else asked for it. */
  opensItself?: boolean
}

/**
 * Row and card actions. Every property mutation carries the revision the row
 * was rendered from, so a stale edit reports a conflict instead of winning.
 */
export function IssueActionsMenu({
  issue,
  statuses,
  projects,
  currentUserId,
  actions = [],
  open,
  onOpenChange,
  opensItself = false,
}: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [duplicateOpen, setDuplicateOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const dependencyOrder = useDependencyOrderConfirm()
  const href = useIssueHref()(issue.identifier)

  async function mutate(patch: {
    status?: string
    priority?: IssuePriority
    assigneeUserId?: string | null
    parentIssueId?: string | null
    projectId?: string | null
  }) {
    if (pending) return
    setPending(true)
    const expectedRevision = currentIssueRevision(
      issue.identifier,
      issue.revision
    )
    const params = { ...patch, expectedRevision }
    const result =
      patch.status === undefined
        ? await issuesClient.update(issue.identifier, params)
        : await updateStatusInDependencyOrder(
            issue.identifier,
            params,
            dependencyOrder.confirm
          )
    setPending(false)
    if (!result) return
    if (result.error) {
      if (result.error.code === 'projects/issue-revision-conflict') {
        toast.error('This issue changed elsewhere. Showing the latest version.')
        announceIssueFailure(
          'This issue changed elsewhere. Showing the latest version.'
        )
      } else {
        const message =
          dependencyOrderErrorMessage(result.error) ?? result.error.message
        toast.error(message)
        announceIssueFailure(message)
      }
      router.refresh()
      return
    }
    if (result.data) {
      recordIssueRevision(issue.identifier, result.data.revision)
      showDependencyWarning(result.data)
      const inverse = {
        ...('status' in patch ? { status: issue.status } : {}),
        ...('priority' in patch ? { priority: issue.priority } : {}),
        ...('assigneeUserId' in patch
          ? { assigneeUserId: issue.assigneeUserId }
          : {}),
        ...('parentIssueId' in patch
          ? { parentIssueId: issue.parentIssueId }
          : {}),
        // A project move only inverts when nothing the server would clear or
        // reassign was involved; otherwise the move stands without an undo.
        ...('projectId' in patch && projectMoveIsLossless(issue, result.data)
          ? { projectId: issue.projectId }
          : {}),
      }
      if (
        expectedRevision === issue.revision &&
        Object.keys(inverse).length > 0
      )
        offerPropertyUndo(issue.identifier, result.data.revision, inverse, () =>
          router.refresh()
        )
      else {
        const message = 'projectId' in patch ? 'Issue moved' : 'Issue updated'
        toast.success(message)
        announceIssueAction(message)
      }
    }
    router.refresh()
  }

  async function archive() {
    if (pending) return
    setPending(true)
    const result = await issuesClient.archive(issue.identifier)
    setPending(false)
    if (result.error) {
      toast.error(result.error.message)
      announceIssueFailure(result.error.message)
      router.refresh()
      return
    }
    announceIssueAction(`Archived ${issue.identifier}`)
    router.refresh()
  }

  async function copy(value: string, message: string) {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(value)
      toast.success(message)
      announceIssueAction(message)
    } catch {
      toast.error('Could not copy to the clipboard.')
      announceIssueFailure('Could not copy to the clipboard.')
    }
  }

  function openIssue() {
    router.push(href)
  }

  function openIssueInNewTab() {
    window.open(href, '_blank', 'noopener,noreferrer')
  }

  const assignedToMe =
    currentUserId !== undefined && issue.assigneeUserId === currentUserId

  return (
    <>
      <DropdownMenu
        open={open}
        onOpenChange={onOpenChange}
        defaultOpen={opensItself}
      >
        <DropdownMenuTrigger
          ref={triggerRef}
          aria-label={`More actions for ${issue.identifier}`}
          className={cn(
            buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
            opensItself && 'pointer-events-none opacity-0'
          )}
          tabIndex={opensItself ? -1 : undefined}
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" aria-label="Issue actions">
          <DropdownMenuItem onClick={openIssue}>Open</DropdownMenuItem>
          <DropdownMenuItem onClick={openIssueInNewTab}>
            Open in new tab
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              void copy(
                new URL(
                  issueHref(issue.identifier),
                  window.location.origin
                ).toString(),
                'Link copied'
              )
            }
          >
            Copy link
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => void copy(issue.identifier, 'ID copied')}
          >
            Copy ID
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {statuses.length > 0 ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Set status</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {statuses.map((status) => (
                  <DropdownMenuItem
                    key={status.key}
                    disabled={pending}
                    onClick={() => void mutate({ status: status.key })}
                  >
                    {status.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Set priority</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {PRIORITIES.map((priority) => (
                <DropdownMenuItem
                  key={priority.value}
                  disabled={pending}
                  onClick={() => void mutate({ priority: priority.value })}
                >
                  {priority.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {currentUserId !== undefined ? (
            <DropdownMenuItem
              disabled={pending}
              onClick={() =>
                void mutate({
                  assigneeUserId: assignedToMe ? null : currentUserId,
                })
              }
            >
              {assignedToMe ? 'Unassign' : 'Assign to me'}
            </DropdownMenuItem>
          ) : null}
          {projects && projects.length > 0 ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Move to project…</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {projects.map((project) => (
                  <DropdownMenuItem
                    key={project.id}
                    disabled={pending || project.id === issue.projectId}
                    onClick={() => void mutate({ projectId: project.id })}
                  >
                    {project.name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem
                  disabled={pending || issue.projectId === null}
                  onClick={() => void mutate({ projectId: null })}
                >
                  No project
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Set parent…</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <div className="w-72 p-2">
                <WorkItemCombobox
                  projectId={issue.projectId}
                  excludedIds={[issue.id]}
                  autoFocus
                  placeholder="Search for a parent issue…"
                  onSelect={(item) => void mutate({ parentIssueId: item.id })}
                />
              </div>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {issue.parentIssueId ? (
            <DropdownMenuItem
              disabled={pending}
              onClick={() => void mutate({ parentIssueId: null })}
            >
              Remove parent
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onClick={() => setDuplicateOpen(true)}>
            Mark as duplicate…
          </DropdownMenuItem>
          {actions.map((action) => (
            <DropdownMenuItem key={action.label} onClick={action.onSelect}>
              {action.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={pending}
            onClick={() => void archive()}
          >
            Archive
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <IssueDuplicateAction
        issue={issue}
        open={duplicateOpen}
        onOpenChange={setDuplicateOpen}
        showTrigger={false}
        returnFocusRef={triggerRef}
      />
      {dependencyOrder.dialog}
    </>
  )
}

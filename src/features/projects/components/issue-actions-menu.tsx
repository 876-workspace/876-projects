'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import type { Issue, IssuePriority } from '@876/projects/contracts'

import {
  DropdownMenu,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu'
import { toast } from '@/components/ui/components/sonner'
import { MoreHorizontalIcon } from '@/components/ui/icons'
import { projectsButtonClass } from '@/design-system/primitives/projects-button'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
  ProjectsMenuSubContent,
  ProjectsMenuSubTrigger,
} from '@/design-system/primitives/projects-menu'
import { issuesClient } from '@/lib/client'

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
  issuesHref: string
  statuses: readonly IssueActionStatus[]
  projects?: readonly IssueActionProject[]
  currentUserId?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

/**
 * Row and card actions. Every property mutation carries the revision the row
 * was rendered from, so a stale edit reports a conflict instead of winning.
 */
export function IssueActionsMenu({
  issue,
  issuesHref,
  statuses,
  projects,
  currentUserId,
  open,
  onOpenChange,
}: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [duplicateOpen, setDuplicateOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const href = `${issuesHref}/${issue.identifier}`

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
    const result = await issuesClient.update(issue.identifier, {
      ...patch,
      expectedRevision,
    })
    setPending(false)
    if (result.error) {
      if (result.error.code === 'projects/issue-revision-conflict') {
        toast.error('This issue changed elsewhere. Showing the latest version.')
        announceIssueFailure(
          'This issue changed elsewhere. Showing the latest version.'
        )
      } else {
        toast.error(result.error.message)
        announceIssueFailure(result.error.message)
      }
      router.refresh()
      return
    }
    if (result.data) {
      recordIssueRevision(issue.identifier, result.data.revision)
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
      <DropdownMenu open={open} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger
          ref={triggerRef}
          aria-label={`More actions for ${issue.identifier}`}
          className={projectsButtonClass('ghost', 'icon-sm')}
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <ProjectsMenuContent align="end" aria-label="Issue actions">
          <ProjectsMenuItem onClick={openIssue}>Open</ProjectsMenuItem>
          <ProjectsMenuItem onClick={openIssueInNewTab}>
            Open in new tab
          </ProjectsMenuItem>
          <ProjectsMenuItem
            onClick={() =>
              void copy(
                new URL(href, window.location.origin).toString(),
                'Link copied'
              )
            }
          >
            Copy link
          </ProjectsMenuItem>
          <ProjectsMenuItem
            onClick={() => void copy(issue.identifier, 'ID copied')}
          >
            Copy ID
          </ProjectsMenuItem>
          <DropdownMenuSeparator />
          {statuses.length > 0 ? (
            <DropdownMenuSub>
              <ProjectsMenuSubTrigger>Set status</ProjectsMenuSubTrigger>
              <ProjectsMenuSubContent>
                {statuses.map((status) => (
                  <ProjectsMenuItem
                    key={status.key}
                    disabled={pending}
                    onClick={() => void mutate({ status: status.key })}
                  >
                    {status.label}
                  </ProjectsMenuItem>
                ))}
              </ProjectsMenuSubContent>
            </DropdownMenuSub>
          ) : null}
          <DropdownMenuSub>
            <ProjectsMenuSubTrigger>Set priority</ProjectsMenuSubTrigger>
            <ProjectsMenuSubContent>
              {PRIORITIES.map((priority) => (
                <ProjectsMenuItem
                  key={priority.value}
                  disabled={pending}
                  onClick={() => void mutate({ priority: priority.value })}
                >
                  {priority.label}
                </ProjectsMenuItem>
              ))}
            </ProjectsMenuSubContent>
          </DropdownMenuSub>
          {currentUserId !== undefined ? (
            <ProjectsMenuItem
              disabled={pending}
              onClick={() =>
                void mutate({
                  assigneeUserId: assignedToMe ? null : currentUserId,
                })
              }
            >
              {assignedToMe ? 'Unassign' : 'Assign to me'}
            </ProjectsMenuItem>
          ) : null}
          {projects && projects.length > 0 ? (
            <DropdownMenuSub>
              <ProjectsMenuSubTrigger>Move to project…</ProjectsMenuSubTrigger>
              <ProjectsMenuSubContent>
                {projects.map((project) => (
                  <ProjectsMenuItem
                    key={project.id}
                    disabled={pending || project.id === issue.projectId}
                    onClick={() => void mutate({ projectId: project.id })}
                  >
                    {project.name}
                  </ProjectsMenuItem>
                ))}
                <ProjectsMenuItem
                  disabled={pending || issue.projectId === null}
                  onClick={() => void mutate({ projectId: null })}
                >
                  No project
                </ProjectsMenuItem>
              </ProjectsMenuSubContent>
            </DropdownMenuSub>
          ) : null}
          <DropdownMenuSub>
            <ProjectsMenuSubTrigger>Set parent…</ProjectsMenuSubTrigger>
            <ProjectsMenuSubContent>
              <div className="w-72 p-2">
                <WorkItemCombobox
                  projectId={issue.projectId}
                  excludedIds={[issue.id]}
                  autoFocus
                  placeholder="Search for a parent issue…"
                  onSelect={(item) => void mutate({ parentIssueId: item.id })}
                />
              </div>
            </ProjectsMenuSubContent>
          </DropdownMenuSub>
          {issue.parentIssueId ? (
            <ProjectsMenuItem
              disabled={pending}
              onClick={() => void mutate({ parentIssueId: null })}
            >
              Remove parent
            </ProjectsMenuItem>
          ) : null}
          <ProjectsMenuItem onClick={() => setDuplicateOpen(true)}>
            Mark as duplicate…
          </ProjectsMenuItem>
          <DropdownMenuSeparator />
          <ProjectsMenuItem
            variant="destructive"
            disabled={pending}
            onClick={() => void archive()}
          >
            Archive
          </ProjectsMenuItem>
        </ProjectsMenuContent>
      </DropdownMenu>
      <IssueDuplicateAction
        issue={issue}
        open={duplicateOpen}
        onOpenChange={setDuplicateOpen}
        showTrigger={false}
        returnFocusRef={triggerRef}
      />
    </>
  )
}

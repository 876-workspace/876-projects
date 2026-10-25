'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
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

import {
  currentIssueRevision,
  recordIssueRevision,
} from './issue-property-mutation.js'

export type IssueActionStatus = { key: string; label: string }

export type IssueActionsConfig = {
  statuses: readonly IssueActionStatus[]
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
  currentUserId,
  open,
  onOpenChange,
}: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const href = `${issuesHref}/${issue.identifier}`

  async function mutate(patch: {
    status?: string
    priority?: IssuePriority
    assigneeUserId?: string | null
  }) {
    if (pending) return
    setPending(true)
    const result = await issuesClient.update(issue.identifier, {
      ...patch,
      expectedRevision: currentIssueRevision(issue.identifier, issue.revision),
    })
    setPending(false)
    if (result.error) {
      if (result.error.code === 'projects/issue-revision-conflict') {
        toast.error('This issue changed elsewhere. Showing the latest version.')
      } else {
        toast.error(result.error.message)
      }
      router.refresh()
      return
    }
    if (result.data) recordIssueRevision(issue.identifier, result.data.revision)
    router.refresh()
  }

  async function archive() {
    if (pending) return
    setPending(true)
    const result = await issuesClient.archive(issue.identifier)
    setPending(false)
    if (result.error) {
      toast.error(result.error.message)
      router.refresh()
      return
    }
    router.refresh()
  }

  async function copy(value: string, message: string) {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(value)
      toast.success(message)
    } catch {
      toast.error('Could not copy to the clipboard.')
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
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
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
  )
}

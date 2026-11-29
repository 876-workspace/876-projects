'use client'

import { groupLabels } from '../label-groups.js'
import { useState, type ReactNode } from 'react'
import type { Issue, IssuePriority, Label } from '@876/projects/contracts'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/components/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuSub,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu'
import { toast } from '@/components/ui/components/sonner'
import { projectsButtonClass } from '@/design-system/primitives/projects-button'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
  ProjectsMenuSubContent,
  ProjectsMenuSubTrigger,
} from '@/design-system/primitives/projects-menu'
import { announceIssueFailure } from './issue-property-mutation'
import { useIssueBulkUpdate } from './issue-bulk-mutation'

type Props = {
  issues: readonly Issue[]
  statuses: readonly { key: string; label: string }[]
  members: ReadonlyArray<{ userId: string; label: string }>
  labels: readonly Pick<Label, 'id' | 'name' | 'parentId' | 'isGroup'>[]
  projects: readonly { id: string; name: string }[]
  currentUserId?: string
}

const priorities: ReadonlyArray<{ value: IssuePriority; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
]

function ActionMenu({
  title,
  children,
  mobile = false,
}: {
  title: string
  children: ReactNode
  mobile?: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={`${projectsButtonClass('outline', 'sm')} ${mobile ? 'sm:hidden' : 'hidden sm:inline-flex'}`}
      >
        {title}
      </DropdownMenuTrigger>
      <ProjectsMenuContent align="end" aria-label={title}>
        {children}
      </ProjectsMenuContent>
    </DropdownMenu>
  )
}

export function IssueBulkActions({
  issues,
  statuses,
  members,
  labels,
  projects,
  currentUserId,
}: Props) {
  const { mutate, pending, selected } = useIssueBulkUpdate(issues)
  const [dialog, setDialog] = useState<
    'estimate' | 'due-date' | 'archive' | null
  >(null)
  const [fieldValue, setFieldValue] = useState('')

  function commitDialog() {
    if (dialog === 'archive') return void mutate({ type: 'archive' })
    if (dialog === 'estimate') {
      const estimate = fieldValue === '' ? null : Number(fieldValue)
      if (
        estimate !== null &&
        (!Number.isInteger(estimate) || estimate < 0 || estimate > 100)
      ) {
        const message = 'Enter a whole number from 0 to 100.'
        toast.error(message)
        announceIssueFailure(message)
        return
      }
      return void mutate({ type: 'set-estimate', estimate })
    }
    if (dialog === 'due-date') {
      const dueDate =
        fieldValue === '' ? null : Date.parse(`${fieldValue}T00:00:00Z`) / 1000
      if (dueDate !== null && !Number.isFinite(dueDate)) {
        const message = 'Enter a valid due date.'
        toast.error(message)
        announceIssueFailure(message)
        return
      }
      return void mutate({ type: 'set-due-date', dueDate })
    }
  }

  const statusItems = statuses.map((status) => (
    <ProjectsMenuItem
      key={status.key}
      disabled={pending}
      onClick={() => void mutate({ type: 'set-status', value: status.key })}
    >
      {status.label}
    </ProjectsMenuItem>
  ))
  const priorityItems = priorities.map((priority) => (
    <ProjectsMenuItem
      key={priority.value}
      disabled={pending}
      onClick={() =>
        void mutate({ type: 'set-priority', value: priority.value })
      }
    >
      {priority.label}
    </ProjectsMenuItem>
  ))
  const assigneeItems = (
    <>
      {currentUserId ? (
        <ProjectsMenuItem
          disabled={pending}
          onClick={() =>
            void mutate({ type: 'set-assignee', userId: currentUserId })
          }
        >
          Assign to me
        </ProjectsMenuItem>
      ) : null}
      <ProjectsMenuItem
        disabled={pending}
        onClick={() => void mutate({ type: 'set-assignee', userId: null })}
      >
        Unassign
      </ProjectsMenuItem>
      {members
        .filter((member) => member.userId !== currentUserId)
        .map((member) => (
          <ProjectsMenuItem
            key={member.userId}
            disabled={pending}
            onClick={() =>
              void mutate({ type: 'set-assignee', userId: member.userId })
            }
          >
            {member.label}
          </ProjectsMenuItem>
        ))}
    </>
  )
  const labelMenu = (type: 'add-label' | 'remove-label') => {
    const { ungrouped, groups } = groupLabels(labels)
    const item = (label: (typeof labels)[number]) => (
      <ProjectsMenuItem
        key={label.id}
        disabled={pending}
        onClick={() => void mutate({ type, labelId: label.id })}
      >
        {label.name}
      </ProjectsMenuItem>
    )
    return (
      <>
        {ungrouped.map(item)}
        {groups
          .filter(({ children }) => children.length > 0)
          .map(({ group, children }) => (
            <div key={group.id} role="group" aria-label={group.name}>
              <p className="text-fg-muted text-caption px-2 py-1">
                {group.name}
              </p>
              {children.map(item)}
            </div>
          ))}
      </>
    )
  }
  const labelItems = (
    <>
      <DropdownMenuSub>
        <ProjectsMenuSubTrigger>Add label</ProjectsMenuSubTrigger>
        <ProjectsMenuSubContent>
          {labelMenu('add-label')}
        </ProjectsMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <ProjectsMenuSubTrigger>Remove label</ProjectsMenuSubTrigger>
        <ProjectsMenuSubContent>
          {labelMenu('remove-label')}
        </ProjectsMenuSubContent>
      </DropdownMenuSub>
    </>
  )
  const projectItems = (
    <>
      {projects.map((project) => (
        <ProjectsMenuItem
          key={project.id}
          disabled={pending}
          onClick={() =>
            void mutate({ type: 'set-project', projectId: project.id })
          }
        >
          {project.name}
        </ProjectsMenuItem>
      ))}
      <ProjectsMenuItem
        disabled={pending}
        onClick={() => void mutate({ type: 'set-project', projectId: null })}
      >
        No project
      </ProjectsMenuItem>
    </>
  )
  const moreItems = (
    <>
      <ProjectsMenuItem
        disabled={pending}
        onClick={() => {
          setFieldValue('')
          setDialog('estimate')
        }}
      >
        Estimate
      </ProjectsMenuItem>
      <ProjectsMenuItem
        disabled={pending}
        onClick={() => {
          setFieldValue('')
          setDialog('due-date')
        }}
      >
        Due date
      </ProjectsMenuItem>
      <ProjectsMenuItem
        variant="destructive"
        disabled={pending}
        onClick={() => setDialog('archive')}
      >
        Archive
      </ProjectsMenuItem>
    </>
  )

  return (
    <>
      <ActionMenu title="Status">{statusItems}</ActionMenu>
      <ActionMenu title="Priority">{priorityItems}</ActionMenu>
      <ActionMenu title="Assignee">{assigneeItems}</ActionMenu>
      <ActionMenu title="Labels">{labelItems}</ActionMenu>
      {projects.length > 0 ? (
        <ActionMenu title="Project">{projectItems}</ActionMenu>
      ) : null}
      <ActionMenu title="More">{moreItems}</ActionMenu>
      <ActionMenu title="Actions" mobile>
        <DropdownMenuSub>
          <ProjectsMenuSubTrigger>Status</ProjectsMenuSubTrigger>
          <ProjectsMenuSubContent>{statusItems}</ProjectsMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <ProjectsMenuSubTrigger>Priority</ProjectsMenuSubTrigger>
          <ProjectsMenuSubContent>{priorityItems}</ProjectsMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <ProjectsMenuSubTrigger>Assignee</ProjectsMenuSubTrigger>
          <ProjectsMenuSubContent>{assigneeItems}</ProjectsMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <ProjectsMenuSubTrigger>Labels</ProjectsMenuSubTrigger>
          <ProjectsMenuSubContent>{labelItems}</ProjectsMenuSubContent>
        </DropdownMenuSub>
        {projects.length > 0 ? (
          <DropdownMenuSub>
            <ProjectsMenuSubTrigger>Project</ProjectsMenuSubTrigger>
            <ProjectsMenuSubContent>{projectItems}</ProjectsMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        {moreItems}
      </ActionMenu>
      <AlertDialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
      >
        <AlertDialogContent
          aria-label={
            dialog === 'archive'
              ? 'Archive issues'
              : dialog === 'estimate'
                ? 'Set estimate'
                : 'Set due date'
          }
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {dialog === 'archive'
                ? `Archive ${selected.length} issues?`
                : dialog === 'estimate'
                  ? 'Set estimate'
                  : 'Set due date'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {dialog === 'archive'
                ? 'The selected issues will be archived together.'
                : 'Leave this empty to clear the value on all selected issues.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {dialog === 'estimate' ? (
            <input
              aria-label="Estimate"
              type="number"
              min="0"
              max="100"
              value={fieldValue}
              onChange={(event) => setFieldValue(event.target.value)}
              className="border-line rounded-control border px-3 py-2"
            />
          ) : null}
          {dialog === 'due-date' ? (
            <input
              aria-label="Due date"
              type="date"
              value={fieldValue}
              onChange={(event) => setFieldValue(event.target.value)}
              className="border-line rounded-control border px-3 py-2"
            />
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={commitDialog}>
              {dialog === 'archive' ? 'Archive issues' : 'Apply'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

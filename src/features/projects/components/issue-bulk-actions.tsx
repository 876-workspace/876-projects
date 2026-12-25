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
import { toast } from '@/components/ui/components/sonner'
import { buttonVariants } from '@/design-system/primitives/button'
import { announceIssueFailure } from './issue-property-mutation'
import { useProjectGoalOptions } from './use-project-goal-options'
import { useIssueBulkUpdate } from './issue-bulk-mutation'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { Spinner } from '@/components/ui/components/spinner'
import { RecordSelect } from '@/features/pickers/record-select'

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
        className={`${buttonVariants({ variant: 'outline', size: 'sm' })} ${mobile ? 'sm:hidden' : 'hidden sm:inline-flex'}`}
      >
        {title}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label={title}>
        {children}
      </DropdownMenuContent>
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
    'estimate' | 'due-date' | 'goal' | 'archive' | null
  >(null)
  const [fieldValue, setFieldValue] = useState('')
  const projectId = selected[0]?.projectId ?? null
  const goalProjectId =
    projectId && selected.every((issue) => issue.projectId === projectId)
      ? projectId
      : null
  const goalOptions = useProjectGoalOptions(
    dialog === 'goal' ? goalProjectId : null
  )
  const dialogTitle =
    dialog === 'archive'
      ? 'Archive issues'
      : dialog === 'estimate'
        ? 'Set estimate'
        : dialog === 'goal'
          ? 'Set goal'
          : 'Set due date'

  function commitDialog() {
    if (dialog === 'archive') return void mutate({ type: 'archive' })
    if (dialog === 'goal') {
      if (fieldValue === 'none')
        return void mutate({ type: 'set-goal', goalId: null })
      if (goalOptions.goals.some((goal) => goal.id === fieldValue))
        return void mutate({ type: 'set-goal', goalId: fieldValue })
      return
    }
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
    <DropdownMenuItem
      key={status.key}
      disabled={pending}
      onClick={() => void mutate({ type: 'set-status', value: status.key })}
    >
      {status.label}
    </DropdownMenuItem>
  ))
  const priorityItems = priorities.map((priority) => (
    <DropdownMenuItem
      key={priority.value}
      disabled={pending}
      onClick={() =>
        void mutate({ type: 'set-priority', value: priority.value })
      }
    >
      {priority.label}
    </DropdownMenuItem>
  ))
  const assigneeItems = (
    <>
      {currentUserId ? (
        <DropdownMenuItem
          disabled={pending}
          onClick={() =>
            void mutate({ type: 'set-assignee', userId: currentUserId })
          }
        >
          Assign to me
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuItem
        disabled={pending}
        onClick={() => void mutate({ type: 'set-assignee', userId: null })}
      >
        Unassign
      </DropdownMenuItem>
      {members
        .filter((member) => member.userId !== currentUserId)
        .map((member) => (
          <DropdownMenuItem
            key={member.userId}
            disabled={pending}
            onClick={() =>
              void mutate({ type: 'set-assignee', userId: member.userId })
            }
          >
            {member.label}
          </DropdownMenuItem>
        ))}
    </>
  )
  const labelMenu = (type: 'add-label' | 'remove-label') => {
    const { ungrouped, groups } = groupLabels(labels)
    const item = (label: (typeof labels)[number]) => (
      <DropdownMenuItem
        key={label.id}
        disabled={pending}
        onClick={() => void mutate({ type, labelId: label.id })}
      >
        {label.name}
      </DropdownMenuItem>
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
        <DropdownMenuSubTrigger>Add label</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          {labelMenu('add-label')}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>Remove label</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          {labelMenu('remove-label')}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  )
  const projectItems = (
    <>
      {projects.map((project) => (
        <DropdownMenuItem
          key={project.id}
          disabled={pending}
          onClick={() =>
            void mutate({ type: 'set-project', projectId: project.id })
          }
        >
          {project.name}
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem
        disabled={pending}
        onClick={() => void mutate({ type: 'set-project', projectId: null })}
      >
        No project
      </DropdownMenuItem>
    </>
  )
  const moreItems = (
    <>
      <DropdownMenuItem
        disabled={pending}
        onClick={() => {
          setFieldValue('')
          setDialog('goal')
        }}
      >
        Set goal
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={pending}
        onClick={() => {
          setFieldValue('')
          setDialog('estimate')
        }}
      >
        Estimate
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={pending}
        onClick={() => {
          setFieldValue('')
          setDialog('due-date')
        }}
      >
        Due date
      </DropdownMenuItem>
      <DropdownMenuItem
        variant="destructive"
        disabled={pending}
        onClick={() => setDialog('archive')}
      >
        Archive
      </DropdownMenuItem>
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
          <DropdownMenuSubTrigger>Status</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>{statusItems}</DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Priority</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>{priorityItems}</DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Assignee</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>{assigneeItems}</DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Labels</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>{labelItems}</DropdownMenuSubContent>
        </DropdownMenuSub>
        {projects.length > 0 ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Project</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>{projectItems}</DropdownMenuSubContent>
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
        <AlertDialogContent aria-label={dialogTitle}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {dialog === 'archive'
                ? `Archive ${selected.length} issues?`
                : dialogTitle}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {dialog === 'archive'
                ? 'The selected issues will be archived together.'
                : dialog === 'goal'
                  ? 'Choose a Goal in the shared Project, or clear the Goal on all selected issues.'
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
          {dialog === 'goal' ? (
            <>
              {goalOptions.loading ? (
                <p>
                  <Spinner aria-label="Loading goals" />
                </p>
              ) : null}
              {goalOptions.error ? (
                <p role="status">{goalOptions.error}</p>
              ) : null}
              {!goalProjectId ? (
                <p>To set a Goal, select issues from one Project.</p>
              ) : null}
              <RecordSelect
                kind="goal"
                aria-label="Goal"
                projectId={goalProjectId ?? undefined}
                // Issues from several projects can only have their goal cleared.
                offers={() => Boolean(goalProjectId)}
                value={fieldValue}
                onValueChange={(next) => setFieldValue(next)}
                options={[
                  { value: 'none', name: 'Clear goal' },
                  ...goalOptions.goals.map((goal) => ({
                    value: goal.id,
                    name: goal.name,
                  })),
                ]}
                placeholder="Choose an action"
              />
            </>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              loading={pending}
              disabled={dialog === 'goal' && !fieldValue}
              onClick={commitDialog}
            >
              {dialog === 'archive' ? 'Archive issues' : 'Apply'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

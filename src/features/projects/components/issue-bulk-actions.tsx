'use client'

import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import type { BulkIssueOperation, Issue, IssuePriority, Label } from '@876/projects/contracts'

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
import { DropdownMenu, DropdownMenuSub, DropdownMenuTrigger } from '@/components/ui/components/dropdown-menu'
import { toast } from '@/components/ui/components/sonner'
import { projectsButtonClass } from '@/design-system/primitives/projects-button'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
  ProjectsMenuSubContent,
  ProjectsMenuSubTrigger,
} from '@/design-system/primitives/projects-menu'
import { useIssueSelection } from '@/features/projects/issue-selection'
import { issuesClient } from '@/lib/client'

type Props = {
  issues: readonly Issue[]
  statuses: readonly { key: string; label: string }[]
  members: ReadonlyArray<{ userId: string; label: string }>
  labels: readonly Pick<Label, 'id' | 'name'>[]
  currentUserId?: string
}

const priorities: ReadonlyArray<{ value: IssuePriority; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
]

function ActionMenu({ title, children, mobile = false }: {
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

export function IssueBulkActions({ issues, statuses, members, labels, currentUserId }: Props) {
  const { selectedIds, clear } = useIssueSelection()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [dialog, setDialog] = useState<'estimate' | 'due-date' | 'archive' | null>(null)
  const [fieldValue, setFieldValue] = useState('')
  const selected = issues.filter((issue) => selectedIds.has(issue.id))

  async function mutate(operation: BulkIssueOperation) {
    if (pending || selected.length === 0) return
    setPending(true)
    try {
      const result = await issuesClient.bulkUpdate({
        issueIds: selected.map((issue) => issue.id),
        operations: [operation],
        expectedRevisions: Object.fromEntries(selected.map((issue) => [issue.id, issue.revision])),
      })
      if (result.error) {
        toast.error(result.error.code === 'projects/issue-revision-conflict'
          ? 'Some issues changed elsewhere. Showing the latest versions.'
          : result.error.message)
        router.refresh()
        return
      }
      clear()
      router.refresh()
    } finally {
      setPending(false)
      setDialog(null)
    }
  }

  function commitDialog() {
    if (dialog === 'archive') return void mutate({ type: 'archive' })
    if (dialog === 'estimate') {
      const estimate = fieldValue === '' ? null : Number(fieldValue)
      if (estimate !== null && (!Number.isInteger(estimate) || estimate < 0 || estimate > 100)) {
        toast.error('Enter a whole number from 0 to 100.')
        return
      }
      return void mutate({ type: 'set-estimate', estimate })
    }
    if (dialog === 'due-date') {
      const dueDate = fieldValue === '' ? null : Date.parse(`${fieldValue}T00:00:00Z`) / 1000
      if (dueDate !== null && !Number.isFinite(dueDate)) {
        toast.error('Enter a valid due date.')
        return
      }
      return void mutate({ type: 'set-due-date', dueDate })
    }
  }

  const statusItems = statuses.map((status) => (
    <ProjectsMenuItem key={status.key} disabled={pending} onClick={() => void mutate({ type: 'set-status', value: status.key })}>
      {status.label}
    </ProjectsMenuItem>
  ))
  const priorityItems = priorities.map((priority) => (
    <ProjectsMenuItem key={priority.value} disabled={pending} onClick={() => void mutate({ type: 'set-priority', value: priority.value })}>
      {priority.label}
    </ProjectsMenuItem>
  ))
  const assigneeItems = (
    <>
      {currentUserId ? <ProjectsMenuItem disabled={pending} onClick={() => void mutate({ type: 'set-assignee', userId: currentUserId })}>Assign to me</ProjectsMenuItem> : null}
      <ProjectsMenuItem disabled={pending} onClick={() => void mutate({ type: 'set-assignee', userId: null })}>Unassign</ProjectsMenuItem>
      {members.filter((member) => member.userId !== currentUserId).map((member) => (
        <ProjectsMenuItem key={member.userId} disabled={pending} onClick={() => void mutate({ type: 'set-assignee', userId: member.userId })}>{member.label}</ProjectsMenuItem>
      ))}
    </>
  )
  const labelItems = (
    <>
      <DropdownMenuSub>
        <ProjectsMenuSubTrigger>Add label</ProjectsMenuSubTrigger>
        <ProjectsMenuSubContent>
          {labels.map((label) => <ProjectsMenuItem key={label.id} disabled={pending} onClick={() => void mutate({ type: 'add-label', labelId: label.id })}>{label.name}</ProjectsMenuItem>)}
        </ProjectsMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <ProjectsMenuSubTrigger>Remove label</ProjectsMenuSubTrigger>
        <ProjectsMenuSubContent>
          {labels.map((label) => <ProjectsMenuItem key={label.id} disabled={pending} onClick={() => void mutate({ type: 'remove-label', labelId: label.id })}>{label.name}</ProjectsMenuItem>)}
        </ProjectsMenuSubContent>
      </DropdownMenuSub>
    </>
  )
  const moreItems = (
    <>
      <ProjectsMenuItem disabled={pending} onClick={() => { setFieldValue(''); setDialog('estimate') }}>Estimate</ProjectsMenuItem>
      <ProjectsMenuItem disabled={pending} onClick={() => { setFieldValue(''); setDialog('due-date') }}>Due date</ProjectsMenuItem>
      <ProjectsMenuItem variant="destructive" disabled={pending} onClick={() => setDialog('archive')}>Archive</ProjectsMenuItem>
    </>
  )

  return (
    <>
      <ActionMenu title="Status">{statusItems}</ActionMenu>
      <ActionMenu title="Priority">{priorityItems}</ActionMenu>
      <ActionMenu title="Assignee">{assigneeItems}</ActionMenu>
      <ActionMenu title="Labels">{labelItems}</ActionMenu>
      <ActionMenu title="More">{moreItems}</ActionMenu>
      <ActionMenu title="Actions" mobile>
        <DropdownMenuSub><ProjectsMenuSubTrigger>Status</ProjectsMenuSubTrigger><ProjectsMenuSubContent>{statusItems}</ProjectsMenuSubContent></DropdownMenuSub>
        <DropdownMenuSub><ProjectsMenuSubTrigger>Priority</ProjectsMenuSubTrigger><ProjectsMenuSubContent>{priorityItems}</ProjectsMenuSubContent></DropdownMenuSub>
        <DropdownMenuSub><ProjectsMenuSubTrigger>Assignee</ProjectsMenuSubTrigger><ProjectsMenuSubContent>{assigneeItems}</ProjectsMenuSubContent></DropdownMenuSub>
        <DropdownMenuSub><ProjectsMenuSubTrigger>Labels</ProjectsMenuSubTrigger><ProjectsMenuSubContent>{labelItems}</ProjectsMenuSubContent></DropdownMenuSub>
        {moreItems}
      </ActionMenu>
      <AlertDialog open={dialog !== null} onOpenChange={(open) => { if (!open) setDialog(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{dialog === 'archive' ? `Archive ${selected.length} issues?` : dialog === 'estimate' ? 'Set estimate' : 'Set due date'}</AlertDialogTitle>
            <AlertDialogDescription>{dialog === 'archive' ? 'The selected issues will be archived together.' : 'Leave this empty to clear the value on all selected issues.'}</AlertDialogDescription>
          </AlertDialogHeader>
          {dialog === 'estimate' ? <input aria-label="Estimate" type="number" min="0" max="100" value={fieldValue} onChange={(event) => setFieldValue(event.target.value)} className="border-line rounded-control border px-3 py-2" /> : null}
          {dialog === 'due-date' ? <input aria-label="Due date" type="date" value={fieldValue} onChange={(event) => setFieldValue(event.target.value)} className="border-line rounded-control border px-3 py-2" /> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={commitDialog}>{dialog === 'archive' ? 'Archive issues' : 'Apply'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

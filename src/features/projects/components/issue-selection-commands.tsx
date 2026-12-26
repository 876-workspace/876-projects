'use client'

import type { Issue, IssuePriority, Label } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { toast } from '@/components/ui/components/sonner'
import { issueBranchName } from '@/features/projects/branch-name'
import {
  shortcutLabel,
  type ShortcutAction,
} from '@/features/projects/shortcuts/registry'
import { useShortcutHandler } from '@/features/projects/shortcuts/shortcuts-host'
import {
  openCommandMenu,
  type CommandMenuItem,
} from '@/components/patterns/command-menu'

import { useCommandMenuItems } from '@/components/patterns/command-menu'
import { useIssueSelection } from '@/features/projects/issue-selection'

import { useIssueBulkUpdate } from './issue-bulk-mutation.js'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { FormRow } from '@/design-system/forms/form-row'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { RecordSelect } from '@/features/pickers/record-select'

/**
 * Selection-scoped commands for the global palette. While issues are
 * selected, the palette offers the actions that operate on the selection;
 * the move command performs the same revision-guarded bulk request — with
 * the same lossless undo — as the bulk toolbar.
 */
const PRIORITIES: ReadonlyArray<{ value: IssuePriority; label: string }> = [
  { value: 'none', label: 'No priority' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
]

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(done)
  } catch {
    toast.error('Copy failed.')
  }
}

export function IssueSelectionCommands({
  issues,
  projects,
  statuses = [],
  members = [],
  labels = [],
  currentUserId,
}: {
  issues: readonly Issue[]
  projects: readonly { id: string; name: string }[]
  statuses?: readonly { key: string; label: string }[]
  members?: ReadonlyArray<{ userId: string; label: string }>
  labels?: readonly Pick<Label, 'id' | 'name' | 'parentId' | 'isGroup'>[]
  currentUserId?: string
}) {
  const router = useRouter()
  const selection = useIssueSelection()
  const { selectedIds } = selection
  const { mutate, pending, selected } = useIssueBulkUpdate(issues)
  const noun = (n: number) => (n === 1 ? 'issue' : 'issues')

  // Keyboard actions on the issue list, from the shared registry.
  const highlighted = issues.find((i) => i.id === selection.highlightedId)
  const moveHighlight = (delta: number) => {
    const ids = selection.visibleIds
    if (ids.length === 0) return
    const index = selection.highlightedId
      ? ids.indexOf(selection.highlightedId)
      : -1
    const next = Math.max(0, Math.min(ids.length - 1, index + delta))
    selection.highlight(ids[next])
  }
  const withTarget = (query: string) => () => {
    if (selectedIds.size === 0 && highlighted) selection.toggle(highlighted.id)
    openCommandMenu(query)
  }
  const hasRows = issues.length > 0
  useShortcutHandler('move-down', hasRows ? () => moveHighlight(1) : null)
  useShortcutHandler('move-up', hasRows ? () => moveHighlight(-1) : null)
  useShortcutHandler(
    'toggle-select',
    highlighted ? () => selection.toggle(highlighted.id) : null
  )
  useShortcutHandler(
    'open',
    highlighted
      ? () =>
          router.push(`/issues/${encodeURIComponent(highlighted.identifier)}`)
      : null
  )
  useShortcutHandler(
    'edit',
    highlighted
      ? () =>
          router.push(
            `/issues/${encodeURIComponent(highlighted.identifier)}/edit`
          )
      : null
  )
  useShortcutHandler(
    'back',
    selectedIds.size > 0 ? () => selection.clear() : null
  )
  useShortcutHandler('set-status', hasRows ? withTarget('status') : null)
  useShortcutHandler('set-assignee', hasRows ? withTarget('assign') : null)
  useShortcutHandler('set-priority', hasRows ? withTarget('priority') : null)
  useShortcutHandler('set-labels', hasRows ? withTarget('label') : null)
  const [moveOpen, setMoveOpen] = useState(false)
  const [projectId, setProjectId] = useState('')

  const count = selectedIds.size
  const group = `${count} selected ${noun(count)}`
  const item = (
    title: string,
    keywords: string[],
    onSelect: () => void,
    action?: ShortcutAction
  ): CommandMenuItem => ({
    group,
    title,
    keywords: [...keywords, 'selected', 'issues'],
    shortcut: action ? shortcutLabel(action) : undefined,
    onSelect,
  })
  const labelName = (label: (typeof labels)[number]) => {
    const parent = label.parentId
      ? labels.find((candidate) => candidate.id === label.parentId)
      : undefined
    return parent ? `${parent.name} / ${label.name}` : label.name
  }
  const commandItems: CommandMenuItem[] =
    count === 0
      ? []
      : [
          ...statuses.map((status) =>
            item(
              `Set status: ${status.label}`,
              ['status', status.key],
              () => void mutate({ type: 'set-status', value: status.key }),
              'set-status'
            )
          ),
          ...PRIORITIES.map((priority) =>
            item(
              `Set priority: ${priority.label}`,
              ['priority'],
              () =>
                void mutate({ type: 'set-priority', value: priority.value }),
              'set-priority'
            )
          ),
          ...(currentUserId
            ? [
                item(
                  'Assign to me',
                  ['assignee', 'assign'],
                  () =>
                    void mutate({
                      type: 'set-assignee',
                      userId: currentUserId,
                    }),
                  'set-assignee'
                ),
              ]
            : []),
          item(
            'Unassign',
            ['assignee', 'assign'],
            () => void mutate({ type: 'set-assignee', userId: null })
          ),
          ...members
            .filter((member) => member.userId !== currentUserId)
            .map((member) =>
              item(
                `Assign to ${member.label}`,
                ['assignee', 'assign'],
                () =>
                  void mutate({ type: 'set-assignee', userId: member.userId })
              )
            ),
          ...labels
            .filter((label) => !label.isGroup)
            .flatMap((label) => [
              item(
                `Add label: ${labelName(label)}`,
                ['label', 'labels'],
                () => void mutate({ type: 'add-label', labelId: label.id }),
                'set-labels'
              ),
              item(
                `Remove label: ${labelName(label)}`,
                ['label', 'labels'],
                () => void mutate({ type: 'remove-label', labelId: label.id })
              ),
            ]),
          ...(projects.length > 0
            ? [
                item('Move to project…', ['move', 'project'], () =>
                  setMoveOpen(true)
                ),
              ]
            : []),
          ...[1, 2, 3, 5, 8].map((estimate) =>
            item(
              `Set estimate: ${estimate}`,
              ['estimate', 'points'],
              () => void mutate({ type: 'set-estimate', estimate })
            )
          ),
          item(
            'Clear estimate',
            ['estimate'],
            () => void mutate({ type: 'set-estimate', estimate: null })
          ),
          item(
            'Clear due date',
            ['due', 'date'],
            () => void mutate({ type: 'set-due-date', dueDate: null })
          ),
          item(
            'Copy ID',
            ['copy', 'identifier', 'key'],
            () =>
              void copyText(
                selected.map((issue) => issue.identifier).join(', '),
                'ID copied'
              )
          ),
          item(
            'Copy link',
            ['copy', 'url'],
            () =>
              void copyText(
                selected
                  .map(
                    (issue) =>
                      `${window.location.origin}/issues/${encodeURIComponent(issue.identifier)}`
                  )
                  .join('\n'),
                'Link copied'
              )
          ),
          item(
            'Copy branch name',
            ['copy', 'git', 'branch'],
            () =>
              void copyText(
                selected
                  .map(
                    (issue) =>
                      issue.branchName ??
                      issueBranchName(issue.identifier, issue.title)
                  )
                  .join('\n'),
                'Branch name copied'
              )
          ),
          item(
            'Delete (archive) selected issues',
            ['delete', 'archive', 'remove'],
            () => void mutate({ type: 'archive' })
          ),
        ]
  useCommandMenuItems(commandItems)

  async function move() {
    const moved = await mutate({
      type: 'set-project',
      projectId: projectId || null,
    })
    if (moved) setMoveOpen(false)
  }

  return (
    <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Move {selected.length} {selected.length === 1 ? 'issue' : 'issues'}{' '}
            to project
          </DialogTitle>
          <DialogDescription>
            The selected issues move together. Goal, task list and cycle
            associations that belong to the current project are cleared.
          </DialogDescription>
        </DialogHeader>
        <FormRow label="Project" htmlFor="issue-move-project">
          <RecordSelect
            kind="project"
            id="issue-move-project"
            disabled={pending}
            value={projectId}
            onValueChange={(next) => setProjectId(next)}
            options={projects.map((item) => ({
              value: item.id,
              name: item.name,
            }))}
            placeholder="No project"
            clearLabel="No project"
          />
        </FormRow>
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => setMoveOpen(false)}
          >
            Cancel
          </Button>
          <ActionButton
            type="button"
            busy={pending}
            disabled={selected.length === 0}
            onClick={() => void move()}
          >
            Move
          </ActionButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

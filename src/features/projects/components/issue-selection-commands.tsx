'use client'

import type { Issue } from '@876/projects/contracts'
import { useState } from 'react'

import { useProjectsCommandItems } from '@/design-system/overlays/projects-command-menu'
import {
  ProjectsDialog,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogFooter,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
} from '@/design-system/overlays/projects-dialog'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { useIssueSelection } from '@/features/projects/issue-selection'

import { useIssueBulkUpdate } from './issue-bulk-mutation.js'

/**
 * Selection-scoped commands for the global palette. While issues are
 * selected, the palette offers the actions that operate on the selection;
 * the move command performs the same revision-guarded bulk request — with
 * the same lossless undo — as the bulk toolbar.
 */
export function IssueSelectionCommands({
  issues,
  projects,
}: {
  issues: readonly Issue[]
  projects: readonly { id: string; name: string }[]
}) {
  const { selectedIds } = useIssueSelection()
  const { mutate, pending, selected } = useIssueBulkUpdate(issues)
  const [moveOpen, setMoveOpen] = useState(false)
  const [projectId, setProjectId] = useState('')

  const count = selectedIds.size
  useProjectsCommandItems(
    count > 0 && projects.length > 0
      ? [
          {
            group: 'Selected issues',
            title: `Move ${count} selected ${count === 1 ? 'issue' : 'issues'} to project…`,
            keywords: ['move', 'project', 'selected', 'issues'],
            onSelect: () => setMoveOpen(true),
          },
        ]
      : []
  )

  async function move() {
    const moved = await mutate({
      type: 'set-project',
      projectId: projectId || null,
    })
    if (moved) setMoveOpen(false)
  }

  return (
    <ProjectsDialog open={moveOpen} onOpenChange={setMoveOpen}>
      <ProjectsDialogContent>
        <ProjectsDialogHeader>
          <ProjectsDialogTitle>
            Move {selected.length} {selected.length === 1 ? 'issue' : 'issues'}{' '}
            to project
          </ProjectsDialogTitle>
          <ProjectsDialogDescription>
            The selected issues move together. Goal, task list and cycle
            associations that belong to the current project are cleared.
          </ProjectsDialogDescription>
        </ProjectsDialogHeader>
        <ProjectsFormRow label="Project" htmlFor="issue-move-project">
          <ProjectsNativeSelect
            id="issue-move-project"
            value={projectId}
            disabled={pending}
            onChange={(event) => setProjectId(event.target.value)}
          >
            <option value="">No project</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </ProjectsNativeSelect>
        </ProjectsFormRow>
        <ProjectsDialogFooter>
          <ProjectsButton
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => setMoveOpen(false)}
          >
            Cancel
          </ProjectsButton>
          <ProjectsButton
            type="button"
            disabled={pending || selected.length === 0}
            onClick={() => void move()}
          >
            Move
          </ProjectsButton>
        </ProjectsDialogFooter>
      </ProjectsDialogContent>
    </ProjectsDialog>
  )
}

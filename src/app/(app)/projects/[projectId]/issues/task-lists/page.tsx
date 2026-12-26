import type { Metadata } from 'next'

import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { serveListRows } from '@/features/lists/load-list'
import { TaskListsList } from '@/features/lists/task-lists-list'
import { loadProjectOfIssues } from '@/features/projects/issues/issue-list-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export const metadata: Metadata = { title: 'Task lists' }

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ProjectTaskListsPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const project = await loadProjectOfIssues((await params).projectId)
  // The layout says why the project is not there.
  if (project.error) return null
  const { id } = project.data
  const canEdit = canAccess(access, 'projects.edit')
  const [served, lists] = await Promise.all([
    serveListRows('projects.task-lists', await searchParams, { project: id }),
    canEdit ? projects.taskLists.list(orgId, id) : null,
  ])
  const newHref = canEdit
    ? `/task-lists/new?project=${encodeURIComponent(id)}`
    : undefined
  return (
    <TaskListsList
      projectId={id}
      served={served}
      // Without the whole order the lists can be edited but not moved.
      order={lists ? (lists.data?.data ?? []).map((list) => list.id) : null}
      newHref={newHref}
      actions={[
        ...(newHref ? [newAction('task-lists', newHref, 'New task list')] : []),
        {
          id: 'task-lists.issues',
          kind: 'link',
          href: `/projects/${encodeURIComponent(id)}/issues`,
          label: 'Issues',
          placement: 'secondary',
        },
      ]}
    />
  )
}

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  listProjectGoals,
  listProjectTaskLists,
} from '@/lib/work-structure-data'

import { NewIssueForm } from './issue-form.js'
import { Callout } from '@/design-system/data/callout'

export async function NewIssueData({ parentRef }: { parentRef?: string }) {
  const { orgId } = await requireProjectsContext()
  const [
    types,
    projectList,
    fields,
    labels,
    issueList,
    members,
    cycles,
    parentIssue,
  ] = await Promise.all([
    projects.workItemTypes.list(orgId),
    projects.projects.list(orgId, { limit: 100 }),
    projects.customFields.list(orgId),
    projects.labels.list(orgId),
    projects.issues.list(orgId, { limit: 100, order: 'updated' }),
    loadMemberLabels(orgId),
    projects.cycles.list(orgId),
    parentRef
      ? projects.issues.retrieve(orgId, parentRef)
      : Promise.resolve({ data: null, error: null }),
  ])
  const states = await projects.workflowStates.list(orgId, {
    teamId: parentIssue.data?.teamId ?? undefined,
  })
  const projectItems = projectList.data?.data ?? []
  const defaultTypeId = (types.data?.data ?? []).find(
    (type) => type.isDefault
  )?.id
  const layoutResult = await projects.layouts.resolve(orgId, {
    entity: 'work-item',
    ...(defaultTypeId ? { workItemTypeId: defaultTypeId } : {}),
  })
  const goalResults = await listProjectGoals(orgId, projectItems)
  const taskListResults = await listProjectTaskLists(orgId, projectItems)
  const loadError = [
    types.error,
    states.error,
    projectList.error,
    fields.error,
    labels.error,
    issueList.error,
    members.error,
    cycles.error,
    parentIssue.error,
    ...goalResults.map((result) => result.error),
    ...taskListResults.map((result) => result.error),
  ].find(Boolean)

  return (
    <div className="space-y-4">
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some issue options could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <NewIssueForm
        workItemTypes={types.data?.data ?? []}
        workflowStates={states.data?.data ?? []}
        projects={projectItems}
        goals={goalResults.flatMap((result) => result.data?.data ?? [])}
        taskLists={taskListResults.flatMap((result) => result.data?.data ?? [])}
        cycles={cycles.data?.data ?? []}
        customFields={fields.data?.data ?? []}
        labels={labels.data?.data ?? []}
        issues={[
          ...(issueList.data?.data ?? []).filter(
            (item) => item.id !== parentIssue.data?.id
          ),
          ...(parentIssue.data ? [parentIssue.data] : []),
        ]}
        initialParentIssueId={parentIssue.data?.id ?? ''}
        members={Object.entries(members.labels).map(([userId, label]) => ({
          userId,
          label,
        }))}
        layout={layoutResult.data ?? null}
      />
    </div>
  )
}

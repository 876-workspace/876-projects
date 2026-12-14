import { recordDisplayName } from '@/lib/records/display-name'
import { notFound } from 'next/navigation'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { getTimeClient } from '@/lib/clients/time'

import { projectTimeHref } from './time-links.js'
import { TimeEntriesPanel } from './time-entries-panel.js'
import { todayEntryDate } from './time-entry-input.js'
import { toTimeEntryRows } from './time-entry-rows.js'
import { Callout } from '@/design-system/data/callout'

type Props = {
  orgId: string
  userId: string
  projectId: string
  entryParam?: string
  canEdit: boolean
}

export async function ProjectTimeData({
  orgId,
  userId,
  projectId,
  entryParam,
  canEdit,
}: Props) {
  const time = await getTimeClient()
  const [entriesResult, issuesResult, projectResult, members] =
    await Promise.all([
      time.entries.list(orgId, {
        contextService: 'projects',
        parentContextId: projectId,
      }),
      projects.issues.list(orgId, { project: projectId, limit: 100 }),
      projects.projects.retrieve(orgId, projectId),
      loadMemberLabels(orgId),
    ])

  if (projectResult.error?.code === 'projects/project-not-found') notFound()

  const loadError =
    entriesResult.error ??
    issuesResult.error ??
    projectResult.error ??
    members.error
  const entries = entriesResult.data?.data ?? []
  const projectName = recordDisplayName(projectResult.data?.name, 'Project unavailable', projectId)
  const projectNames = new Map([[projectId, projectName]])
  const issueTitles = new Map(
    (issuesResult.data?.data ?? []).map((issue) => [issue.id, issue.title])
  )
  const editingEntry =
    entryParam && entryParam !== 'new'
      ? (entries.find((entry) => entry.id === entryParam) ?? null)
      : null
  const projectOptions = [{ id: projectId, name: projectName }]
  const workerLabels: Record<string, string> = {}
  for (const [id, label] of Object.entries(members.labels ?? {}))
    workerLabels[id] = label

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some time data could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <p className="text-fg-muted text-small">
        Project time reads from the shared Time service with parent project{' '}
        {projectName}.
      </p>
      <TimeEntriesPanel
        rows={toTimeEntryRows(
          entries,
          { projectNames, issueTitles },
          workerLabels
        )}
        projects={projectOptions}
        baseHref={projectTimeHref(projectId)}
        defaultDate={todayEntryDate()}
        projectId={projectId}
        canEdit={canEdit}
        createOpen={entryParam === 'new'}
        editingEntry={editingEntry}
        emptyTitle="No time logged against this project yet."
      />
    </div>
  )
}

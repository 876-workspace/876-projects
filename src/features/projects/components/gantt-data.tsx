import { GanttBaselines } from '@/features/projects/components/gantt-baselines'
import { GanttView } from '@/features/projects/components/gantt-view'
import { canAccess, resolveAccessContext } from '@/lib/auth/access-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

export async function GanttData({
  orgId,
  projectId,
  baselineId,
}: {
  orgId: string
  projectId: string
  baselineId?: string
}) {
  const { userId } = await requireProjectsContext()
  const [ganttResult, baselineResult, access] = await Promise.all([
    projects.gantt.retrieve(orgId, projectId, { includeSubItems: true }),
    projects.baselines.list(orgId, projectId),
    resolveAccessContext(userId, orgId),
  ])

  if (ganttResult.error || !ganttResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The timeline could not be loaded"
      >
        {ganttResult.error?.message ?? 'The timeline could not be loaded.'}
      </Callout>
    )

  const baselines = baselineResult.data?.data ?? []
  const selectedBaselineId = baselineId ?? baselines[0]?.id ?? null
  const comparisonResult = selectedBaselineId
    ? await projects.baselines.comparison(orgId, projectId, selectedBaselineId)
    : null
  const baselineError = baselineResult.error ?? comparisonResult?.error ?? null
  const canEdit =
    access.status === 'ok' && canAccess(access.context, 'projects.edit')

  return (
    <div className="flex flex-col gap-4">
      {baselineError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some baseline data could not be loaded"
        >
          {baselineError.message}
        </Callout>
      ) : null}
      <GanttView
        gantt={ganttResult.data}
        issuesBaseHref="/issues"
        canEdit={
          canEdit &&
          access.status === 'ok' &&
          canAccess(access.context, 'issues.edit')
        }
      />
      <GanttBaselines
        projectId={projectId}
        baselines={baselines}
        selectedBaselineId={selectedBaselineId}
        comparison={comparisonResult?.data ?? null}
        canEdit={canEdit}
      />
    </div>
  )
}

import 'server-only'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsCard } from '@/design-system/primitives/projects-card'

export async function NativeChecklistData({
  orgId,
  runId,
}: {
  orgId: string
  runId: string
}) {
  const result = await projects.delivery.tasks.listNativeChecklists(
    orgId,
    runId
  )
  if (result.error)
    return (
      <ProjectsNotice
        tone="warning"
        title="Agent checklist history could not be loaded"
        description={result.error.message}
      />
    )
  if (result.data.length === 0) return null
  return (
    <section className="mt-6 flex flex-col gap-3">
      <h3 className="text-fg font-medium">Agent checklist (raw)</h3>
      {result.data.map((snapshot) => (
        <details key={snapshot.id}>
          <summary className="text-fg-muted cursor-pointer text-sm">
            {new Date(snapshot.createdAt * 1000).toISOString()} ·{' '}
            {snapshot.syncStatus === 'degraded'
              ? 'Tasks sync degraded'
              : snapshot.syncStatus}
          </summary>
          <ProjectsCard>
            <ul className="flex flex-col gap-2">
              {snapshot.items.map((item, index) => (
                <li key={`${item.externalTaskId}:${index}`} className="text-sm">
                  {item.title}{' '}
                  <span className="text-fg-muted">
                    [
                    {item.lintCodes.includes('TASK_STRUCTURAL_WRAPPER')
                      ? 'invalid semantic title'
                      : item.effectiveTaskClass}
                    ] · {item.status}
                  </span>
                </li>
              ))}
            </ul>
          </ProjectsCard>
        </details>
      ))}
    </section>
  )
}

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { DevelopCapture } from './develop-capture.js'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { Callout } from '@/design-system/data/callout'

function captureTone(status: string): StatusTone {
  if (status === 'promoted') return 'positive'
  if (status === 'discarded') return 'neutral'
  return 'info'
}

export async function CapturesData({
  status,
  canEdit = false,
}: {
  status?: 'inbox' | 'promoted' | 'discarded'
  canEdit?: boolean
}) {
  const { orgId } = await requireProjectsContext()
  const result = await projects.captures.list(orgId, status ? { status } : {})
  const captures = result.data?.data ?? []
  const projectOptions = canEdit
    ? await projects.projects.list(orgId, { limit: 100 })
    : null
  if (projectOptions?.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Projects could not be loaded"
      >
        {projectOptions.error.message}
      </Callout>
    )
  const options =
    projectOptions?.data?.data.map((project) => ({
      id: project.id,
      name: project.name,
    })) ?? []

  const uniqueStatuses = new Set(captures.map((capture) => capture.status))
  const foldStatus =
    Boolean(status) || (captures.length >= 2 && uniqueStatuses.size === 1)
  const columns = [
    { key: 'idea', header: 'Idea' },
    ...(!foldStatus ? [{ key: 'status', header: 'Status' }] : []),
    { key: 'hint', header: 'Project hint' },
  ]

  return (
    <div className="flex flex-col gap-3">
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some inbox data could not be loaded"
        >
          {result.error.message}
        </Callout>
      ) : null}
      <ProjectsTableCard
        ariaLabel="Inbox"
        description={
          foldStatus && captures[0]
            ? `All ${captures[0].status}`
            : 'Captured ideas waiting to become work.'
        }
        footer={`${captures.length} ${captures.length === 1 ? 'capture' : 'captures'} in this view`}
      >
        <div className="hidden min-w-0 sm:block">
          <ProjectsTable caption="Inbox captures" columns={columns}>
            {captures.length === 0 ? (
              <ProjectsTableEmpty
                colSpan={columns.length}
                title="No captures"
              />
            ) : (
              captures.map((capture) => (
                <tr key={capture.id}>
                  <td>
                    <span className="text-fg text-body block font-medium">
                      {capture.title}
                    </span>
                    {canEdit && capture.status === 'inbox' ? (
                      <DevelopCapture
                        captureId={capture.id}
                        projectId={capture.projectId}
                        projects={options}
                      />
                    ) : null}
                  </td>
                  {!foldStatus ? (
                    <td>
                      <StatusDot tone={captureTone(capture.status)}>
                        {capture.status}
                      </StatusDot>
                    </td>
                  ) : null}
                  <td className="text-fg-muted text-caption font-mono">
                    {capture.projectId ?? '—'}
                  </td>
                </tr>
              ))
            )}
          </ProjectsTable>
        </div>
        <div className="sm:hidden">
          {captures.length === 0 ? (
            <p className="text-fg-muted text-small py-8 text-center">
              No captures
            </p>
          ) : (
            <ul className="divide-divider divide-y">
              {captures.map((capture) => (
                <li key={capture.id} className="px-4 py-3">
                  <p className="text-fg text-[0.9375rem] font-medium">
                    {capture.title}
                  </p>
                  <p className="text-fg-muted mt-0.5 line-clamp-2 text-xs">
                    {capture.body ?? capture.status}
                  </p>
                  {!foldStatus ? (
                    <div className="mt-1.5">
                      <StatusDot tone={captureTone(capture.status)}>
                        {capture.status}
                      </StatusDot>
                    </div>
                  ) : null}
                  {canEdit && capture.status === 'inbox' ? (
                    <DevelopCapture
                      captureId={capture.id}
                      projectId={capture.projectId}
                      projects={options}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </ProjectsTableCard>
    </div>
  )
}

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { DevelopCapture } from './develop-capture'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
      <ProjectsNotice
        title="Projects could not be loaded"
        description={projectOptions.error.message}
      />
    )
  const options =
    projectOptions?.data?.data.map((project) => ({
      id: project.id,
      name: project.name,
    })) ?? []

  return (
    <div className="flex flex-col gap-3">
      {result.error ? (
        <ProjectsNotice
          title="Some inbox data could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <ProjectsTableCard
        ariaLabel="Inbox"
        description="Captured ideas waiting to become work."
        footer={`${captures.length} captures in this view`}
      >
        <div className="hidden min-w-0 sm:block">
          <ProjectsTable
            caption="Inbox captures"
            columns={[
              { key: 'idea', header: 'Idea' },
              { key: 'status', header: 'Status' },
              { key: 'hint', header: 'Project hint' },
            ]}
          >
            {captures.length === 0 ? (
              <ProjectsTableEmpty colSpan={3} title="No captures" />
            ) : (
              captures.map((capture) => (
                <tr key={capture.id}>
                  <td>
                    <span className="text-fg block text-[12.5px] font-medium">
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
                  <td>
                    <StatusDot tone={captureTone(capture.status)}>
                      {capture.status}
                    </StatusDot>
                  </td>
                  <td className="font-mono text-[11.5px]">
                    {capture.projectId ?? '—'}
                  </td>
                </tr>
              ))
            )}
          </ProjectsTable>
        </div>
        <div className="sm:hidden">
          {captures.length === 0 ? (
            <p className="text-fg-muted py-8 text-center text-[12.5px]">
              No captures
            </p>
          ) : (
            <ul className="divide-line divide-y">
              {captures.map((capture) => (
                <li key={capture.id} className="py-3">
                  <p className="text-fg text-[13px] font-medium">
                    {capture.title}
                  </p>
                  <p className="text-fg-muted mt-0.5 line-clamp-2 text-xs">
                    {capture.body ?? capture.status}
                  </p>
                  <div className="mt-1.5">
                    <StatusDot tone={captureTone(capture.status)}>
                      {capture.status}
                    </StatusDot>
                  </div>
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

import Link from 'next/link'
import type { Project } from '@876/projects/contracts'
import { formatDate } from '@876/projects-ui/format-date'
import {
  formatProjectHealth,
  formatProjectStatus,
} from '@876/projects-ui/status-badges'
import type { ProjectFilterStatus } from '@876/projects-ui/status-options'
import { Plus } from '@876/ui/icons'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { StatusChip, type StatusTone } from '@/design-system/data/status-dot'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

function statusTone(status: Project['status']): StatusTone {
  switch (status) {
    case 'active':
      return 'info'
    case 'paused':
      return 'warning'
    case 'completed':
      return 'positive'
    default:
      return 'neutral'
  }
}

function healthTone(health: Project['health']): StatusTone {
  switch (health) {
    case 'on-track':
      return 'positive'
    case 'at-risk':
      return 'warning'
    case 'off-track':
      return 'negative'
    default:
      return 'neutral'
  }
}

function ProjectRow({ project }: { project: Project }) {
  const href = `/projects/${project.id}`
  return (
    <ProjectsTableRow href={href}>
      <td>
        <Link
          href={href}
          className="focus-visible:outline-info text-fg text-body block min-w-0 rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {project.name}
        </Link>
        <p className="text-fg-muted mt-0.5 max-w-md truncate text-[11px]">
          {project.key}
          {project.description ? ` · ${project.description}` : ''}
        </p>
      </td>
      <td className="text-fg-muted font-mono text-[11.5px]">
        {project.leadUserId ?? <span className="text-fg-subtle">—</span>}
      </td>
      <td>
        <StatusChip tone={statusTone(project.status)}>
          {formatProjectStatus(project.status)}
        </StatusChip>
      </td>
      <td>
        <StatusChip tone={healthTone(project.health)}>
          {formatProjectHealth(project.health)}
        </StatusChip>
      </td>
      <td className="projects-numeric text-fg-muted text-xs">
        {formatDate(project.targetDate)}
      </td>
    </ProjectsTableRow>
  )
}

function ProjectMobileRow({ project }: { project: Project }) {
  return (
    <Link
      href={`/projects/${project.id}`}
      className="border-line focus-visible:outline-info block border-b px-4 py-3 last:border-b-0 focus-visible:outline-2 focus-visible:-outline-offset-2"
    >
      <span className="text-fg block truncate text-[13px] font-medium">
        {project.name}
      </span>
      <span className="text-fg-muted mt-0.5 block truncate text-[11.5px]">
        {project.key} · {formatProjectStatus(project.status)} ·{' '}
        {formatProjectHealth(project.health)}
        {project.targetDate ? ` · ${formatDate(project.targetDate)}` : ''}
      </span>
    </Link>
  )
}

export async function ProjectsData({
  status,
}: {
  status: ProjectFilterStatus
}) {
  const { orgId } = await requireProjectsContext()
  const result = await projects.projects.list(orgId, {
    status: status === 'all' ? undefined : status,
    limit: 100,
    signal: AbortSignal.timeout(10_000),
  })
  const rows = result.data?.data ?? []

  return (
    <div className="flex flex-col gap-3">
      {result.error ? (
        <ProjectsNotice
          title="Some project data could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <ProjectsTableCard
        ariaLabel="Projects"
        description={`${rows.length} projects in this view`}
        footer={
          result.data?.has_more
            ? 'More projects are available. Narrow the view to find a project.'
            : `${rows.length} projects`
        }
      >
        <div className="hidden overflow-x-auto sm:block">
          <ProjectsTable
            caption="Projects"
            columns={[
              { key: 'project', header: 'Project' },
              { key: 'lead', header: 'Lead' },
              { key: 'status', header: 'Status' },
              { key: 'health', header: 'Health' },
              { key: 'target', header: 'Target' },
            ]}
          >
            {rows.length === 0 ? (
              <ProjectsTableEmpty
                colSpan={5}
                title="No projects yet"
                description="Create a project to start organizing work."
                action={
                  <ProjectsButton href="/projects/new" size="sm">
                    <Plus aria-hidden="true" />
                    New project
                  </ProjectsButton>
                }
              />
            ) : (
              rows.map((project) => (
                <ProjectRow key={project.id} project={project} />
              ))
            )}
          </ProjectsTable>
        </div>
        <div className="divide-line border-line divide-y border-y sm:hidden">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-4 py-12 text-center">
              <p className="text-fg text-[13px] font-medium">No projects yet</p>
              <p className="text-fg-muted text-xs">
                Create a project to start organizing work.
              </p>
              <div className="mt-2.5">
                <ProjectsButton href="/projects/new" size="sm">
                  <Plus aria-hidden="true" />
                  New project
                </ProjectsButton>
              </div>
            </div>
          ) : (
            rows.map((project) => (
              <ProjectMobileRow key={project.id} project={project} />
            ))
          )}
        </div>
      </ProjectsTableCard>
    </div>
  )
}

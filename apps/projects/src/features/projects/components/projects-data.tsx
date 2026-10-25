import Link from 'next/link'
import type { Project } from '@876/projects/contracts'
import { formatDate } from '@/features/projects/format-date'
import {
  formatProjectHealth,
  formatProjectStatus,
} from '@/features/projects/status-badges'
import type { ProjectFilterStatus } from '@/features/projects/status-options'
import { Plus } from '@/components/ui/icons'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { personLabel, type PersonLabels } from '@/lib/people/display'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { StatusChip } from '@/design-system/data/status-dot'
import {
  projectHealthTone,
  projectStatusTone,
} from '@/design-system/data/status-tones'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

function projectMeta(project: Project): string {
  return project.description
    ? `${project.key} · ${project.description}`
    : project.key
}

function ProjectRow({
  project,
  people,
}: {
  project: Project
  people: PersonLabels
}) {
  const href = `/projects/${project.id}`
  return (
    <ProjectsTableRow href={href}>
      <td className="max-w-0 min-w-56">
        <Link
          href={href}
          className="projects-cell-title focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {project.name}
        </Link>
        <span className="projects-cell-meta">{projectMeta(project)}</span>
      </td>
      <td className={project.leadUserId ? 'text-fg-body' : 'text-fg-subtle'}>
        {personLabel(people, project.leadUserId, 'No lead')}
      </td>
      <td>
        <StatusChip tone={projectStatusTone(project.status)}>
          {formatProjectStatus(project.status)}
        </StatusChip>
      </td>
      <td>
        <StatusChip tone={projectHealthTone(project.health)}>
          {formatProjectHealth(project.health)}
        </StatusChip>
      </td>
      <td className="projects-numeric text-fg-body">
        {project.targetDate ? formatDate(project.targetDate) : '—'}
      </td>
    </ProjectsTableRow>
  )
}

function ProjectMobileRow({ project }: { project: Project }) {
  return (
    <Link
      href={`/projects/${project.id}`}
      className="projects-list-row focus-visible:outline-info focus-visible:outline-2 focus-visible:-outline-offset-2"
    >
      <span className="min-w-0 flex-1">
        <span className="projects-cell-title">{project.name}</span>
        <span className="projects-cell-meta">
          {project.key} · {formatProjectStatus(project.status)}
          {project.targetDate ? ` · ${formatDate(project.targetDate)}` : ''}
        </span>
      </span>
      <StatusChip tone={projectHealthTone(project.health)}>
        {formatProjectHealth(project.health)}
      </StatusChip>
    </Link>
  )
}

function countLabel(count: number, hasMore: boolean): string {
  const noun = count === 1 ? 'project' : 'projects'
  return hasMore ? `First ${count} ${noun}` : `${count} ${noun}`
}

export async function ProjectsData({
  status,
}: {
  status: ProjectFilterStatus
}) {
  const { orgId } = await requireProjectsContext()
  const [result, members] = await Promise.all([
    projects.projects.list(orgId, {
      status: status === 'all' ? undefined : status,
      limit: 100,
      signal: AbortSignal.timeout(10_000),
    }),
    loadMemberLabels(orgId),
  ])
  const rows = result.data?.data ?? []
  const hasMore = result.data?.has_more ?? false
  const emptyAction = (
    <ProjectsButton href="/projects/new" size="sm">
      <Plus aria-hidden="true" />
      New project
    </ProjectsButton>
  )

  return (
    <>
      {result.error ? (
        <ProjectsNotice
          title="Some project data could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <ProjectsTableCard
        ariaLabel="Projects"
        description={`${countLabel(rows.length, hasMore)} in this view`}
        footer={
          hasMore
            ? 'More projects are available. Narrow the view to find a project.'
            : undefined
        }
      >
        <div className="hidden sm:block">
          <ProjectsTable
            caption="Projects"
            columns={[
              { key: 'project', header: 'Project' },
              { key: 'lead', header: 'Lead' },
              { key: 'status', header: 'Status' },
              { key: 'health', header: 'Health' },
              {
                key: 'target',
                header: 'Target',
                className: 'projects-numeric',
              },
            ]}
          >
            {rows.length === 0 ? (
              <ProjectsTableEmpty
                colSpan={5}
                title="No projects yet"
                description="Create a project to start organizing work."
                action={emptyAction}
              />
            ) : (
              rows.map((project) => (
                <ProjectRow
                  key={project.id}
                  project={project}
                  people={members.labels}
                />
              ))
            )}
          </ProjectsTable>
        </div>
        <div className="projects-list-rows sm:hidden">
          {rows.length === 0 ? (
            <ProjectsEmptyState
              title="No projects yet"
              description="Create a project to start organizing work."
              action={emptyAction}
            />
          ) : (
            rows.map((project) => (
              <ProjectMobileRow key={project.id} project={project} />
            ))
          )}
        </div>
      </ProjectsTableCard>
    </>
  )
}

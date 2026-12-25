'use client'

import type { ProjectListRow } from '@876/projects/contracts'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import { useResourceViewContext } from '@/design-system/views'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@/features/projects/format-date'
import { ProjectMark } from '@/design-system/primitives/project-mark'
import {
  formatProjectHealth,
  formatProjectStatus,
} from '@/features/projects/status-badges'
import {
  projectHealthTone,
  projectStatusTone,
} from '@/features/projects/status-tones'
import { personLabel } from '@/lib/people/display'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  DateCell,
  HealthCell,
  NONE,
  PersonCell,
  RecordName,
  StatusCell,
  workLabel,
  WorkProgressCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage, ListRowContext } from './list-types'
import { ProjectsTimeline } from './projects-timeline'

export const projectHref = ({ id }: { id: string }) =>
  `/projects/${encodeURIComponent(id)}`

const leadOf = (project: ProjectListRow) =>
  project.leadUserId ?? project.leadMembershipId ?? null

const Mark = ({ project }: { project: ProjectListRow }) => (
  <span aria-hidden="true" className="flex shrink-0">
    <ProjectMark
      name={project.name}
      identity={project.identity}
      className="size-6 rounded-md text-[10px]"
    />
  </span>
)

/** Runs under way and failed, and Issues that are stuck. */
function activityOf({ progress, blockedIssueCount }: ProjectListRow) {
  const { active, failed } = progress.runs
  return [
    active ? `${active} active` : null,
    failed ? `${failed} failed` : null,
    blockedIssueCount ? `${blockedIssueCount} blocked` : null,
  ].filter(Boolean)
}

function ActivityCell({ project }: { project: ProjectListRow }) {
  const parts = activityOf(project)
  if (!parts.length) return NONE
  const wrong = project.progress.runs.failed || project.blockedIssueCount
  return (
    <span className={wrong ? 'text-bad-fg' : undefined}>
      {parts.join(' · ')}
    </span>
  )
}

const checks = (...counts: Array<[number, string]>) => {
  const shown = counts.filter(([count]) => count > 0)
  return shown.length
    ? shown.map(([count, label]) => `${count} ${label}`).join(' · ')
    : NONE
}

const definition: ListDefinition<ProjectListRow> = {
  copy: {
    section: 'Projects',
    noun: 'projects',
    empty: {
      title: 'No projects yet',
      description:
        'A project holds the issues, plans and releases of one goal.',
    },
    noResults: { title: 'No projects match' },
    error: { title: 'Projects could not be loaded' },
  },
  searchPlaceholder: 'Search projects by name or key…',
  recordPath: '/projects',
  href: projectHref,
  columns: (context) => ({
    name: {
      cell: (project) => (
        <RecordName
          name={project.name}
          href={projectHref(project)}
          mark={<Mark project={project} />}
          detail={project.key}
        />
      ),
    },
    health: {
      cell: ({ health }) => (
        <HealthCell
          health={health}
          label={formatProjectHealth(health)}
          tone={projectHealthTone(health)}
        />
      ),
    },
    status: {
      cell: ({ status }) => (
        <StatusCell
          label={formatProjectStatus(status)}
          tone={projectStatusTone(status)}
        />
      ),
    },
    lead: {
      cell: (project) => <PersonCell id={leadOf(project)} {...context} />,
    },
    teams: {
      cell: ({ teams }) =>
        teams.length ? teams.map(({ name }) => name).join(', ') : NONE,
    },
    progress: {
      cell: ({ progress }) => <WorkProgressCell progress={progress.work} />,
    },
    targetDate: {
      cell: ({ targetDate }) => <DateCell value={targetDate} />,
      cellClassName: 'tabular-nums',
    },
    activity: { cell: (project) => <ActivityCell project={project} /> },
    verification: {
      cell: ({ progress: { verification } }) =>
        checks(
          [verification.failed, 'failed'],
          [verification.pending, 'pending'],
          [verification.verified, 'verified']
        ),
    },
    docs: {
      cell: ({ progress: { documentation } }) =>
        checks(
          [documentation.pending, 'pending'],
          [documentation.current, 'current']
        ),
    },
    lastUpdate: {
      cell: ({ lastUpdateAt }) => <DateCell value={lastUpdateAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: ({ people }) => ({
    label: ({ name }) => `Open ${name}`,
    leading: (project) => <Mark project={project} />,
    primary: ({ name }) => name,
    secondary: (project) => [
      project.status === 'active' ? null : formatProjectStatus(project.status),
      project.health === 'at-risk' || project.health === 'off-track'
        ? formatProjectHealth(project.health)
        : null,
      workLabel(project.progress.work),
      leadOf(project) ? personLabel(people, leadOf(project), '') : null,
    ],
    meta: ({ targetDate }) =>
      targetDate === null ? null : formatDate(targetDate),
  }),
  groupValue: (project, field) => {
    if (field === 'status') return project.status
    if (field === 'health') return project.health
    return field === 'lead' ? leadOf(project) : null
  },
  groupLabel: (project, field, { people }) =>
    field === 'lead'
      ? personLabel(people, leadOf(project), 'No lead')
      : undefined,
  layouts: { gallery: ProjectCards, timeline: ProjectsTimeline },
}

/** Projects as cards, under their group when the view has one. */
function ProjectCards({
  rows,
  ...context
}: { rows: ProjectListRow[] } & ListRowContext) {
  const { activeGroupBy: field, resource } = useResourceViewContext()
  const groups = new Map<string, ProjectListRow[]>()
  for (const project of rows) {
    const value = field ? definition.groupValue!(project, field) : null
    const label = field
      ? (definition.groupLabel!(project, field, context) ??
        resource.fieldsById[field]?.options?.find(
          (option) => option.value === value
        )?.label ??
        'None')
      : ''
    groups.set(label, [...(groups.get(label) ?? []), project])
  }
  return [...groups].map(([label, projects]) => (
    <section key={label} aria-label={label || 'Projects'}>
      {label ? (
        <h2 className="text-fg text-small mb-2 font-medium">
          {label}{' '}
          <span className="text-fg-muted font-normal">{projects.length}</span>
        </h2>
      ) : null}
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {projects.map((project) => (
          <li
            key={project.id}
            className="bg-card border-line flex min-w-0 flex-col gap-3 rounded-xl border p-4"
          >
            <span className="flex items-start justify-between gap-2">
              <RecordName
                name={project.name}
                href={projectHref(project)}
                mark={<Mark project={project} />}
                detail={project.key}
              />
              <CardBadge project={project} />
            </span>
            <WorkProgressCell progress={project.progress.work} />
            <span className="text-caption text-fg-muted flex flex-wrap justify-between gap-2">
              <PersonCell id={leadOf(project)} empty="No lead" {...context} />
              <span className="tabular-nums">
                {project.targetDate === null
                  ? 'No target date'
                  : formatDate(project.targetDate)}
              </span>
            </span>
            {activityOf(project).length ? (
              <span className="text-caption">
                <ActivityCell project={project} />
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  ))
}

/** One badge a card: what is wrong first, then a status that is not Active. */
function CardBadge({
  project: { health, status },
}: {
  project: ProjectListRow
}) {
  if (health === 'at-risk' || health === 'off-track')
    return (
      <Badge tone={projectHealthTone(health)}>
        {formatProjectHealth(health)}
      </Badge>
    )
  if (status === 'active') return null
  return (
    <Badge tone={projectStatusTone(status)}>
      {formatProjectStatus(status)}
    </Badge>
  )
}

export function ProjectsList({
  served,
  actions,
  newHref,
}: {
  served: ServedRows<ListPage<ProjectListRow>>
  actions: PageAction[]
  newHref?: string
}) {
  return (
    <ListSection
      definition={definition}
      served={served}
      actions={actions}
      emptyAction={
        newHref ? { label: 'New project', href: newHref } : undefined
      }
    />
  )
}

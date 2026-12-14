'use client'

import { personLabel } from '@/lib/people/display'
import Link from 'next/link'
import { ProjectMark } from './project-mark.js'
import type { ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import type { Project } from '@876/projects/contracts'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/components/empty'
import { buttonVariants } from '@/components/ui/components/button'
import { Folder, Plus } from '@/components/ui/icons'
import {
  ListPane,
  ListPaneBody,
  ListPaneEmpty,
  ListPaneHeader,
  ListPaneItem,
} from '@/components/ui/components/list-pane'
import { useDetailSegments } from '@/components/ui/components/list-detail-shell'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/components/table'

import {
  avatarTone,
  MobileList,
  MobileListCell,
  MobileListEmpty,
} from './mobile-list.js'
import { formatDate } from './format-date.js'
import { isProjectStatus } from './status-options.js'
import {
  formatProjectHealth,
  formatProjectStatus,
  ProjectHealthBadge,
  ProjectStatusBadge,
} from './status-badges.js'

export type ProjectsTableProps = {
  projects: readonly Project[]
  projectsHref: string
  newProjectHref?: string | null
  emptyState?: ReactNode
  userLabels?: Readonly<Record<string, string>>
}

export type ProjectsListProps = {
  projects: readonly Project[]
  projectsHref: string
  newProjectHref?: string | null
  emptyState?: ReactNode
  userLabels?: Readonly<Record<string, string>>
}

function ProjectCell({
  project,
  projectsHref,
}: {
  project: Project
  projectsHref: string
}) {
  return (
    <MobileListCell
      href={`${projectsHref}/${project.id}`}
      label={`View project ${project.name}`}
      avatar={<ProjectMark name={project.name} identity={project.identity} />}
      avatarClassName={avatarTone(project.key)}
      title={project.name}
      subtitle={
        project.description ??
        `${project.key} · ${formatProjectStatus(project.status)}`
      }
      meta={project.targetDate ? formatDate(project.targetDate) : undefined}
    />
  )
}

function RowLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="focus-visible:ring-ring absolute inset-0 z-10 rounded-sm focus-visible:ring-2 focus-visible:outline-none"
    />
  )
}

export function ProjectTableRow({
  project,
  projectsHref,
  showStatus = true,
  showHealth = true,
  userLabels = {},
}: {
  project: Project
  projectsHref: string
  showStatus?: boolean
  showHealth?: boolean
  userLabels?: Readonly<Record<string, string>>
}) {
  return (
    <TableRow className="transition-colors">
      <TableCell className="relative">
        <RowLink
          href={`${projectsHref}/${project.id}`}
          label={`View project ${project.name}`}
        />
        <div className="min-w-0">
          <span className="text-fg text-body font-medium hover:underline">
            {project.name}
          </span>
          {project.description ? (
            <p className="text-fg-muted text-caption max-w-md truncate">
              {project.description}
            </p>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="text-fg-muted font-mono text-xs">
        {project.key}
      </TableCell>
      <TableCell className="text-fg-muted text-small">
        {project.leadUserId ? (
          <span>{personLabel(userLabels, project.leadUserId, 'No lead')}</span>
        ) : (
          <span className="text-fg-muted">—</span>
        )}
      </TableCell>
      {showStatus ? (
        <TableCell>
          {project.status === 'active' ? (
            <span className="text-fg-muted text-small">
              {formatProjectStatus(project.status)}
            </span>
          ) : (
            <ProjectStatusBadge status={project.status} />
          )}
        </TableCell>
      ) : null}
      {showHealth ? (
        <TableCell>
          {project.health === 'on-track' || project.health === 'no-signal' ? (
            <span className="text-fg-muted text-small">
              {formatProjectHealth(project.health)}
            </span>
          ) : (
            <ProjectHealthBadge
              health={project.health}
              variant={project.status === 'active' ? 'pill' : 'dot'}
            />
          )}
        </TableCell>
      ) : null}
      <TableCell className="text-fg-muted text-caption whitespace-nowrap tabular-nums">
        {formatDate(project.targetDate)}
      </TableCell>
    </TableRow>
  )
}

export function ProjectsTable({
  projects,
  projectsHref,
  newProjectHref,
  emptyState,
  userLabels,
}: ProjectsTableProps) {
  const uniqueStatuses = new Set(projects.map((p) => p.status))
  const uniqueHealths = new Set(projects.map((p) => p.health))
  const foldStatus = projects.length >= 2 && uniqueStatuses.size === 1
  const foldHealth = projects.length >= 2 && uniqueHealths.size === 1
  const colSpan = 4 + (foldStatus ? 0 : 1) + (foldHealth ? 0 : 1)
  const foldedNotes = [
    foldStatus
      ? `All ${formatProjectStatus(projects[0]!.status).toLowerCase()}`
      : null,
    foldHealth
      ? `All ${formatProjectHealth(projects[0]!.health).toLowerCase()}`
      : null,
  ].filter(Boolean)

  return (
    <>
      <MobileList>
        {projects.length === 0 ? (
          <MobileListEmpty>No projects yet</MobileListEmpty>
        ) : (
          projects.map((project) => (
            <ProjectCell
              key={project.id}
              project={project}
              projectsHref={projectsHref}
            />
          ))
        )}
      </MobileList>
      <div className="ds-card hidden w-full overflow-hidden sm:block">
        {foldedNotes.length > 0 ? (
          <p className="text-fg-muted text-caption border-divider border-b px-4 py-2">
            {foldedNotes.join(' · ')}
          </p>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Project</TableHead>
              <TableHead>Key</TableHead>
              <TableHead>Lead</TableHead>
              {!foldStatus ? <TableHead>Status</TableHead> : null}
              {!foldHealth ? <TableHead>Health</TableHead> : null}
              <TableHead>Target Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projects.length === 0 ? (
              <TableRow>
                <TableCell colSpan={colSpan} className="p-0">
                  {emptyState ?? (
                    <Empty className="py-10">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Folder className="size-6" />
                        </EmptyMedia>
                        <EmptyTitle>No projects yet</EmptyTitle>
                      </EmptyHeader>
                      {newProjectHref ? (
                        <EmptyContent>
                          <Link
                            href={newProjectHref}
                            className={buttonVariants({
                              variant: 'default',
                              size: 'sm',
                            })}
                          >
                            <Plus className="size-4" strokeWidth={2.25} />
                            Add
                          </Link>
                        </EmptyContent>
                      ) : null}
                    </Empty>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              projects.map((project) => (
                <ProjectTableRow
                  key={project.id}
                  project={project}
                  projectsHref={projectsHref}
                  showStatus={!foldStatus}
                  showHealth={!foldHealth}
                  userLabels={userLabels}
                />
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

/**
 * The list column for project routes: the full table on its own, and
 * a condensed pane once a project opens beside it.
 */
export function ProjectsList({
  projects,
  projectsHref,
  newProjectHref,
  emptyState,
  userLabels,
}: ProjectsListProps) {
  const segments = useDetailSegments()
  const searchParams = useSearchParams()
  const query = searchParams.toString()
  const selectedId = segments[0] ?? null

  // The status filter is applied here rather than in the query because a
  // layout receives no `searchParams`, and the list has to live in the layout
  // to survive opening a record. The underlying call already returns the
  // tenant's whole project set, so this narrows what was fetched either way.
  const status = searchParams.get('status') ?? undefined
  const rows = isProjectStatus(status)
    ? projects.filter((row) => row.status === status)
    : projects

  if (!selectedId)
    return (
      <ProjectsTable
        projects={rows}
        projectsHref={projectsHref}
        newProjectHref={newProjectHref}
        emptyState={emptyState}
        userLabels={userLabels}
      />
    )

  return (
    <ListPane>
      <ListPaneHeader>Projects</ListPaneHeader>
      <ListPaneBody>
        {rows.length === 0 ? (
          <ListPaneEmpty>No projects yet</ListPaneEmpty>
        ) : (
          rows.map((project) => (
            <ListPaneItem
              key={project.id}
              href={
                query
                  ? `${projectsHref}/${project.id}?${query}`
                  : `${projectsHref}/${project.id}`
              }
              selected={project.id === selectedId}
              label={`View project ${project.name}`}
              title={project.name}
              subtitle={project.key}
              trailing={<ProjectStatusBadge status={project.status} />}
            />
          ))
        )}
      </ListPaneBody>
    </ListPane>
  )
}

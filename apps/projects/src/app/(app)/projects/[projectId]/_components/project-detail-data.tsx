import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import type { Project } from '@876/projects/contracts'
import { isIssueStarted, isIssueTerminal } from '@876/projects/issue-state'
import { formatDate } from '@876/projects-ui/format-date'
import {
  formatProjectHealth,
  formatProjectStatus,
} from '@876/projects-ui/status-badges'
import { DropdownMenu, DropdownMenuTrigger } from '@876/ui/dropdown-menu'
import { MoreHorizontalIcon } from '@876/ui/icons'

import { FollowData } from '@/features/collaboration/components/follow-data'
import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { ProjectCustomFieldsPanel } from '@/features/projects/components/project-custom-fields-panel'
import { WorkBreakdownData } from '@/features/projects/components/work-breakdown-data'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { getWorkspace } from '@/lib/clients/workspace'
import { ProjectCollaboratorsManager } from '@/features/projects/components/project-collaborators-manager'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { projectsButtonClass } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { FactRail, FactRow } from '@/design-system/layout/detail-fact-rail'
import { IssuesTable } from '@/design-system/data/issues-table'
import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'

import { ProjectTabsData } from './project-tabs'
import { ProjectIdentityControls } from '@/features/projects/components/project-identity-controls'
import { ProjectTeamsManager } from '@/features/projects/components/project-teams-manager'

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

export async function ProjectDetailData({
  orgId,
  userId,
  projectId,
  canEdit,
  roleKeys,
}: {
  orgId: string
  userId: string
  projectId: string
  canEdit: boolean
  roleKeys: readonly string[]
}) {
  const [
    teamActorId,
    projectResult,
    issuesResult,
    membersResult,
    projectFieldsResult,
  ] = await Promise.all([
    resolveTeamActorMembershipId(orgId, userId),
    projects.projects.retrieve(orgId, projectId),
    projects.issues.list(orgId, { project: projectId, limit: 100 }),
    loadMemberLabels(orgId),
    projects.projectCustomFields.list(orgId),
  ])

  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (projectResult.error || !projectResult.data)
    return (
      <ProjectsNotice
        title="The project could not be loaded"
        description={
          projectResult.error?.message ?? 'The project could not be loaded.'
        }
      />
    )

  const enrichmentError = issuesResult.error ?? membersResult.error
  const project = projectResult.data
  const projectTeamsResult = teamActorId
    ? await projects.projectTeams.list(orgId, project.id, {
        actorMembershipId: teamActorId,
      })
    : null
  const projectTeams = projectTeamsResult?.data?.data ?? []
  const [collaboratorsResult, workspaceMembersResult] = teamActorId
    ? await Promise.all([
        projects.projectCollaborators.list(orgId, project.id, {
          actorMembershipId: teamActorId,
        }),
        getWorkspace().then((workspace) => workspace.members.list(orgId)),
      ])
    : [null, null]
  const collaborators = collaboratorsResult?.data?.data ?? []
  const collaboratorMembers =
    workspaceMembersResult?.data?.data
      .filter((member) => member.status === 'active')
      .map((member) => ({
        id: member.id,
        name:
          [member.first_name, member.last_name].filter(Boolean).join(' ') ||
          member.email ||
          member.user_id,
        email: member.email,
      })) ?? []
  const teamsResult = teamActorId
    ? await projects.teams.list(orgId, {}, { actorMembershipId: teamActorId })
    : null
  const issues = issuesResult.data?.data ?? []
  const encodedId = encodeURIComponent(project.id)

  // Server Components evaluate once per request, so capturing request time
  // here is stable; the render-purity rule targets client re-renders.
  // eslint-disable-next-line react-hooks/purity -- request-time capture in Server Component
  const now = Math.floor(Date.now() / 1000)
  const completeSet = !(issuesResult.data?.has_more ?? false)
  const total = issuesResult.data?.total_count ?? issues.length
  const open = issues.filter((issue) => !isIssueTerminal(issue)).length
  const completed = issues.filter((issue) => isIssueTerminal(issue)).length
  const inProgress = issues.filter((issue) => isIssueStarted(issue)).length
  const overdue = issues.filter(
    (issue) =>
      issue.dueDate !== null && issue.dueDate < now && !isIssueTerminal(issue)
  ).length
  const completion =
    total === 0 ? 0 : Math.min(100, Math.round((completed / total) * 100))

  const leadLabel = project.leadMembershipId
    ? (collaboratorMembers.find(
        (member) => member.id === project.leadMembershipId
      )?.name ?? project.leadMembershipId)
    : project.leadUserId
      ? (membersResult.labels[project.leadUserId] ?? null)
      : null

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {canEdit ? <ProjectIdentityControls project={project} /> : null}
      {enrichmentError ? (
        <ProjectsNotice
          title="Some project details could not be loaded"
          description={enrichmentError.message}
        />
      ) : null}

      <ProjectsPageHeader
        eyebrow={
          <>
            <Link href="/projects" className="hover:text-fg hover:underline">
              Projects
            </Link>{' '}
            / {project.key}
          </>
        }
        title={project.name}
        description={
          project.description ?? 'No project description has been added.'
        }
        actions={
          <>
            <FollowData
              orgId={orgId}
              userId={userId}
              subjectType="project"
              subjectId={project.id}
            />
            {canEdit ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="More project actions"
                  className={projectsButtonClass('secondary', 'icon')}
                >
                  <MoreHorizontalIcon aria-hidden="true" />
                </DropdownMenuTrigger>
                <ProjectsMenuContent align="end">
                  <ProjectsMenuItem
                    render={
                      <Link href={`/projects/${encodedId}/save-as-template`} />
                    }
                  >
                    Save as template
                  </ProjectsMenuItem>
                  <ProjectsMenuItem
                    render={<Link href={`/projects/${encodedId}/clone`} />}
                  >
                    Clone
                  </ProjectsMenuItem>
                </ProjectsMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        }
      />

      <ProjectTabsData
        projectId={projectId}
        orgId={orgId}
        roleKeys={roleKeys}
      />

      {collaboratorsResult?.error ? (
        <ProjectsNotice
          title="Project collaborators could not be loaded"
          description={collaboratorsResult.error.message}
        />
      ) : collaboratorsResult?.data ? (
        <ProjectCollaboratorsManager
          projectId={project.id}
          collaborators={collaborators}
          members={collaboratorMembers}
          canEdit={canEdit}
        />
      ) : null}

      {projectTeamsResult?.error ? (
        <ProjectsNotice
          title="Team ownership could not be loaded"
          description={projectTeamsResult.error.message}
        />
      ) : teamActorId && projectTeamsResult?.data ? (
        <ProjectTeamsManager
          projectId={project.id}
          associations={projectTeams.map((association) => ({
            id: association.id,
            teamId: association.teamId,
            role: association.role,
            team: { name: association.team.name, key: association.team.key },
          }))}
          teams={teamsResult?.data?.data ?? []}
          canEdit={canEdit}
        />
      ) : null}

      <div className="flex min-w-0 flex-col gap-6 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <ProjectsSection aria-label="Project health">
            <ProjectsSectionHeader
              title="Project health"
              detail={`${completed} of ${total} complete`}
            />
            <ProjectsCard>
              <div
                className="bg-fg/[0.08] h-1.5 overflow-hidden rounded-full"
                role="progressbar"
                aria-label={`${completed} of ${total} work items complete`}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={completed}
              >
                <div
                  className="bg-good h-full rounded-full"
                  style={{ width: `${completion}%` }}
                />
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  ['Open', completeSet ? open : null],
                  ['In progress', completeSet ? inProgress : null],
                  ['Overdue', completeSet ? overdue : null],
                  ['Completed', completeSet ? completed : null],
                  ['Work items', total],
                ].map(([label, value]) => (
                  <div key={label as string} className="flex min-w-0 flex-col">
                    <dt className="text-fg-muted order-2 text-[11px]">
                      {label as string}
                    </dt>
                    <dd className="text-fg order-1 text-[18px] leading-6 font-medium tabular-nums">
                      {value === null ? '—' : value}
                    </dd>
                  </div>
                ))}
              </dl>
              {issuesResult.data?.has_more ? (
                <p className="text-fg-muted mt-3 text-[11px]">
                  Detailed work counts are hidden because this project has more
                  work items than the current workspace page loaded.
                </p>
              ) : null}
            </ProjectsCard>
          </ProjectsSection>

          <ProjectsSection aria-label="Work" className="min-w-0">
            <ProjectsSectionHeader
              title="Work"
              href={`/issues?project=${encodedId}`}
            />
            <ProjectsCard>
              <div className="min-w-0 overflow-x-auto">
                <IssuesTable issues={issues} issuesHref="/issues" />
              </div>
            </ProjectsCard>
          </ProjectsSection>
        </div>

        <FactRail>
          <dl>
            <FactRow label="Status">
              <StatusDot tone={statusTone(project.status)}>
                {formatProjectStatus(project.status)}
              </StatusDot>
            </FactRow>
            <FactRow label="Health">
              <StatusDot tone={healthTone(project.health)}>
                {formatProjectHealth(project.health)}
              </StatusDot>
            </FactRow>
            <FactRow label="Lead">
              {leadLabel ?? project.leadUserId ?? 'No lead assigned'}
            </FactRow>
            <FactRow label="Members">
              {project.memberCount}{' '}
              {project.memberCount === 1 ? 'member' : 'members'}
            </FactRow>
            <FactRow label="Customer">
              {project.customerId ?? 'No customer linked'}
            </FactRow>
            <FactRow label="Start">
              {project.startDate ? formatDate(project.startDate) : '—'}
            </FactRow>
            <FactRow label="Target">
              {project.targetDate ? formatDate(project.targetDate) : '—'}
            </FactRow>
            <FactRow label="Updated">{formatDate(project.updatedAt)}</FactRow>
          </dl>
        </FactRail>
      </div>

      <ProjectCustomFieldsPanel
        fields={projectFieldsResult.data?.data ?? []}
        values={projectResult.data?.customFields ?? []}
      />
      <Suspense
        fallback={
          <ProjectsCard>
            <div
              aria-hidden="true"
              className="bg-fg/[0.06] h-48 animate-pulse rounded-lg"
            />
          </ProjectsCard>
        }
      >
        <WorkBreakdownData orgId={orgId} projectId={projectId} />
      </Suspense>
      <Suspense
        fallback={
          <ProjectsCard>
            <div
              aria-hidden="true"
              className="bg-fg/[0.06] h-48 animate-pulse rounded-lg"
            />
          </ProjectsCard>
        }
      >
        <AttachmentsData
          orgId={orgId}
          userId={userId}
          projectId={projectResult.data.id}
          resourceType="project"
          resourceId={projectResult.data.id}
          canEdit={canEdit}
        />
      </Suspense>
    </div>
  )
}

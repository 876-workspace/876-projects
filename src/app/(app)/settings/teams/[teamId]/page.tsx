import { memberDisplayName, UNKNOWN_PERSON } from '@/lib/people/display'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Users } from '@/components/ui/icons'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { getWorkspace } from '@/lib/clients/workspace'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { TeamSettingsManager } from '../_components/team-settings-manager.js'
import { TeamMembersManager } from '../_components/team-members-manager.js'
import { TeamGroupBindingsManager } from '../_components/team-group-bindings-manager.js'
import { TeamTriageSettings } from '../_components/team-triage-settings.js'
import { TeamIssueRetention } from '../_components/team-issue-retention.js'
import { TeamIssueAutoClose } from '../_components/team-issue-auto-close.js'
import { TeamCycleSettings } from '../_components/team-cycle-settings.js'
import { TeamWorkflowManager } from '../_components/team-workflow-manager.js'
import { TeamIssueTemplatesManager } from '../_components/team-issue-templates-manager.js'
import { TeamHierarchyManager } from '../_components/team-hierarchy-manager.js'
import { ProjectsTemplateList } from '@/features/templates/components/template-list'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Team members' }

export default async function TeamMembersPage({
  params,
}: {
  params: Promise<{ teamId: string }>
}) {
  const appAccess = await requireAppPermission('projects.view')
  const { teamId } = await params
  const { orgId, userId } = await requireProjectsContext()
  const workspace = await getWorkspace()
  const [actorId, teamResult, membersResult] = await Promise.all([
    resolveTeamActorMembershipId(orgId, userId),
    projects.teams.retrieve(orgId, teamId),
    workspace.members.list(orgId),
  ])
  if (teamResult.error || !teamResult.data) notFound()
  const team = teamResult.data
  const members = membersResult.data?.data ?? []
  const membersById = new Map(members.map((member) => [member.id, member]))
  const activeMembers = members.filter((member) => member.status === 'active')
  const teamMembersResult = actorId
    ? await projects.teams.members.list(orgId, teamId, {
        actorMembershipId: actorId,
      })
    : null
  const teamMembers = teamMembersResult?.data?.data ?? []
  const ownMembership = teamMembers.find(
    (member) => member.membershipId === actorId
  )
  const canManage = ownMembership?.effectiveRole === 'owner'
  const canEditSettings =
    canManage &&
    ownMembership?.status === 'active' &&
    canAccess(appAccess, 'projects.edit')
  const teamsResult = actorId
    ? await projects.teams.list(orgId, {}, { actorMembershipId: actorId })
    : null
  const visibleTeams = teamsResult?.data?.data ?? []
  const [groupList, groupBindingList] = canManage
    ? await Promise.all([
        workspace.groups.list(orgId, { status: 'active' }),
        projects.teams.groupBindings.list(orgId, teamId, {
          actorMembershipId: actorId ?? '',
        }),
      ])
    : [null, null]

  const cycleSettingsResult = actorId
    ? await projects.teamCycles.getSettings(orgId, teamId, {
        actorMembershipId: actorId,
      })
    : null
  const workflowResult = await projects.workflowStates.listTeamStates(
    orgId,
    teamId
  )
  const templateOptions = actorId ? { actorMembershipId: actorId } : {}
  const [
    templatesResult,
    templateDefaultsResult,
    workspaceStates,
    templateTypes,
    templateLabels,
    projectTemplates,
  ] = await Promise.all([
    projects.issueTemplates.list(orgId, { teamId }, templateOptions),
    projects.issueTemplates.getTeamDefaults(orgId, teamId, templateOptions),
    workflowResult.data?.data.length
      ? Promise.resolve(null)
      : projects.workflowStates.list(orgId),
    canManage ? projects.workItemTypes.list(orgId) : null,
    canManage ? projects.labels.list(orgId) : null,
    ownMembership ? projects.projectTemplates.list(orgId, { teamId }) : null,
  ])

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <>
        <RecordDetail.Header
          media={
            <IconTile tone="blue" variant="solid" size="xl">
              <Users aria-hidden="true" />
            </IconTile>
          }
          title={team.name}
          meta={[
            <Link key="parent" href="/settings/teams" className="hover:text-fg">
              Teams
            </Link>,
          ]}
        />
        <div className="text-body text-fg-body">{`Manage settings, membership and ownership for ${team.name}.`}</div>
      </>
      {membersResult.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="People could not be loaded"
        >
          {membersResult.error.message}
        </Callout>
      ) : null}
      {teamMembersResult?.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Team membership could not be loaded"
        >
          {teamMembersResult.error.message}
        </Callout>
      ) : null}
      {canEditSettings ? (
        <TeamSettingsManager key={team.id} team={team} />
      ) : null}
      <TeamMembersManager
        teamId={teamId}
        members={teamMembers.map((member) => {
          const directoryMember = membersById.get(member.membershipId)
          return {
            membershipId: member.membershipId,
            role: member.effectiveRole,
            status: member.status,
            sourceTypes: [
              ...new Set(member.sources.map((source) => source.sourceType)),
            ],
            label: directoryMember
              ? memberDisplayName(directoryMember)
              : UNKNOWN_PERSON,
          }
        })}
        candidates={activeMembers
          .map((member) => ({
            id: member.id,
            label: memberDisplayName(member),
          }))
          .filter(
            (candidate) =>
              !teamMembers.some(
                (member) => member.membershipId === candidate.id
              )
          )}
        canManage={canManage}
        actorMembershipId={actorId ?? ''}
      />
      {teamsResult?.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Team hierarchy could not be loaded"
        >
          {teamsResult.error.message}
        </Callout>
      ) : null}
      <TeamHierarchyManager
        teamId={teamId}
        parentTeamId={team.parentTeamId ?? null}
        teams={visibleTeams
          .filter((item) => item.status === 'active')
          .map(({ id, name, key }) => ({ id, name, key }))}
        canManage={canAccess(appAccess, 'teams.manage-hierarchy')}
      />
      <TeamTriageSettings
        teamId={teamId}
        initial={{
          triageEnabled: team.triageEnabled,
          triageApiEnabled: team.triageApiEnabled,
          triageOwnerUserId: team.triageOwnerUserId,
          triageRotationUserIds: team.triageRotationUserIds,
        }}
        people={activeMembers.map((member) => ({
          userId: member.user_id,
          label: memberDisplayName(member),
        }))}
        canManage={canManage}
      />
      {canManage && canAccess(appAccess, 'projects.edit') ? (
        <TeamIssueRetention key={teamId} teamId={teamId} />
      ) : null}
      {canManage && canAccess(appAccess, 'projects.edit') ? (
        <TeamIssueAutoClose key={teamId} teamId={teamId} />
      ) : null}
      <TeamCycleSettings
        teamId={teamId}
        initial={cycleSettingsResult?.data ?? null}
        canManage={canManage}
        loadError={cycleSettingsResult?.error?.message ?? null}
      />
      <TeamWorkflowManager
        teamId={teamId}
        initialStates={workflowResult.data?.data ?? []}
        canManage={canManage}
        loadError={workflowResult.error?.message ?? null}
      />
      {projectTemplates ? (
        <section aria-label="Project templates" className="flex flex-col gap-2">
          <h2 className="text-heading font-semibold">Team project templates</h2>
          {projectTemplates.error ? (
            <Callout
              tone="negative"
              label="Project templates could not be loaded"
            >
              {projectTemplates.error.message}
            </Callout>
          ) : (
            <ProjectsTemplateList
              templates={projectTemplates.data?.data ?? []}
              hrefBase="/settings/templates"
            />
          )}
        </section>
      ) : null}
      <TeamIssueTemplatesManager
        teamId={teamId}
        initialTemplates={templatesResult.data?.data ?? []}
        initialDefaults={templateDefaultsResult.data ?? null}
        states={(workflowResult.data?.data.length
          ? workflowResult.data.data
          : (workspaceStates?.data?.data ?? [])
        )
          .filter((state) => !state.archivedAt)
          .map(({ key, name }) => ({ key, name }))}
        types={templateTypes?.data?.data ?? []}
        labels={templateLabels?.data?.data ?? []}
        people={activeMembers.map((member) => ({
          userId: member.user_id,
          label: member.email ?? member.user_id,
        }))}
        canManage={canManage}
        loadError={
          templatesResult.error?.message ??
          templateDefaultsResult.error?.message ??
          null
        }
      />
      {canManage && groupList?.data && groupBindingList?.data ? (
        <TeamGroupBindingsManager
          teamId={teamId}
          groups={groupList.data.data.map((group) => ({
            id: group.id,
            name: group.name,
          }))}
          bindings={groupBindingList.data.data.map((binding) => ({
            id: binding.id,
            groupId: binding.orgGroupId,
            onUnbind: binding.onUnbind,
          }))}
        />
      ) : null}
    </div>
  )
}

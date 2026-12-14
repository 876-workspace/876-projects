import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { IssueCoreForm } from './issue-core-form.js'
import type { IssueCreationDefaults } from './issue-creation-link.js'
import { Callout } from '@/design-system/data/callout'

export async function NewIssueData({
  projectId,
  parentRef,
  creation,
}: {
  projectId?: string
  parentRef?: string
  creation?: IssueCreationDefaults | null
}) {
  if (parentRef) {
    const { NewIssueData: LegacyNewIssueData } =
      await import('./new-issue-advanced-data.js')
    return <LegacyNewIssueData parentRef={parentRef} />
  }
  const { orgId, userId } = await requireProjectsContext()
  const actorMembershipId = userId
    ? await resolveTeamActorMembershipId(orgId, userId)
    : null

  const shared = creation?.workspace === orgId ? creation : null
  const templateResult =
    shared?.template && actorMembershipId
      ? await projects.issueTemplates.retrieve(orgId, shared.template, {
          actorMembershipId,
        })
      : null
  const template = templateResult?.data ?? null
  const requestedProject =
    shared?.project ?? template?.definition.defaults.projectId ?? projectId
  const [projectList, members, selectedProject] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
    requestedProject
      ? projects.projects.retrieve(orgId, requestedProject)
      : Promise.resolve({ data: null, error: null }),
  ])
  const effectiveProjectId = selectedProject.data?.id
  const projectTeams =
    effectiveProjectId && projects.projectTeams?.list
      ? await projects.projectTeams.list(
          orgId,
          effectiveProjectId,
          actorMembershipId ? { actorMembershipId } : undefined
        )
      : { data: null, error: null }
  const fallback = Boolean(
    creation &&
    (creation.invalid ||
      !shared ||
      (shared.template && !template) ||
      (requestedProject && (!effectiveProjectId || projectTeams.error)))
  )
  const initialError =
    projectList.error ??
    members.error ??
    (creation ? null : (selectedProject.error ?? projectTeams.error))
  if (initialError)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Issue options could not be loaded"
      >
        {initialError.message}
      </Callout>
    )

  const leadTeamId = (projectTeams.data?.data ?? []).find(
    (pt) => pt.role === 'lead'
  )?.teamId

  const teamId = template?.teamId ?? leadTeamId
  const states = await projects.workflowStates.list(
    orgId,
    teamId ? { teamId } : {}
  )
  if (states.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Issue options could not be loaded"
      >
        {states.error.message}
      </Callout>
    )

  const items = [
    ...(projectList.data?.data ?? []).filter(
      (p) => p.id !== selectedProject.data?.id
    ),
    ...(selectedProject.data ? [selectedProject.data] : []),
  ]
  return (
    <div className="space-y-4">
      {fallback ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some creation link defaults are unavailable"
        >
          Review the fields below. Defaults that could not be verified were
          omitted.
        </Callout>
      ) : null}
      <IssueCoreForm
        workflowStates={states.data?.data ?? []}
        projects={items}
        initialProjectId={projectTeams.error ? undefined : effectiveProjectId}
        initialTitle={shared?.title}
        initialTemplate={template}
        workspaceId={orgId}
        members={Object.entries(members.labels).map(([userId, label]) => ({
          userId,
          label,
        }))}
      />
    </div>
  )
}

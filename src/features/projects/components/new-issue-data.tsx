import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { SelectionIssueComposer } from './selection-issue-composer.js'
import { IssueCoreForm } from './issue-core-form.js'
import { Callout } from '@/design-system/data/callout'

export async function NewIssueData({
  projectId,
  parentRef,
  selection,
  draftId,
}: {
  projectId?: string
  parentRef?: string
  selection?: { id: string; source: string }
  draftId?: string
}) {
  if (parentRef) {
    const { NewIssueData: LegacyNewIssueData } =
      await import('./new-issue-advanced-data.js')
    return <LegacyNewIssueData parentRef={parentRef} />
  }
  const { orgId, userId } = await requireProjectsContext()
  const source = selection
    ? await projects.issues.retrieve(orgId, selection.source)
    : null
  if (selection && (!source?.data || source.data.archivedAt != null))
    return (
      <Callout tone="negative" role="alert" label="Source issue unavailable">
        The source issue cannot be used to create linked work.
      </Callout>
    )
  if (source?.data) projectId = source.data.projectId ?? undefined
  const actorMembershipId = userId
    ? await resolveTeamActorMembershipId(orgId, userId)
    : null
  const draftResult = draftId
    ? await projects.issues.retrieveDraft(orgId, draftId)
    : null
  if (draftId && !draftResult?.data)
    return (
      <Callout tone="negative" role="alert" label="Draft unavailable">
        {draftResult?.error?.message ?? 'The draft could not be loaded.'}
      </Callout>
    )
  const draft = draftResult?.data ?? undefined
  if (draft) projectId = undefined
  const initialTemplate = draft?.fields.templateId
    ? (
        await projects.issueTemplates.retrieve(
          orgId,
          draft.fields.templateId,
          actorMembershipId ? { actorMembershipId } : undefined
        )
      ).data
    : null

  const [projectTeams, projectList, members, selectedProject, types, labels] =
    await Promise.all([
      projectId && projects.projectTeams?.list
        ? projects.projectTeams.list(
            orgId,
            projectId,
            actorMembershipId ? { actorMembershipId } : undefined
          )
        : Promise.resolve({ data: null, error: null }),
      projects.projects.list(orgId, { limit: 100 }),
      loadMemberLabels(orgId),
      projectId
        ? projects.projects.retrieve(orgId, projectId)
        : Promise.resolve({ data: null, error: null }),
      projects.workItemTypes.list(orgId),
      projects.labels.list(orgId),
    ])

  const initialError =
    selectedProject.error ??
    projectList.error ??
    members.error ??
    (projectId ? projectTeams.error : null)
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

  const states = await projects.workflowStates.list(
    orgId,
    source?.data?.teamId
      ? { teamId: source.data.teamId }
      : draft?.fields.teamId
        ? { teamId: draft.fields.teamId }
        : leadTeamId
        ? { teamId: leadTeamId }
        : {}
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
  if (selection && source?.data)
    return (
      <SelectionIssueComposer
        draftId={selection.id}
        source={{
          identifier: source.data.identifier,
          projectId: source.data.projectId,
          teamId: source.data.teamId ?? null,
        }}
        organizationId={orgId}
        viewerId={userId}
        projects={items.filter((p) => p.id === source.data?.projectId)}
        workflowStates={states.data?.data ?? []}
        members={Object.entries(members.labels).map(([userId, label]) => ({
          userId,
          label,
        }))}
      />
    )
  return (
    <IssueCoreForm
      workflowStates={states.data?.data ?? []}
      workItemTypes={types.data?.data ?? []}
      labels={labels.data?.data ?? []}
      initialDraft={draft}
      initialTemplate={initialTemplate ?? null}
      projects={items}
      initialProjectId={
        items.some((p) => p.id === projectId) ? projectId : undefined
      }
      members={Object.entries(members.labels).map(([userId, label]) => ({
        userId,
        label,
      }))}
    />
  )
}

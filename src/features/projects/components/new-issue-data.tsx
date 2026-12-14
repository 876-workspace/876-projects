import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { IssueCoreForm } from './issue-core-form.js'
import { Callout } from '@/design-system/data/callout'

export async function NewIssueData({
  projectId,
  parentRef,
  draftId,
}: {
  projectId?: string
  parentRef?: string
  draftId?: string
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

  const [projectTeams, projectList, members, selectedProject] =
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
    draft?.fields.teamId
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
  return (
    <IssueCoreForm
      workflowStates={states.data?.data ?? []}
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

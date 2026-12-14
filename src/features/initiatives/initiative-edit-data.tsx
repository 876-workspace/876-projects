import 'server-only'

import { notFound } from 'next/navigation'

import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { InitiativeHeader } from './initiative-header'
import { InitiativeProjects } from './initiative-projects'

export async function InitiativeEditData({
  orgId,
  userId,
  initiativeId,
  projectQuery,
}: {
  orgId: string
  userId: string
  initiativeId: string
  projectQuery: string
}) {
  const result = await projects.initiatives.retrieve(orgId, initiativeId)
  if (result.error?.code === 'projects/initiative-not-found') notFound()
  if (result.error || !result.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Initiative could not be loaded"
      >
        {result.error?.message ?? 'Try opening the Initiative again.'}
      </Callout>
    )

  const initiative = result.data
  const teamsPromise = resolveTeamActorMembershipId(orgId, userId).then(
    (membershipId) =>
      membershipId
        ? projects.teams.list(orgId, {}, { actorMembershipId: membershipId })
        : null
  )
  const [members, teams, labels, selected, linked, projectOptions] =
    await Promise.all([
      loadMemberLabels(orgId),
      teamsPromise,
      projects.labels.list(orgId),
      projects.initiatives.labels.list(orgId, initiative.id),
      projects.initiatives.projects.list(orgId, initiative.id),
      projects.projects.list(orgId, {
        limit: 100,
        ...(projectQuery ? { q: projectQuery } : {}),
      }),
    ])
  const links = linked.data?.data ?? []
  const linkedIds = new Set(links.map((link) => link.projectId))
  const labelOptionsAvailable = Boolean(labels.data && selected.data)
  const href = `/initiatives/${encodeURIComponent(initiative.id)}/edit`

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      {members.error || teams?.error ? (
        <Callout
          tone="warning"
          label="Some owner or team options could not be loaded"
        >
          Existing selections will not change unless you edit them.
        </Callout>
      ) : null}
      <InitiativeHeader
        initiative={initiative}
        owners={(members.memberOptions ?? []).map((member) => ({
          value: member.userId,
          label: member.label,
        }))}
        teams={(teams?.data?.data ?? [])
          .filter((team) => team.status === 'active')
          .map((team) => ({ value: team.id, label: team.name }))}
        labels={labels.data?.data ?? []}
        selectedLabelIds={(selected.data?.data ?? []).map((label) => label.id)}
        labelsLoaded={labelOptionsAvailable}
        canEdit
      />
      <p className="text-fg-muted text-small">
        Save any text changes above before searching for a Project.
      </p>
      <form action={href} className="flex flex-wrap items-end gap-2">
        <FormRow
          htmlFor="initiative-project-search"
          label="Find a Project to attach"
        >
          <Input
            id="initiative-project-search"
            name="project"
            type="search"
            defaultValue={projectQuery}
            maxLength={100}
          />
        </FormRow>
        <Button type="submit" variant="secondary">
          Search Projects
        </Button>
      </form>
      {projectOptions.data?.has_more ? (
        <p className="text-fg-muted text-small">
          More Projects match. Refine the search to find the one you want.
        </p>
      ) : null}
      {linked.error || projectOptions.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Project linking could not be loaded"
        >
          {linked.error?.message ?? projectOptions.error?.message}
        </Callout>
      ) : (
        <InitiativeProjects
          initiativeId={initiative.id}
          links={links}
          attachable={(projectOptions.data?.data ?? [])
            .filter((project) => !linkedIds.has(project.id))
            .map((project) => ({
              value: project.id,
              label: `${project.name} (${project.key})`,
            }))}
          canEdit
        />
      )}
    </div>
  )
}

import Link from 'next/link'
import { notFound } from 'next/navigation'

import {
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

import { InitiativeActivity, InitiativeResources } from './initiative-activity'
import { InitiativeHeader } from './initiative-header'
import { InitiativeProgress } from './initiative-progress'
import { InitiativeLifecycleActions } from './initiative-lifecycle-actions'
import { InitiativeProjects } from './initiative-projects'
import { InitiativeTree, type TreeNode } from './initiative-tree'
import { InitiativeUpdates } from './initiative-updates'
import { Callout } from '@/design-system/data/callout'
import { buttonVariants } from '@/design-system/primitives/button'

const MAX_TREE_NODES = 40

export async function InitiativeDetailData({
  initiativeId,
  canEdit,
}: {
  initiativeId: string
  canEdit: boolean
}) {
  const { orgId, userId } = await requireProjectsContext()
  const initiativeResult = await projects.initiatives.retrieve(
    orgId,
    initiativeId
  )
  if (initiativeResult.error?.code === 'projects/initiative-not-found')
    notFound()
  if (initiativeResult.error || !initiativeResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The Initiative could not be loaded"
      >
        {initiativeResult.error?.message ??
          'The Initiative could not be loaded.'}
      </Callout>
    )
  const initiative = initiativeResult.data
  const membershipId = await resolveTeamActorMembershipId(orgId, userId)

  const [
    members,
    teamResult,
    rollupResult,
    linksResult,
    labelsResult,
    selectedLabels,
    publishedResult,
    draftsResult,
    resourcesResult,
    activityResult,
    projectOptions,
    initiativeOptions,
    childrenResult,
  ] = await Promise.all([
    loadMemberLabels(orgId),
    membershipId
      ? projects.teams.list(orgId, {}, { actorMembershipId: membershipId })
      : Promise.resolve(null),
    projects.initiatives.rollup(orgId, initiative.id),
    projects.initiatives.projects.list(orgId, initiative.id),
    projects.labels.list(orgId),
    projects.initiatives.labels.list(orgId, initiative.id),
    projects.initiatives.updates.list(orgId, initiative.id, { limit: 20 }),
    canEdit
      ? projects.initiatives.updates.list(orgId, initiative.id, {
          drafts: true,
          limit: 20,
        })
      : Promise.resolve(null),
    projects.initiatives.resources.list(orgId, initiative.id),
    projects.initiatives.activity(orgId, initiative.id, { limit: 25 }),
    projects.projects.list(orgId, { limit: 100 }),
    projects.initiatives.list(orgId, { limit: 100 }),
    projects.initiatives.children(orgId, initiative.id),
  ])

  // Ancestors for the breadcrumb: walk up, bounded by the maximum tree depth.
  const ancestors: { id: string; name: string }[] = []
  let parentId = initiative.parentInitiativeId
  while (parentId && ancestors.length < 5) {
    const parent = await projects.initiatives.retrieve(orgId, parentId)
    if (!parent.data) break
    ancestors.unshift({ id: parent.data.id, name: parent.data.name })
    parentId = parent.data.parentInitiativeId
  }

  // Descendants breadth-first, capped so a wide tree cannot stall the page.
  const nodes: TreeNode[] = []
  let frontier = (childrenResult.data?.data ?? []).map((child) => ({
    child,
    depth: 1,
  }))
  while (frontier.length > 0 && nodes.length < MAX_TREE_NODES) {
    const next: typeof frontier = []
    for (const { child, depth } of frontier) {
      if (nodes.length >= MAX_TREE_NODES) break
      nodes.push({
        id: child.id,
        name: child.name,
        status: child.status,
        health: child.health,
        parentInitiativeId: child.parentInitiativeId,
        depth,
      })
      const grand = await projects.initiatives.children(orgId, child.id)
      for (const item of grand.data?.data ?? [])
        next.push({ child: item, depth: depth + 1 })
    }
    frontier = next
  }

  const links = linksResult.data?.data ?? []
  const attachedIds = new Set(links.map((link) => link.projectId))
  const teamRows = (teamResult?.data?.data ?? []).filter(
    (team) => team.status === 'active'
  )
  const loadError =
    rollupResult.error ??
    linksResult.error ??
    publishedResult.error ??
    members.error ??
    null

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageBack href="/initiatives" label="Initiatives" />
      <PageHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PageTitle>{initiative.name}</PageTitle>
          {canEdit ? (
            <Link
              className={buttonVariants({ variant: 'secondary' })}
              href={`/initiatives/${encodeURIComponent(initiative.id)}/edit`}
            >
              Edit Initiative
            </Link>
          ) : null}
        </div>
        {initiative.archivedAt ? (
          <PageDescription>Archived Initiative</PageDescription>
        ) : null}
      </PageHeader>
      {canEdit ? <InitiativeLifecycleActions initiative={initiative} /> : null}
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some Initiative data could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <InitiativeHeader
        initiative={initiative}
        owners={(members.memberOptions ?? []).map((m) => ({
          value: m.userId,
          label: m.label,
        }))}
        teams={teamRows.map((team) => ({ value: team.id, label: team.name }))}
        labels={labelsResult.data?.data ?? []}
        labelsLoaded={Boolean(labelsResult.data && selectedLabels.data)}
        selectedLabelIds={(selectedLabels.data?.data ?? []).map((l) => l.id)}
        canEdit={canEdit}
      />
      <InitiativeProgress rollup={rollupResult.data ?? null} />
      <InitiativeProjects
        initiativeId={initiative.id}
        links={links}
        attachable={(projectOptions.data?.data ?? [])
          .filter((project) => !attachedIds.has(project.id))
          .map((project) => ({
            value: project.id,
            label: `${project.name} (${project.key})`,
          }))}
        canEdit={canEdit}
      />
      <InitiativeTree
        current={initiative}
        ancestors={ancestors}
        descendants={nodes}
        parentOptions={(initiativeOptions.data?.data ?? []).map((i) => ({
          value: i.id,
          label: i.name,
        }))}
        canEdit={canEdit}
      />
      <InitiativeUpdates
        initiativeId={initiative.id}
        published={publishedResult.data?.data ?? []}
        drafts={draftsResult?.data?.data ?? []}
        people={members.labels}
        canEdit={canEdit}
      />
      <InitiativeResources pins={resourcesResult.data?.data ?? []} />
      <div id="activity">
        <InitiativeActivity
          events={activityResult.data?.data ?? []}
          people={members.labels}
        />
      </div>
    </div>
  )
}

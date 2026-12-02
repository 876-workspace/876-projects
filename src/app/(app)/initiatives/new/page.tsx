import type { Metadata } from 'next'
import Link from 'next/link'

import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { InitiativeForm } from '@/features/initiatives/initiative-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { Callout } from '@/design-system/data/callout'

export const metadata: Metadata = { title: 'New Initiative' }

type Props = { searchParams: Promise<{ parent?: string }> }

export default async function NewInitiativePage({ searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()
  const { parent } = await searchParams
  const membershipId = await resolveTeamActorMembershipId(orgId, userId)
  const [members, teamResult, parentResult] = await Promise.all([
    loadMemberLabels(orgId),
    membershipId
      ? projects.teams.list(orgId, {}, { actorMembershipId: membershipId })
      : Promise.resolve(null),
    projects.initiatives.list(orgId, { limit: 100 }),
  ])
  const loadError = members.error ?? parentResult.error

  return (
    <Page>
      <PageBack href="/initiatives" label="Initiatives" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href="/initiatives" className="hover:text-fg">
            Initiatives
          </Link>
        </p>
        <PageTitle>New Initiative</PageTitle>
        <PageDescription>
          Only a name is required. Everything else can be set later.
        </PageDescription>
      </PageHeader>
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some form options could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <InitiativeForm
        owners={(members.memberOptions ?? []).map((m) => ({
          value: m.userId,
          label: m.label,
        }))}
        teams={(teamResult?.data?.data ?? [])
          .filter((team) => team.status === 'active')
          .map((team) => ({ value: team.id, label: team.name }))}
        parents={(parentResult.data?.data ?? []).map((p) => ({
          value: p.id,
          label: p.name,
        }))}
        defaultParentId={parent ?? ''}
      />
    </Page>
  )
}

import Link from 'next/link'
import type { Metadata } from 'next'

import { NewProjectForm } from '@/features/projects/components/new-project-form'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { Callout } from '@/design-system/data/callout'

export const metadata: Metadata = { title: 'New project' }

export default async function NewProjectPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.create' })
  const { orgId, userId } = await requireProjectsContext()
  const membershipId = await resolveTeamActorMembershipId(orgId, userId)
  const [layoutResult, fieldResult, teamResult] = await Promise.all([
    projects.layouts.resolve(orgId, { entity: 'project' }),
    projects.projectCustomFields.list(orgId),
    membershipId
      ? projects.teams.list(orgId, {}, { actorMembershipId: membershipId })
      : Promise.resolve(null),
  ])
  // Teams answer not-found while the organization's Teams schema flag is off.
  const teamError =
    teamResult?.error?.code === 'projects/not-found' ? null : teamResult?.error
  const loadError = layoutResult.error ?? fieldResult.error ?? teamError
  const leadTeams = (teamResult?.data?.data ?? []).filter(
    (team) => team.status === 'active'
  )

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectsPageHeader title="New project" />
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some project form data could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <NewProjectForm
        layout={layoutResult.data ?? null}
        customFields={fieldResult.data?.data ?? []}
        leadTeams={leadTeams}
      />
    </div>
  )
}

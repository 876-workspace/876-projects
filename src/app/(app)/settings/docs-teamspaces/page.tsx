import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { CreateTeamspaceForm } from './_components/create-teamspace-form.js'
import Link from 'next/link'
import { Callout } from '@/design-system/data/callout'
export const metadata = { title: 'Docs Teamspaces' }
export default async function DocsTeamspacesSettingsPage() {
  const access = await requireAppPermission('projects.view')
  const { orgId, userId } = await requireProjectsContext()
  const membershipId = await resolveTeamActorMembershipId(orgId, userId)
  const result = membershipId
    ? await projects.docsTeamspaces.list(orgId, {
        actorMembershipId: membershipId,
      })
    : null
  const items = result?.data?.data ?? []
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Docs Teamspaces"
        description="Organize documentation navigation for people who can already access the underlying Projects."
      />
      {!membershipId || result?.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Teamspaces could not be loaded"
        >
          {result?.error?.message ??
            'Your organization Membership could not be verified.'}
        </Callout>
      ) : null}
      {access.permissions.includes('docs.maintain') ? (
        <CreateTeamspaceForm />
      ) : null}
      <section className="rounded-control border-line bg-raised border p-4">
        <h2 className="text-fg text-small font-semibold">
          Organization Teamspaces
        </h2>
        {items.length === 0 ? (
          <p className="text-fg-muted text-caption mt-3">
            No Teamspaces are visible yet.
          </p>
        ) : (
          <ul className="divide-line mt-3 divide-y">
            {items.map((item) => (
              <li key={item.id} className="py-3">
                <Link
                  href={`/settings/docs-teamspaces/${encodeURIComponent(item.id)}`}
                  className="text-fg text-small font-medium underline"
                >
                  {item.name}
                  {item.isDefault ? ' · Default' : ''}
                </Link>
                <p className="text-fg-muted text-caption mt-0.5">
                  /{item.slug} · {item.accessMode}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

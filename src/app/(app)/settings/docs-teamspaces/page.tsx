import Link from 'next/link'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { CreateTeamspaceForm } from './_components/create-teamspace-form.js'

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
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Docs Teamspaces</PageTitle>
          <p className="sr-only">Organize documentation navigation for people who can already access the underlying Projects.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <div className="flex min-w-0 flex-col gap-4">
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
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Organization Teamspaces
            </CardTitle>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <p className="text-fg-muted text-caption">
                No Teamspaces are visible yet.
              </p>
            ) : (
              <ul className="divide-line divide-y">
                {items.map((item) => (
                  <li key={item.id} className="py-3">
                    <Link
                      href={`/settings/docs-teamspaces/${encodeURIComponent(item.id)}`}
                      className="text-fg text-small font-medium underline underline-offset-4"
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
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

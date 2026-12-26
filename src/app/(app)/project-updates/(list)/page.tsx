import type { Metadata } from 'next'
import { PROJECT_UPDATE_DIGEST_KEY } from '@876/projects/contracts'

import { Page, PageBack } from '@/design-system/layout/page'
import { serveListRows } from '@/features/lists/load-list'
import { UpdatesList } from '@/features/lists/updates-list'
import { WeeklyUpdateDigest } from '@/features/projects/updates/update-feed-controls'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export const metadata: Metadata = { title: 'Project updates' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ProjectUpdatesPage({ searchParams }: Props) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const [served, digest] = await Promise.all([
    serveListRows('projects.updates', await searchParams),
    projects.preferences.retrieve(orgId, PROJECT_UPDATE_DIGEST_KEY, { userId }),
  ])

  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <PageBack href="/projects" label="Projects" />
      <UpdatesList served={served}>
        {digest.data ? (
          <WeeklyUpdateDigest
            key={`${orgId}:${digest.data.revision ?? 0}`}
            organizationId={orgId}
            initial={{
              enabled: digest.data.value === true,
              revision: digest.data.revision ?? 0,
            }}
          />
        ) : digest.error ? (
          <p className="text-fg-muted text-small">
            The weekly digest setting is unavailable.
          </p>
        ) : null}
      </UpdatesList>
    </Page>
  )
}

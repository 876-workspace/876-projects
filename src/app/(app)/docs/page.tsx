import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageTitle } from '@/design-system/layout/page'
import { buttonVariants } from '@/design-system/primitives/button'
import { SystemMapData } from '@/features/docs/components/system-map-data'
import { DocsHubData } from '@/features/docs/components/docs-hub-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Docs' }
}

export default async function DocsHubPage() {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const canMaintain = access ? canAccess(access, 'docs.maintain') : false
  return (
    <Page>
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Docs</PageTitle>
        </PageHeader.Title>
        <PageHeader.Controls>
          {
          <Link
            href="/glossary"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Shared glossary
          </Link>
        }
        </PageHeader.Controls>
      </PageHeader.Root>
      <div className="flex flex-col gap-6">
        <Suspense fallback={<Skeleton className="h-40" />}>
          <SystemMapData orgId={orgId} />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-64" />}>
          <DocsHubData orgId={orgId} canMaintain={canMaintain} />
        </Suspense>
      </div>
    </Page>
  )
}

import type { Metadata } from 'next'
import { Suspense } from 'react'

import { Plus } from '@/components/ui/icons'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { InitiativesData } from '@/features/initiatives/initiatives-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { buttonVariants } from '@/design-system/primitives/button'
import { Card } from '@/design-system/data/card'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Initiatives' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function InitiativesPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const params = await searchParams

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Initiatives"
        description="Strategic outcomes that group Projects, with progress and health rolled up."
        actions={
          canAccess(access, 'projects.edit') ? (
            <Link href={'/initiatives/new'} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              New Initiative
            </Link>
          ) : null
        }
      />
      <Suspense
        fallback={
          <Card className="gap-0 p-3 py-0">
            <ProjectsTableSkeleton rows={5} columns={5} />
          </Card>
        }
      >
        <InitiativesData
          params={params}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}

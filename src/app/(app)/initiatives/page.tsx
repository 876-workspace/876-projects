import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Page, PageTitle } from '@/design-system/layout/page'
import { InitiativesData } from '@/features/initiatives/initiatives-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Initiatives' }

const INITIATIVE_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Initiative' },
  { label: 'Status', cell: 'badge' },
  { label: 'Health', cell: 'badge' },
  { label: 'Progress' },
  { label: 'Owner' },
]

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function InitiativesPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const params = await searchParams
  const canEdit = canAccess(access, 'projects.edit')

  return (
    <Page>
      <Suspense
        fallback={
          <>
            <PageHeader.Root>
              <PageHeader.Title>
                <PageTitle>Initiatives</PageTitle>
                <p className="sr-only">
                  Strategic outcomes that group Projects, with progress and
                  health rolled up.
                </p>
              </PageHeader.Title>
              <PageHeader.Actions
                actions={[
                  ...(canEdit
                    ? [
                        newAction(
                          'initiatives',
                          '/initiatives/new',
                          'New Initiative'
                        ),
                      ]
                    : []),
                ]}
              />
            </PageHeader.Root>
            <DataTableSkeleton columns={INITIATIVE_SKELETON_COLUMNS} />
          </>
        }
      >
        <InitiativesData params={params} canEdit={canEdit} />
      </Suspense>
    </Page>
  )
}

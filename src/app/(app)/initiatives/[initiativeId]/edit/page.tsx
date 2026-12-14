import { Suspense } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { InitiativeEditData } from '@/features/initiatives/initiative-edit-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata = { title: 'Edit Initiative' }

export default async function EditInitiativePage({
  params,
  searchParams,
}: {
  params: Promise<{ initiativeId: string }>
  searchParams: Promise<{ project?: string | string[] }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()
  const { initiativeId } = await params
  const { project } = await searchParams
  const query = typeof project === 'string' ? project.trim().slice(0, 100) : ''

  return (
    <Page>
      <PageBack
        href={`/initiatives/${encodeURIComponent(initiativeId)}`}
        label="Initiative"
      />
      <PageHeader>
        <PageTitle>Edit Initiative</PageTitle>
        <PageDescription>
          Update Initiative details, manage labels, and link Projects.
        </PageDescription>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <InitiativeEditData
          orgId={orgId}
          userId={userId}
          initiativeId={initiativeId}
          projectQuery={query}
        />
      </Suspense>
    </Page>
  )
}

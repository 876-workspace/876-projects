import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { ReleaseEditForm } from '@/features/projects/releases/release-edit-form'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export const metadata = { title: 'Edit release' }

type ReleaseKey = { projectId: string; releaseId: string }

async function ReleaseEditData({
  orgId,
  projectId,
  releaseId,
}: ReleaseKey & { orgId: string }) {
  const result = await projects.releases.retrieve(orgId, projectId, releaseId)
  if (
    result.error?.code === 'projects/project-not-found' ||
    result.error?.code === 'projects/release-not-found'
  )
    notFound()
  if (result.error || !result.data)
    return (
      <Callout tone="negative" role="alert" label="Release could not be loaded">
        {result.error?.message ?? 'Try opening the release again.'}
      </Callout>
    )
  if (result.data.status === 'released')
    return (
      <Callout tone="info" label="Released versions are read-only">
        Go back to the release to review its details.
      </Callout>
    )

  return <ReleaseEditForm projectId={projectId} release={result.data} />
}

export default async function EditReleasePage({
  params,
}: {
  params: Promise<ReleaseKey>
}) {
  await requireAppAccess({ module: 'projects', permission: 'releases.manage' })
  const { orgId } = await requireProjectsContext()
  const { projectId, releaseId } = await params
  return (
    <Page>
      <PageBack
        href={`/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(releaseId)}`}
        label="Release"
      />
      <PageTitle>Edit release</PageTitle>
      <Suspense
        fallback={
          <div role="status" aria-label="Loading release editor">
            <Skeleton className="h-64" />
          </div>
        }
      >
        <ReleaseEditData
          orgId={orgId}
          projectId={projectId}
          releaseId={releaseId}
        />
      </Suspense>
    </Page>
  )
}

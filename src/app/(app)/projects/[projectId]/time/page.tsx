import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'
import { redirectToHostedPage } from '@/app-host/hosted-redirect'

import { ProjectTimeData } from '@/features/time/components/project-time-data'
import {
  projectTimeHref,
  withEntryParam,
} from '@/features/time/components/time-links'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Page, PageHeader, PageTitle } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { buttonVariants } from '@/design-system/primitives/button'
import { Skeleton } from '@/design-system/data/skeleton'
import Link from 'next/link'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Time')
}

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ entry?: string }>
}

export default async function ProjectTimePage({ params, searchParams }: Props) {
  redirectToHostedPage('/projects/:id/time', {
    projectId: (await params).projectId,
    searchParams: await searchParams,
  })
  const access = await requireAppAccess({
    module: 'time-tracking',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params
  const { entry } = await searchParams

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageHeader
        actions={
          <Link
            href={withEntryParam(projectTimeHref(projectId), 'new')}
            className={buttonVariants()}
          >
            Add
          </Link>
        }
      >
        <PageTitle>Time</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ProjectTimeData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          entryParam={entry}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </Page>
  )
}
